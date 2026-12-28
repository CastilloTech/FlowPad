// Runs the end-to-end scenarios in a headless browser: npm run e2e [-- name filter]
// A scenario that fails gets one more try in a fresh browser; passing then is reported as "on retry",
// with the first failure shown, so a slow moment on a busy machine does not block a publish but stays
// visible. E2E_NO_RETRY=1 turns that off. E2E_JOBS=n runs n non-audio scenarios at once (default 4:
// more made every scenario slower and flakier on an 8-core laptop), longest first by the last run's times (tests/e2e/.timings.json, not kept in
// git). E2E_AUDIO_JOBS=n runs the audio ones n at a time (default 1).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, findBrowser, sweepProfiles } from './driver.mjs';
import scenarios from './scenarios.mjs';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '..', '..');
const helpers = readFileSync(join(here, 'page-helpers.js'), 'utf8');
// E2E_NO_AUDIO=1: the page's audio clock stands still, as on a CI machine with no sound output
// (where the publish workflow runs) — to see a scenario through there before pushing
const noAudio = process.env.E2E_NO_AUDIO ? ';(() => { const c = FP.audio.ensure(); c.suspend(); c.resume = async () => {}; E2E.audioRuns = async () => false; })();' : '';
const filter = process.argv[2] || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!findBrowser()) { console.error('No Chrome, Chromium or Edge found — set CHROME_PATH'); process.exit(1); }

// the app, served by its own dev server on a free port
const port = 5300 + Math.floor(Math.random() * 600);
const server = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
const url = `http://localhost:${port}/`;
for (let i = 0; i < 50; i++) { try { if ((await fetch(url)).ok) break; } catch { await sleep(100); } }

// a scenario's `async run() {…}` method → a function expression the page can call
const asFunction = (fn) => fn.toString().replace(/^async\s+(\w+)\s*\(/, 'async function $1(');

/** One run of a scenario in a fresh browser: { skipped } or { ok: true } — or it throws. */
async function runOnce(sc) {
  const page = await launch();
  // a scenario stuck for good (a browser that stopped answering) fails instead of holding up the run
  let timer;
  const stuck = new Promise((_, no) => { timer = setTimeout(() => no(new Error(`stuck: no answer for ${STUCK_S}s`)), STUCK_S * 1000); });
  try {
    return await Promise.race([stuck, runIn(page, sc)]);
  } finally {
    clearTimeout(timer);
    await page.close();
  }
}
const STUCK_S = 180;
/** The scenario itself, in a page that's open. */
async function runIn(page, sc) {
  const shown = () => page.eval(async () => { for (let i = 0; i < 80 && !document.querySelector('.row'); i++) await new Promise((r) => setTimeout(r, 100)); });
  await page.goto(url);
  // a fresh profile sets up its storage first; wait for the library to appear
  await shown();
  await page.eval(helpers + noAudio);
  await page.eval('E2E.seedSong()'); // the song the scenarios start from
  const reloaded = sc.after && page.nextLoad(); // armed before the scenario reloads the page
  let r = await page.eval(`(${asFunction(sc.run)})()`);
  if (sc.after && !(r && r.skipped)) {
    // the scenario reloaded the page (a second visit): carry on there once it has loaded and shows the library
    await Promise.race([reloaded, sleep(15000)]);
    await page.eval(async () => { for (let i = 0; i < 80 && !document.querySelector('.row'); i++) await new Promise((res) => setTimeout(res, 100)); });
    await page.eval(helpers + noAudio);
    r = { ...r, ...(await page.eval(`(${asFunction(sc.after)})()`)) };
  }
  if (r && r.skipped) return { skipped: r.skipped };
  if (process.env.E2E_VERBOSE) console.log(`  ${sc.name}:`, JSON.stringify(r));
  sc.check(r, assert);
  if (page.errors.length && !sc.allowErrors) throw new Error(`page errors:\n  ${page.errors.join('\n  ')}`);
  return { ok: true };
}
const firstLines = (e, n) => String(e.stack || e).split('\n').slice(0, n).map((l) => `    ${l}`).join('\n');

let failed = 0, skipped = 0, passed = 0, retried = 0;
const failures = [];
const timingsFile = join(here, '.timings.json');
let timings = {};
try { timings = JSON.parse(readFileSync(timingsFile, 'utf8')); } catch { /* first run */ }
async function runScenario(sc) {
  const t0 = Date.now();
  let first = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await runOnce(sc);
      if (r.skipped) { skipped++; console.log(`- skip  ${sc.name} (${r.skipped})`); break; }
      passed++;
      const secs = ((Date.now() - t0) / 1000).toFixed(1);
      if (!first) timings[sc.name] = +secs;
      if (first) { retried++; console.log(`✓ pass  ${sc.name} (${secs}s) — on retry; the first try failed:\n${firstLines(first, 4)}`); }
      else console.log(`✓ pass  ${sc.name} (${secs}s)`);
      break;
    } catch (e) {
      if (attempt === 1 && !process.env.E2E_NO_RETRY) { first = e; continue; } // a slow moment on a busy machine: once more, fresh
      failed++;
      failures.push(sc.name);
      console.log(`✗ FAIL  ${sc.name}\n${firstLines(e, 12)}`);
      break; // with retries off, one failure is the answer
    }
  }
}
// Scenarios without audio run E2E_JOBS at once (default 4), each in its own browser. Audio ones then
// run one at a time, with the machine to themselves: they measure timing in milliseconds, and a shared
// CPU skews it (tried beside the others: no faster, and less reliable).
const started = Date.now();
const all = scenarios.filter((s) => s.name.includes(filter));
const jobs = Math.max(1, +process.env.E2E_JOBS || 4);
const audioJobs = Math.max(1, +process.env.E2E_AUDIO_JOBS || 1);
const longestFirst = (list) => list.sort((a, b) => (timings[b.name] || 30) - (timings[a.name] || 30)); // new ones: early
/** Run the list, n at a time. */
const pool = (list, n) => Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (list.length) await runScenario(list.shift()); }));
await pool(longestFirst(all.filter((s) => !s.audio)), jobs);
await pool(longestFirst(all.filter((s) => s.audio)), audioJobs);
try { writeFileSync(timingsFile, JSON.stringify(timings, null, 1)); } catch { /* read-only checkout */ }
server.kill();
await sleep(1500); // every browser of this run has closed: what was still locked when each one did can go now
sweepProfiles(0);
console.log(`\n${passed} passed${retried ? ` (${retried} on retry)` : ''}, ${failed} failed, ${skipped} skipped — ${Math.round((Date.now() - started) / 1000)}s`);
if (failures.length) console.log(`Failed:\n${failures.map((n) => `  ${n}`).join('\n')}`);
process.exit(failed ? 1 : 0);
