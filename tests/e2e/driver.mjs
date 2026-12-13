// A tiny headless-browser driver over the Chrome DevTools Protocol — no dependencies.
// Finds Chrome / Chromium / Edge (or $CHROME_PATH), opens a fresh profile, emulates a phone,
// and evaluates code in the page. Uncaught page errors are collected so tests can fail on them.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean);

export const findBrowser = () => CANDIDATES.find((p) => existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Test profiles left behind (a run that crashed, a file still locked): gone once they're an hour old. */
export function sweepProfiles(maxAge = 3600e3) {
  try {
    for (const d of readdirSync(tmpdir())) {
      if (!d.startsWith('flowpad-e2e-')) continue;
      const p = join(tmpdir(), d);
      try { if (Date.now() - statSync(p).mtimeMs > maxAge) rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* in use */ }
    }
  } catch { /* no temp listing */ }
}

export async function launch({ width = 390, height = 844, scale = 2, mobile = true } = {}) {
  const exe = findBrowser();
  if (!exe) throw new Error('No Chrome, Chromium or Edge found — set CHROME_PATH');
  sweepProfiles();
  const profile = mkdtempSync(join(tmpdir(), 'flowpad-e2e-'));
  const proc = spawn(exe, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required',
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    // port 0: the system picks a free one (browsers started side by side never collide); Chrome
    // writes it into the profile
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: 'ignore' });

  let targets, port;
  for (let i = 0; i < 300 && !targets; i++) { // up to 30 s on a busy machine
    try {
      port = port || +readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split(/\r?\n/)[0];
      targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    } catch { await sleep(100); }
  }
  if (!targets) { proc.kill(); throw new Error('Browser did not start'); }
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });

  /**
   * The next main-frame navigation's load. Only a load after a navigation counts: the blank page the
   * browser opened with can finish loading late, and its load must not pass for the app's.
   */
  const nextLoad = () => new Promise((r) => {
    let navigated = false;
    const l = (m) => {
      if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId && /^https?:/.test(m.params.frame.url)) navigated = true;
      else if (navigated && m.method === 'Page.loadEventFired') { listeners.delete(l); r(); }
    };
    listeners.add(l);
  });

  let id = 0;
  const pending = new Map(), errors = [], listeners = new Set();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    if (m.method) listeners.forEach((l) => l(m));
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
  if (mobile) await send('Emulation.setTouchEmulationEnabled', { enabled: true });

  return {
    errors,
    /** A raw DevTools Protocol command (e.g. CPU throttling for performance checks). */
    send,
    /** Open url and wait until it has loaded (at most 15 s). */
    async goto(url) {
      await send('Page.enable');
      const loaded = nextLoad();
      await send('Page.navigate', { url });
      await Promise.race([loaded, sleep(15000)]);
    },
    /** Resolves once the page next navigates (a reload too) and that page has loaded. */
    nextLoad: () => nextLoad(),
    /** Evaluate an expression (or a function's source called with no arguments) and return its value. */
    async eval(code) {
      const expression = typeof code === 'function' ? `(${code})()` : code;
      const m = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (m.result?.exceptionDetails) throw new Error(m.result.exceptionDetails.exception?.description || m.result.exceptionDetails.text);
      return m.result?.result?.value;
    },
    /** PNG of the viewport. */
    async screenshot() { const m = await send('Page.captureScreenshot', { format: 'png' }); return Buffer.from(m.result.data, 'base64'); },
    async close() {
      try { ws.close(); } catch { /* closed */ }
      const gone = new Promise((r) => { if (proc.exitCode !== null) r(); else proc.once('exit', r); });
      if (process.platform === 'win32') spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
      else proc.kill('SIGKILL');
      await Promise.race([gone, sleep(5000)]);
      // its profile: Chrome's helpers can hold files a moment after it exits (Windows), so retry
      try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 }); } catch { /* swept next launch */ }
    },
  };
}
