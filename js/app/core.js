/* LosSoulx FlowPad — app core: helpers, state, saving, the sheet model glue, sheets and dialogs,
 * routing, file and project menus, tempo, and keeping lyrics safe. Shared by the other app files
 * (classic scripts sharing one global scope, loaded in order by index.html).
 */
'use strict';

const { db, syl, words, audio } = FP;

// ---------- helpers ----------
/** @type {(s: string, r?: ParentNode) => any} */
const $ = (s, r = document) => r.querySelector(s);
/** @type {(s: string, r?: ParentNode) => any[]} */
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (n, c = '') => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const range = (n) => Array.from({ length: n }, (_, i) => i);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const byUpd = (a, b) => (b.updated || 0) - (a.updated || 0);
const fmtDur = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const isLabel = (l) => /^\s*\[.*\]\s*$/.test(l) || /^\s*(intro|outro|hook|chorus|verse|bridge|pre-?hook|refrain)\b[\s\d]*:?\s*$/i.test(l);
const isBar = (l) => !!l.trim() && !isLabel(l);

function ago(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** An empty screen that says what to do — and, given buttons ([label, action, primary?]), lets you do it. */
const empty = (ic, title, text, acts = []) =>
  `<div class="empty">${icon(ic)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${acts.length ? `<div class="empty-act">${acts.map(([l, a, pri]) => `<button class="btn${pri ? ' primary' : ''}" data-a="${a}">${esc(l)}</button>`).join('')}</div>` : ''}</div>`;

// ---------- constants ----------
const TRACKS = [
  { id: 'kick', name: 'Kick' },
  { id: 'snare', name: 'Snare' },
  { id: 'clap', name: 'Clap' },
  { id: 'hat', name: 'Hat' },
  { id: 'open', name: 'Open' },
];
const PRESETS = [
  { id: 'p-boombap', name: 'Boom Bap', bpm: 90, s: { kick: '1000000100100000', snare: '0000100000001000', hat: '1010101010101010' } },
  { id: 'p-trap', name: 'Trap', bpm: 140, s: { kick: '1000001000100000', clap: '0000000010000000', snare: '0000000010000000', hat: '1010101010111010', open: '0000000000000100' } },
  { id: 'p-drill', name: 'Drill', bpm: 142, s: { kick: '1000001000000100', snare: '0000000010000010', hat: '1010101110101010' } },
  { id: 'p-lofi', name: 'Lo-Fi', bpm: 78, s: { kick: '1000000010100000', snare: '0000100000001000', hat: '1010101010101000', open: '0000000000000010' } },
  { id: 'p-four', name: 'Four Floor', bpm: 120, s: { kick: '1000100010001000', clap: '0000100000001000', hat: '0010001000100010' } },
  { id: 'p-blank', name: 'Blank', bpm: null, s: {} },
];

// ---------- state ----------
const S = {
  projects: [], folders: [], files: [], patterns: [],
  settings: { id: 'settings', theme: 'dark', online: true, bpm: 90, timeSig: '4/4', accent: true, beatClick: false },
  cur: null, caret: {}, cell: {}, panel: null, stripMode: 'rhymes', assoc: {}, lex: null,
  templates: [], // saved stress shapes to write into (kv 'templates')
  phrases: [], // phrases filed by their stress shape (kv 'phrases')
  bars: [], // the bar bank (store 'bars')
  reps: { id: 'reps', days: {}, start: null }, // bars written per day, for the rule of 100 (kv 'reps')
  jump: null, // { id, r }: open that song at that line (from search)
};

const view = $('#view'), topbar = $('#topbar'), dock = $('#dock');

// ---------- persistence ----------
const dirty = new Map();
let flushT = null;
function saveSoon(store, obj) {
  obj.updated = Date.now();
  dirty.set(`${store}:${obj.id}`, [store, obj]);
  clearTimeout(flushT);
  flushT = setTimeout(flushSaves, 400);
}
function flushSaves() {
  clearTimeout(flushT);
  for (const [store, obj] of dirty.values()) db.put(store, obj);
  dirty.clear();
}
async function saveNow(store, obj) { obj.updated = Date.now(); await db.put(store, obj); }
const saveSettings = () => db.put('kv', S.settings);
window.addEventListener('pagehide', flushSaves);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSaves(); });

// ---------- data access ----------
const proj = (id) => S.projects.find((p) => p.id === id);
const folder = (id) => S.folders.find((f) => f.id === id);
const file = (id) => S.files.find((f) => f.id === id);
const pattern = (id) => S.patterns.find((p) => p.id === id);
const patternsSorted = () => [...S.patterns].sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.created - b.created);
const patName = (id) => (id === 'rest' ? 'Rest' : (pattern(id) || patternsSorted()[0] || { name: '—' }).name);
const filesIn = (pid, fid = null) => S.files.filter((f) => f.projectId === pid && (f.folderId || null) === fid).sort(byUpd);
const foldersIn = (pid) => S.folders.filter((f) => f.projectId === pid).sort((a, b) => a.name.localeCompare(b.name));
const projTime = (p) => Math.max(p.updated || 0, ...S.files.filter((f) => f.projectId === p.id).map((f) => f.updated || 0));
function pathOf(f) {
  const p = proj(f.projectId), fo = f.folderId && folder(f.folderId);
  return [p && p.name, fo && fo.name].filter(Boolean).join(' › ');
}
function firstLine(f) {
  const l = (f.text || '').split('\n').find(isBar);
  return l ? l.trim() : '';
}
/** Bars that already have words count as written: they're never counted again (copies, restores, old songs). */
function markWritten(rows) {
  for (const r of rows) if (r.type === 'bar' && !r.c && r.cells.some((c) => c.trim())) r.c = 1;
}
function normFile(f) {
  f.beat = f.beat || { def: 'p-boombap', bars: {} };
  f.beat.bars = f.beat.bars || {};
  f.bank = f.bank || [];
  f.bpm = f.bpm || 90;
  f.swing = f.swing || 0;
  f.text = f.text || '';
  f.title = f.title || 'Untitled';
  if (!Array.isArray(f.sheet)) f.sheet = textToSheet(f.text, f.beat.bars);
  if (!f.cnt) { markWritten(f.sheet); f.cnt = 1; }
  return f;
}
function barSteps(f, line) {
  const id = f.beat.bars[line] ?? f.beat.def;
  if (id === 'rest') return null;
  const p = pattern(id) || pattern(f.beat.def) || patternsSorted()[0];
  return p ? p.steps : null;
}
const barLines = (f) => (f.sheet ? f.sheet.map((r, i) => (r.type === 'bar' ? i : -1)) : f.text.split('\n').map((l, i) => (isBar(l) ? i : -1))).filter((i) => i >= 0);

// ---------- flow sheet model (js/sheet.js) ----------
const SH = FP.sheet;
const { newBarRow, sylPieces, stepText, spreadCells, wordSteps } = SH;

/**
 * Read a bar's steps back into a lyric line, plus the stress class of every step and the rests:
 * how many empty steps come before each word of the line, and after the last (cached per bar content).
 */
const views0 = new Map();
window.addEventListener('fp:lexicon', () => views0.clear()); // new pronunciations change stresses
function barView(cells) {
  const key = cells.join('\u0001');
  let v = views0.get(key);
  if (!v) {
    if (views0.size > 3000) views0.clear();
    views0.set(key, (v = barView0(cells)));
  }
  return v;
}
function barView0(cells) {
  const wordsIn = [];
  let cur = null;
  cells.forEach((raw, k) => {
    const t = (raw || '').trim();
    if (!t) return;
    t.split(/\s+/).forEach((p, idx, parts) => {
      const cont = idx === parts.length - 1 && p.length > 1 && p.endsWith('-');
      const clean = cont ? p.slice(0, -1) : p;
      if (idx === 0 && cur && cur.open) cur.frags.push({ k, t: clean });
      else { cur = { frags: [{ k, t: clean }] }; wordsIn.push(cur); }
      cur.open = cont;
    });
  });
  const cls = new Array(cells.length).fill('');
  const marks = cells.map(() => new Set());
  const text = wordsIn.map((w) => {
    const wt = w.frags.map((x) => x.t).join('');
    const st = syl.analyzeLine(wt).tokens.filter((t) => t.word).flatMap((t) => t.syls.map((s) => s.s));
    if (st.length) {
      let idx = 0;
      w.frags.forEach((fr, fi) => {
        const c = fi === w.frags.length - 1 ? Math.max(1, st.length - idx) : Math.max(1, syl.count(fr.t));
        const seg = st.slice(idx, idx + c);
        (seg.length ? seg : [st[Math.min(idx, st.length - 1)]]).forEach((s) => marks[fr.k].add(s));
        idx += c;
      });
    }
    return wt;
  }).join(' ');
  marks.forEach((m, k) => { cls[k] = m.has(1) ? 's1' : m.has(2) ? 's2' : m.size ? 's0' : ''; });
  const rests = wordsIn.map((w, i) => Math.max(0, w.frags[0].k - (i ? wordsIn[i - 1].frags[wordsIn[i - 1].frags.length - 1].k : -1) - 1));
  const last = wordsIn.length ? wordsIn[wordsIn.length - 1].frags.slice(-1)[0].k : cells.length - 1;
  return { text, cls, rests, tail: cells.length - 1 - last };
}

function textToSheet(text, bars = {}) {
  return String(text || '').split('\n').map((l, i) => {
    if (!l.trim()) return { type: 'blank' };
    if (isLabel(l)) return { type: 'label', text: l.trim().replace(/^\[|\]$/g, '').replace(/:$/, '').trim() };
    return { type: 'bar', cells: spreadCells(l, 'even'), pat: bars[i] || null };
  });
}

// ---------- theme ----------
const mq = matchMedia('(prefers-color-scheme: light)');
const ACCENTS = [['blue', 'Blue'], ['violet', 'Violet'], ['teal', 'Teal'], ['pink', 'Pink'], ['amber', 'Amber']];
function applyTheme() {
  const t = S.settings.theme === 'system' ? (mq.matches ? 'light' : 'dark') : S.settings.theme;
  const d = document.documentElement.dataset;
  d.theme = t;
  d.accent = S.settings.accentColor || 'blue';
  if (S.settings.contrast) d.contrast = 'high'; else delete d.contrast;
  // a style is a whole look over the theme: Occult is its own dark palette, type and ornaments
  const occult = S.settings.style === 'occult';
  if (occult) d.style = 'occult'; else delete d.style;
  $('meta[name="theme-color"]').content = occult ? '#07050a' : t === 'light' ? (S.settings.contrast ? '#ffffff' : '#f5f8fd') : (S.settings.contrast ? '#000000' : '#05070b');
}
if (mq.addEventListener) mq.addEventListener('change', applyTheme);

// ---------- feel: motion, haptics ----------
/** The phone asks for less motion: skip the glides and slides. */
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** A tiny tap on phones that can vibrate (Android — iPhones don't let websites vibrate). A list is a pattern: [buzz, pause, buzz…]. */
const buzz = (ms = 8) => { try { if (navigator.vibrate && S.settings.haptics !== false) navigator.vibrate(ms); } catch (e) { /* not allowed */ } };
/** Tablets and landscape phones: panels sit beside the sheet, and sheets slide in from the side. */
const wide = () => matchMedia('(min-width: 1024px), (orientation: landscape) and (min-width: 760px) and (max-height: 560px)').matches;

// ---------- coach marks: a tip once, next to the thing it's about, when it's relevant ----------
let coachLast = 0;
/** Show tip `id` by `anchor` unless it's been seen (or another just showed). Any touch or a few seconds closes it. */
function coach(id, anchor, text) {
  const seen = (S.settings.coached = S.settings.coached || {});
  if (seen[id] || !anchor || !anchor.isConnected || document.body.classList.contains('flowing') || $('.coach') || openSheets.length || Date.now() - coachLast < 15000) return false;
  const r = anchor.getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight || !r.width) return false;
  seen[id] = Date.now();
  coachLast = Date.now();
  saveSettings();
  const el = document.createElement('div');
  el.className = 'coach';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span>${text}</span>`;
  document.body.appendChild(el);
  // below the anchor if there's room above the dock, otherwise above it; the arrow points at its middle
  const w = el.offsetWidth, h = el.offsetHeight;
  const bottom = (dock.hidden ? innerHeight : dock.getBoundingClientRect().top) - 8;
  const below = r.bottom + 12 + h < bottom;
  const x = clamp(r.left + r.width / 2 - w / 2, 10, innerWidth - w - 10);
  el.style.left = `${x}px`;
  el.style.top = `${below ? r.bottom + 10 : r.top - h - 10}px`;
  el.style.setProperty('--ax', `${clamp(r.left + r.width / 2 - x, 14, w - 14)}px`);
  el.dataset.side = below ? 'below' : 'above';
  requestAnimationFrame(() => el.classList.add('show'));
  let t = 0;
  const close = () => {
    clearTimeout(t);
    document.removeEventListener('pointerdown', close, true);
    window.removeEventListener('scroll', close);
    el.classList.remove('show');
    setTimeout(() => el.remove(), 200);
  };
  setTimeout(() => { document.addEventListener('pointerdown', close, true); window.addEventListener('scroll', close, { passive: true }); }, 300);
  t = setTimeout(close, 7000);
  return true;
}

// ---------- toast (optionally with one action, e.g. Undo) ----------
let toastT = 0;
function toast(msg, action) {
  const t = $('#toast');
  t.textContent = '';
  t.append(msg);
  if (action) {
    const b = document.createElement('button');
    b.className = 'toast-act';
    b.textContent = action.label;
    b.addEventListener('click', () => { t.classList.remove('show'); action.fn(); });
    t.append(b);
  }
  t.classList.toggle('has-act', !!action);
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), action ? 4500 : 1900);
}

/**
 * Swipe down to close a sheet or panel. Touch only (a mouse has the close button). Starts when
 * the finger pulls down and `canStart` agrees (e.g. the content is scrolled to the top); the
 * element follows the finger, and a long or quick pull closes it, otherwise it springs back.
 */
function swipeDown(el, { onClose, canStart = (_e) => true, base = '' }) {
  let y0 = 0, x0 = 0, dy = 0, t0 = 0, on = false, dead = false;
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1 || e.target.closest('input, textarea, select, .range, .seq, .rg')) { dead = true; return; }
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; t0 = performance.now(); dy = 0; on = false; dead = false;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (dead) return;
    const d = e.touches[0].clientY - y0, dx = e.touches[0].clientX - x0;
    if (!on) {
      if (d < -6 || Math.abs(dx) > Math.abs(d)) { dead = true; return; }
      if (d < 10 || !canStart(e)) return;
      on = true;
      el.style.transition = 'none';
    }
    e.preventDefault();
    // follows the finger down; past a long pull it gets heavier, like a rubber band
    const pull = d - 10;
    dy = pull < 260 ? Math.max(0, pull) : 260 + (pull - 260) * 0.4;
    el.style.transform = `${base} translateY(${dy}px)`;
  }, { passive: false });
  const end = () => {
    if (!on) return;
    on = false;
    const fast = dy / Math.max(1, performance.now() - t0) > 0.5;
    el.style.transition = '';
    if (dy > 110 || (fast && dy > 30)) { buzz(6); onClose(); } else el.style.transform = '';
  };
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
}

// ---------- sheets ----------
const openSheets = [];
/** @param {{ title?: string, html?: string, items?: any[], cls?: string, actions?: Object<string, Function> }} o */
function sheet({ title, html = '', items, cls = '', actions = {} }) {
  $$('.coach').forEach((c) => c.remove()); // a tip doesn't outlive what it pointed at
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  const body = items
    ? items.map((it, i) => `<button class="menu-i ${it.danger ? 'danger' : ''} ${it.on ? 'on' : ''} ${it.indent ? 'indent' : ''}" data-i="${i}">${it.icon ? icon(it.icon) : ''}<span>${esc(it.label)}</span>${it.hint ? `<small>${esc(it.hint)}</small>` : ''}${it.on ? icon('check', 'chk') : ''}</button>`).join('')
    : html;
  wrap.innerHTML = `<div class="scrim"></div><div class="sheet ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title || '')}"><div class="grab"></div>${title ? `<div class="sheet-h"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>` : ''}<div class="sheet-b">${body}</div></div>`;
  $('#sheets').appendChild(wrap);
  wrap.offsetHeight; // commit initial state so the slide-in animates
  wrap.classList.add('open');
  const api = {
    el: wrap.querySelector('.sheet'),
    closed: false,
    onclose: null,
    close() {
      if (api.closed) return;
      api.closed = true;
      wrap.classList.remove('open');
      setTimeout(() => wrap.remove(), 260);
      const i = openSheets.indexOf(api);
      if (i >= 0) openSheets.splice(i, 1);
      if (api.onclose) api.onclose();
    },
  };
  wrap.addEventListener('click', (e) => {
    if (e.target.classList.contains('scrim') || e.target.closest('[data-close]')) return api.close();
    if (items) {
      const b = e.target.closest('.menu-i');
      if (b) { const it = items[+b.dataset.i]; api.close(); if (it.onClick) it.onClick(); }
      return;
    }
    const a = e.target.closest('[data-a]');
    if (a) { const fn = actions[a.dataset.a] || GA[a.dataset.a]; if (fn) fn(a, e); }
  });
  // swipe down from the handle or the title, or anywhere once the content is scrolled to the top
  swipeDown(api.el, {
    base: 'translateX(-50%)',
    canStart: (e) => !wide() && (!!e.target.closest('.grab, .sheet-h') || api.el.scrollTop <= 0), // side sheets close by their ✕ or the scrim
    onClose: () => { api.el.style.transform = ''; api.close(); },
  });
  openSheets.push(api);
  return api;
}
const closeAllSheets = () => [...openSheets].forEach((s) => s.close());
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && openSheets.length) openSheets[openSheets.length - 1].close(); });

function ask({ title, value = '', placeholder = '', ok = 'Save', inputmode = 'text' }) {
  return new Promise((resolve) => {
    const sh = sheet({ title, html: `<form><input class="field" name="v" value="${esc(value)}" placeholder="${esc(placeholder)}" inputmode="${inputmode}" autocomplete="off" enterkeyhint="done"><div class="sheet-actions"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">${esc(ok)}</button></div></form>` });
    const form = sh.el.querySelector('form');
    const input = form.elements.v;
    let done = false;
    input.focus();
    input.select();
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return input.focus();
      done = true;
      sh.close();
      resolve(v);
    });
    sh.onclose = () => { if (!done) resolve(null); };
  });
}

function confirmBox({ title, message, ok = 'OK', danger = false, cancel = 'Cancel' }) {
  return new Promise((resolve) => {
    const sh = sheet({ title, html: `<p class="msg">${esc(message)}</p><div class="sheet-actions"><button class="btn" data-close>${esc(cancel)}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-a="yes">${esc(ok)}</button></div>`, actions: { yes: () => { done = true; sh.close(); resolve(true); } } });
    let done = false;
    sh.onclose = () => { if (!done) resolve(false); };
  });
}

/** Every keyboard shortcut, in one sheet (? in a song, or Settings → Keyboard shortcuts). */
const SHORTCUTS = [
  ['Writing in a step', [
    ['Space', 'Next step (a long word splits over the steps)'], ['Tab / Shift+Tab', 'Next / previous step'], ['Enter', 'Next bar'],
    ['Backspace', 'Back a step, on an empty step'], ['↑ ↓', 'The step above / below'], ['Esc', 'Stop typing'],
  ]],
  ['The bar you’re in', [
    ['Alt+B', 'Bar bank: fill it, or move / copy it there'], ['Alt+T', 'Template: use or save one'], ['Alt+H', 'Hear the bar'],
    ['Alt+↑ / Alt+↓', 'Move the bar up / down'],
  ]],
  ['The song', [
    ['Alt+P', 'Play / stop'], ['Alt+R', 'Rhymes panel'], ['Ctrl+Z', 'Undo'], ['Ctrl+Shift+Z / Ctrl+Y', 'Redo'], ['?', 'These shortcuts (outside a step)'], ['Esc', 'Close a sheet'],
  ]],
];
function shortcutsSheet() {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const k = (s) => (mac ? s.replace(/Alt\+/g, '⌥').replace(/Ctrl\+/g, '⌘') : s);
  sheet({
    title: 'Keyboard shortcuts',
    cls: 'keys',
    html: SHORTCUTS.map(([h, list]) => `<div class="sec-h">${esc(h)}</div><dl class="keys-l">${list.map(([key, what]) => `<div><dt>${k(key).split(' / ').map((x) => `<kbd>${esc(x)}</kbd>`).join(' / ')}</dt><dd>${esc(what)}</dd></div>`).join('')}</dl>`).join(''),
  });
}

// ---------- if something breaks ----------
// An uncaught error in the app's own code gets a calm card — lyrics are saved first — with a reload
// and a ready-made bug report. Browser noise and expected failures (a dropped connection, a
// blocked mic) don't count.
const ISSUES = 'https://github.com/CastilloTech/FlowPad/issues/new';
let crashed = false;
function onCrash(err) {
  const e = err instanceof Error ? err : null;
  const msg = e ? `${e.name}: ${e.message}` : String(err || '');
  if (crashed || !msg || /ResizeObserver loop|^Script error\.?$|AbortError|NotAllowedError|NetworkError|Failed to fetch|Load failed/i.test(msg)) return;
  crashed = true;
  try { flushSaves(); } catch (x) { /* best effort */ }
  const where = (e && e.stack ? e.stack.split('\n').slice(0, 4).join('\n') : '').replace(location.origin, '');
  const report = `${ISSUES}?${new URLSearchParams({ title: `Crash: ${msg.slice(0, 80)}`, body: `What were you doing when it happened?\n\n\n---\n${msg}\n${where}\n\nScreen: ${location.hash || '#/'} · ${navigator.userAgent}` })}`;
  const el = document.createElement('div');
  el.className = 'crash';
  el.setAttribute('role', 'alert');
  el.innerHTML = `<div class="crash-card"><b>Something went wrong</b><span>Your lyrics are saved. Reload to carry on.</span>
    <div class="crash-act"><a class="btn" href="${esc(report)}" target="_blank" rel="noopener">Report it</a><button class="btn primary" data-reload>Reload</button></div>
    <button class="icon-btn muted crash-x" data-dismiss aria-label="Dismiss">${icon('x')}</button></div>`;
  el.querySelector('[data-reload]').addEventListener('click', () => location.reload());
  el.querySelector('[data-dismiss]').addEventListener('click', () => { el.remove(); crashed = false; });
  document.body.appendChild(el);
}
window.addEventListener('error', (e) => { if (e.error || e.message) onCrash(e.error || e.message); });
// a promise that fails with a programming error (not a refused permission or a dropped request)
window.addEventListener('unhandledrejection', (e) => { if (e.reason instanceof TypeError || e.reason instanceof ReferenceError) onCrash(e.reason); });

// ---------- actions & routing ----------
let VA = {};
const GA = {};
document.addEventListener('click', (e) => {
  if (e.target.closest('.sheet-wrap')) return;
  const a = e.target.closest('[data-a]');
  if (a) {
    const fn = VA[a.dataset.a] || GA[a.dataset.a];
    if (fn) { fn(a, e); return; }
  }
  const g = e.target.closest('[data-go]');
  if (g) go(g.dataset.go);
});

let leaving = [];
const onLeave = (fn) => leaving.push(fn);

function go(hash, replace) {
  if (location.hash === hash) return route();
  if (replace) { history.replaceState(null, '', hash); route(); } else location.hash = hash;
}
const rerender = () => route(true);
window.addEventListener('hashchange', () => route());

function route(keepScroll) {
  const y = window.scrollY;
  leaving.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
  leaving = [];
  VA = {};
  S.lex = null;
  closeAllSheets();
  flushSaves();
  audio.stop();
  dock.hidden = true;
  dock.innerHTML = '';
  const [k, id] = location.hash.replace(/^#\/?/, '').split('/');
  document.body.classList.toggle('ed', k === 'e');
  document.body.classList.remove('pan');
  $$('.coach').forEach((c) => c.remove());
  if (k === 'p') Project(id);
  else if (k === 'f') Folder(id);
  else if (k === 'b') BarBank();
  else if (k === 'beats') Beats();
  else if (k === 'stats') Stats();
  else if (k === 'e') Editor(id);
  else Home();
  window.scrollTo(0, keepScroll ? y : 0);
  // slide in from the side you're heading: deeper (home → project → song) from the right
  const depth = { p: 1, b: 1, w: 1, beats: 1, stats: 1, f: 2, e: 3 }[k] || 0;
  if (!keepScroll && !calm() && depth !== lastDepth) {
    view.classList.remove('in-fwd', 'in-back');
    void view.offsetWidth;
    view.classList.add(depth > lastDepth ? 'in-fwd' : 'in-back');
  }
  lastDepth = depth;
}
let lastDepth = 0;

window.addEventListener('fp:lexicon', () => { if (S.lex) S.lex(); });

/** @param {{ back?: string, title?: string, sub?: string, right?: string, brand?: boolean, onTitle?: Function }} o */
function setTop({ back, title, sub, right = '', brand, onTitle }) {
  const t = brand
    ? `<div class="tb-title"><span class="brand"><small>LosSoulx</small><span>Flow<b>Pad</b></span></span></div>`
    : `<div class="tb-title ${onTitle ? 'tappable' : ''}" ${onTitle ? 'data-a="title" role="button" aria-label="Rename"' : ''}><div class="tb-t">${esc(title)}</div>${sub ? `<div class="tb-s">${esc(sub)}</div>` : ''}</div>`;
  topbar.innerHTML = `${back ? `<button class="icon-btn" data-go="${back}" aria-label="Back">${icon('back')}</button>` : ''}${t}<div class="tb-r">${right}</div>`;
  if (onTitle) VA.title = onTitle;
}

// ---------- rows ----------
function snippet(f, q) {
  const line = f.text.split('\n').find((l) => l.toLowerCase().includes(q));
  if (!line) return esc(pathOf(f));
  const i = line.toLowerCase().indexOf(q);
  const start = Math.max(0, i - 24);
  return (start ? '…' : '') + esc(line.slice(start, i)) + `<mark>${esc(line.slice(i, i + q.length))}</mark>` + esc(line.slice(i + q.length, i + q.length + 40));
}
function fileRow(f, { path = false, q = '' } = {}) {
  const prog = !isFreewrite(f) && statusOf(f) !== 'done' ? `${demoProgress(f)} · ` : ''; // how far along, and what's next
  const sub = q ? snippet(f, q) : esc(prog + (path ? `${pathOf(f)} · ${ago(f.updated)}` : `${firstLine(f) || 'Empty'} · ${ago(f.updated)}`));
  return `<li class="row" data-go="#/e/${f.id}"><span class="row-ic accent">${icon('file')}</span><div class="row-main"><div class="row-t">${esc(f.title)} ${statusPill(f)}</div><div class="row-s">${sub}</div></div><button class="icon-btn" data-a="more-file" data-id="${f.id}" aria-label="Options for ${esc(f.title)}">${icon('more')}</button></li>`;
}
function folderRow(fo) {
  const n = S.files.filter((f) => f.folderId === fo.id).length;
  return `<li class="row" data-go="#/f/${fo.id}"><span class="row-ic">${icon('folder')}</span><div class="row-main"><div class="row-t">${esc(fo.name)}</div><div class="row-s">${plural(n, 'song')}</div></div><button class="icon-btn" data-a="more-folder" data-id="${fo.id}" aria-label="Options for ${esc(fo.name)}">${icon('more')}</button></li>`;
}
function projRow(p) {
  const nf = S.files.filter((f) => f.projectId === p.id).length;
  const nd = S.folders.filter((f) => f.projectId === p.id).length;
  return `<li class="row" data-go="#/p/${p.id}"><span class="row-ic">${icon('project')}</span><div class="row-main"><div class="row-t">${esc(p.name)}</div><div class="row-s">${nd ? plural(nd, 'folder') + ' · ' : ''}${plural(nf, 'song')} · ${ago(projTime(p))}</div></div><button class="icon-btn" data-a="more-project" data-id="${p.id}" aria-label="Options for ${esc(p.name)}">${icon('more')}</button></li>`;
}

// ---------- create / delete ----------
async function newProject() {
  const name = await ask({ title: 'New project', placeholder: 'Album, mixtape, EP…', ok: 'Create' });
  if (!name) return;
  const p = { id: FP.uid(), name, created: Date.now(), updated: Date.now() };
  S.projects.push(p);
  await db.put('projects', p);
  go(`#/p/${p.id}`);
}
async function newFolder(pid) {
  const name = await ask({ title: 'New folder', placeholder: 'Verses, hooks, track 1…', ok: 'Create' });
  if (!name) return;
  const fo = { id: FP.uid(), projectId: pid, name, created: Date.now(), updated: Date.now() };
  S.folders.push(fo);
  await db.put('folders', fo);
  go(`#/f/${fo.id}`);
}
async function newFile(pid, fid = null) {
  const f = normFile({ id: FP.uid(), projectId: pid, folderId: fid, title: 'Untitled', created: Date.now(), updated: Date.now(), bpm: S.settings.bpm, beat: { def: patternsSorted()[0]?.id || 'p-boombap', bars: {} } });
  S.files.push(f);
  await db.put('files', f);
  go(`#/e/${f.id}`);
  setTimeout(() => { const c = $('#lines .cell'); if (c) c.click(); }, 50);
}
async function quickFile() {
  newFile((await scratchProject()).id);
}
async function deleteFile(f) {
  S.files = S.files.filter((x) => x !== f);
  await db.del('files', f.id);
  const recs = await db.byIndex('recordings', 'fileId', f.id);
  await Promise.all(recs.map((r) => db.del('recordings', r.id)));
  const vers = await db.byIndex('versions', 'fileId', f.id);
  await Promise.all(vers.map((v) => db.del('versions', v.id)));
}
async function deleteFolder(fo) {
  for (const f of S.files.filter((x) => x.folderId === fo.id)) await deleteFile(f);
  S.folders = S.folders.filter((x) => x !== fo);
  await db.del('folders', fo.id);
}
async function deleteProject(p) {
  for (const f of S.files.filter((x) => x.projectId === p.id)) await deleteFile(f);
  for (const fo of S.folders.filter((x) => x.projectId === p.id)) await deleteFolder(fo);
  S.projects = S.projects.filter((x) => x !== p);
  await db.del('projects', p.id);
}

// ---------- menus ----------
function projectMenu(p) {
  sheet({
    title: p.name,
    items: [
      { label: 'Rename', icon: 'edit', onClick: async () => { const v = await ask({ title: 'Rename project', value: p.name }); if (v) { p.name = v; await saveNow('projects', p); rerender(); } } },
      { label: 'New folder', icon: 'folder', onClick: () => newFolder(p.id) },
      { label: 'New song', icon: 'file', onClick: () => demoSetup({ pid: p.id }) },
      {
        label: 'Delete project', icon: 'trash', danger: true,
        onClick: async () => {
          const n = S.files.filter((f) => f.projectId === p.id).length;
          if (await confirmBox({ title: 'Delete project?', message: `“${p.name}” and ${plural(n, 'song')} inside it will be permanently deleted.`, ok: 'Delete', danger: true })) {
            await deleteProject(p);
            toast('Project deleted');
            go('#/');
          }
        },
      },
    ],
  });
}
function folderMenu(fo) {
  sheet({
    title: fo.name,
    items: [
      { label: 'Rename', icon: 'edit', onClick: async () => { const v = await ask({ title: 'Rename folder', value: fo.name }); if (v) { fo.name = v; await saveNow('folders', fo); rerender(); } } },
      { label: 'New song here', icon: 'file', onClick: () => demoSetup({ pid: fo.projectId, fid: fo.id }) },
      {
        label: 'Delete folder', icon: 'trash', danger: true,
        onClick: async () => {
          const n = S.files.filter((f) => f.folderId === fo.id).length;
          if (await confirmBox({ title: 'Delete folder?', message: `“${fo.name}”${n ? ` and ${plural(n, 'song')} inside it` : ''} will be permanently deleted.`, ok: 'Delete', danger: true })) {
            const pid = fo.projectId;
            await deleteFolder(fo);
            toast('Folder deleted');
            if (location.hash.startsWith('#/f/')) go(`#/p/${pid}`, true); else rerender();
          }
        },
      },
    ],
  });
}
function fileMenu(f, inEditor) {
  sheet({
    title: f.title,
    items: [
      ...(isFreewrite(f) ? [] : [{ label: 'Steps', icon: 'flow', hint: (() => { const n = stageNext(f); return n ? `Next: ${n.label} · ${songLength(f)}` : `Every step done · ${songLength(f)}`; })(), onClick: () => finishSheet(f) }]),
      ...(isFreewrite(f) || statusOf(f) === 'done' ? [] : inWeek(f) ? [{ label: 'Park it', icon: 'pause', hint: 'Out of this week — it stays in Recent', onClick: () => { weekPark(f); toast(`“${f.title}” parked`); if (!S.cur) rerender(); } }] : [{ label: 'Back into this week', icon: 'play', hint: 'One of your two songs on the go', onClick: () => weekBack(f) }]),
      { label: 'Song brief', icon: 'pen', hint: briefLine(f) || 'What it’s about, its mood, the hook, key words', onClick: () => briefSheet(f, () => { if (inEditor && E && E.briefChanged) E.briefChanged(); }) },
      ...(isFreewrite(f) || statusOf(f) === 'done' ? [] : [{ label: 'Due date', icon: 'flame', hint: dueInfo(f) ? dueInfo(f).text : 'When it should be done — counted down on its row', onClick: () => dueSheet(f, () => { if (!S.cur) rerender(); }) }]),
      ...(inEditor && E ? [{ label: 'Rehearse the song', icon: 'loop', hint: 'Loop it over the beat, words lit as you go', onClick: () => E.rehearse() }] : []),
      ...(inEditor && E ? [{ label: 'Teleprompter', icon: 'play', hint: 'The whole song big, once through over the beat — to record or perform', onClick: () => E.prompter() }] : []),
      { label: 'Share & export…', icon: 'share', hint: 'Copy, PDF, .txt', onClick: () => shareMenu(f) },
      { label: 'Move to…', icon: 'move', onClick: () => moveFile(f) },
      { label: 'More…', icon: 'more', hint: 'Rename, duplicate, versions', onClick: () => fileMore(f, inEditor) },
      {
        label: 'Delete song', icon: 'trash', danger: true,
        onClick: async () => {
          if (await confirmBox({ title: 'Delete song?', message: `“${f.title}” will be permanently deleted.`, ok: 'Delete', danger: true })) {
            const back = f.folderId ? `#/f/${f.folderId}` : `#/p/${f.projectId}`;
            await deleteFile(f);
            toast('Song deleted');
            if (inEditor) go(back, true); else rerender();
          }
        },
      },
    ],
  });
}
/** The song actions you reach for less often. */
function fileMore(f, inEditor) {
  sheet({
    title: f.title,
    items: [
      { label: 'Rename', icon: 'edit', onClick: () => renameFile(f) },
      { label: 'Duplicate', icon: 'copy', onClick: async () => {
        const copy = normFile(JSON.parse(JSON.stringify({ ...f, id: FP.uid(), title: `${f.title} copy`, created: Date.now() })));
        S.files.push(copy);
        await saveNow('files', copy);
        toast('Duplicated');
        if (!inEditor) rerender();
      } },
      { label: 'Versions…', icon: 'loop', hint: 'Look back, restore', onClick: () => versionsSheet(f) },
    ],
  });
}
/** Every way out for a song's lyrics, in one place. */
function shareMenu(f) {
  sheet({
    title: 'Share & export',
    items: [
      ...(navigator.share ? [{ label: 'Share lyrics', icon: 'share', onClick: () => { navigator.share({ title: f.title, text: `${f.title}\n\n${f.text}` }).catch(() => {}); markExported(f); } }] : []),
      { label: 'Copy lyrics', icon: 'file', onClick: async () => { try { await navigator.clipboard.writeText(f.text); toast('Lyrics copied'); markExported(f); } catch (e) { toast('Clipboard unavailable'); } } },
      { label: 'PDF lyric sheet…', icon: 'download', hint: 'Section headings, bar numbers, tempo and key — print or save as PDF', onClick: () => printSheet(f) },
      { label: 'Download as text', icon: 'download', hint: '.txt', onClick: () => { download(`${f.title}.txt`, new Blob([`${f.title}\n\n${f.text}\n`], { type: 'text/plain' })); markExported(f); } },
      { label: 'Text with timings', icon: 'download', hint: '.txt · each section and bar at its time over the beat', onClick: async () => { download(`${f.title} (timed).txt`, new Blob([await timedLyrics(f, false)], { type: 'text/plain' })); markExported(f); } },
      { label: 'Timed lyrics (.lrc)', icon: 'download', hint: 'For players and karaoke apps that show lyrics in time', onClick: async () => { download(`${f.title}.lrc`, new Blob([await timedLyrics(f, true)], { type: 'text/plain' })); markExported(f); } },
    ],
  });
}
/** Where bar 1 falls in the song's imported beat (s), so timings line up with the beat file; 0 without one. */
async function beatOffset(f) {
  if (!f.track || !f.track.id) return 0;
  try { const b = await db.get('beats', f.track.id); return (b && b.offset) || 0; } catch (e) { return 0; }
}
/** m:ss.s, and the .lrc form mm:ss.xx. */
const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const lrcClock = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}`;
/**
 * The lyrics with times: every bar (rests too) lasts a bar at the song's tempo, from bar 1 of the
 * imported beat. Text: sections as headings with their start, each bar's line after its time. LRC:
 * the standard timed-lyrics format, one [mm:ss.xx] line per written bar.
 */
async function timedLyrics(f, lrc) {
  const off = await beatOffset(f), bar = 240 / (f.bpm || 90), out = [];
  let i = 0;
  for (const r of f.sheet || []) {
    const t = off + i * bar;
    if (r.type === 'label') { if (!lrc) out.push('', `[${r.text}]  ${clock(t)}`); continue; }
    if (r.type !== 'bar') continue;
    const text = barView(r.cells).text;
    if (text) out.push(lrc ? `[${lrcClock(t)}]${text}` : `${clock(t).padStart(7)}  ${text}`);
    i++;
  }
  const len = off + i * bar;
  return lrc
    ? `[ti:${f.title}]\n[length:${lrcClock(len).slice(0, 5)}]\n[re:LosSoulx FlowPad]\n${out.join('\n')}\n[${lrcClock(len)}]\n`
    : `${f.title}\n${f.bpm} BPM · ${i} bars · ${clock(len)}${off ? ` · from bar 1 of the beat (${clock(off)} in)` : ''}\n${out.join('\n')}\n`;
}
/** The PDF lyric sheet's options (kept), then the print dialog. */
function printSheet(f) {
  const o = (S.settings.printOpts ||= { nums: true, bold: true, cols: false });
  const sw = (k, label, sub) => `<label class="set-row"><div><div class="lbl">${label}</div><div class="sub">${sub}</div></div><input type="checkbox" class="switch" data-po="${k}" ${o[k] ? 'checked' : ''}></label>`;
  const sh = sheet({
    title: 'PDF lyric sheet',
    html: `${sw('nums', 'Bar numbers', 'So a producer or engineer can say “bar 17”')}${sw('bold', 'Stresses in bold', 'Stressed syllables in bold caps — the cadence on paper')}${sw('cols', 'Two columns', 'A long song on fewer pages')}
      <p class="src">Your browser’s print dialog saves it as a PDF (Destination → Save as PDF).</p>
      <div class="sheet-actions"><button class="btn primary" data-a="pgo">${icon('download', 'sm')}Print or save as PDF</button></div>`,
    actions: { pgo: () => { sh.close(); printLyrics(f, o); markExported(f); } },
  });
  sh.el.addEventListener('change', (e) => { const k = e.target.dataset.po; if (k) { o[k] = e.target.checked; saveSettings(); } });
}
/**
 * A print-only lyric sheet: title, tempo, key and length; sections as headings with their bar count;
 * optionally bar numbers, stressed syllables in bold caps, two columns. The browser's print dialog
 * saves it as PDF.
 */
function printLyrics(f, o = { nums: false, bold: true, cols: false }) {
  const old = $('#print');
  if (old) old.remove();
  const sheetEl = document.createElement('div');
  sheetEl.id = 'print';
  sheetEl.className = o.cols ? 'pcols' : '';
  const line = (l) => (!o.bold ? esc(l) : syl.analyzeLine(l).tokens.map((t) => (!t.word || (t.syls[0] && t.syls[0].num) ? esc(t.text)
    : t.syls.map((s) => (s.s === 1 ? `<b>${esc(s.t.toUpperCase())}</b>` : esc(s.t))).join(''))).join(''));
  const rows = f.sheet || [], tk = f.track && (typeof beatsCache !== 'undefined' && beatsCache || []).find((b) => b.id === f.track.id);
  const key = tk && beatKey(tk);
  const secBars = (i) => { let n = 0; for (let j = i + 1; j < rows.length && rows[j].type !== 'label'; j++) if (rows[j].type === 'bar') n++; return n; };
  let n = 0;
  const body = rows.map((r, i) => {
    if (r.type === 'label') return `<h2>${esc(r.text)}${o.nums ? ` <span class="pbars">${plural(secBars(i), 'bar')}</span>` : ''}</h2>`;
    if (r.type !== 'bar') return '<div class="pgap"></div>';
    n++;
    const text = barView(r.cells).text;
    if (!text) return o.nums ? `<p class="prest"><span class="pn">${n}</span>—</p>` : '';
    return `<p>${o.nums ? `<span class="pn">${n}</span>` : ''}${line(text)}</p>`;
  }).join('');
  sheetEl.innerHTML = `<h1>${esc(f.title)}</h1><p class="pmeta">${esc([pathOf(f), `${f.bpm} BPM`, key || '', songLength(f).split(' · ')[0], barsTime(n, f.bpm)].filter(Boolean).join(' · '))}</p>`
    + `<div class="pbody">${body}</div><p class="pfoot">LosSoulx FlowPad</p>`;
  document.body.appendChild(sheetEl);
  const done = () => { sheetEl.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50); // if afterprint never fires (some iOS versions), the next print replaces it
}

async function renameFile(f) {
  const v = await ask({ title: 'Rename', value: f.title === 'Untitled' ? '' : f.title, placeholder: 'Song title' });
  if (!v) return;
  f.title = v;
  await saveNow('files', f);
  const t = $('.tb-t');
  if (t && S.cur === f) t.textContent = v; else rerender();
}
function moveFile(f) {
  const items = [];
  for (const p of [...S.projects].sort((a, b) => a.name.localeCompare(b.name))) {
    items.push({ label: p.name, icon: 'project', on: f.projectId === p.id && !f.folderId, onClick: () => doMove(f, p.id, null) });
    for (const fo of foldersIn(p.id)) items.push({ label: fo.name, icon: 'folder', indent: true, on: f.folderId === fo.id, onClick: () => doMove(f, p.id, fo.id) });
  }
  sheet({ title: 'Move to', items });
}
async function doMove(f, pid, fid) {
  f.projectId = pid;
  f.folderId = fid;
  await saveNow('files', f);
  toast(`Moved to ${fid ? folder(fid).name : proj(pid).name}`);
  rerender();
}
function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name.replace(/[\\/:*?"<>|]+/g, '-');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

GA['more-file'] = (el) => { const f = file(el.dataset.id); if (f) fileMenu(f); };
GA['more-folder'] = (el) => { const fo = folder(el.dataset.id); if (fo) folderMenu(fo); };
GA['more-project'] = (el) => { const p = proj(el.dataset.id); if (p) projectMenu(p); };
GA.settings = () => openSettings();
GA.metro = () => { if (E && E.openBeat) E.openBeat(); }; // the BPM pill: tempo and the click live in the Beat panel

// ---------- BPM (shared by the beat panel and flow) ----------
const curBpm = () => (S.cur ? S.cur.bpm : S.settings.bpm);
function setBpm(v) {
  v = clamp(Math.round(v), 40, 220);
  if (S.cur) { S.cur.bpm = v; saveSoon('files', S.cur); } else { S.settings.bpm = v; saveSettings(); }
  audio.update({ bpm: v });
  $$('[data-bpm]').forEach((e) => { e.textContent = v; });
  const r = $('#mbr');
  if (r && +r.value !== v) r.value = v;
}
const bpmCtl = (v) => `<div class="bpm"><button class="icon-btn" data-a="bpm-dn" aria-label="Slower">${icon('minus')}</button><button class="bpm-v" data-a="bpm-set" aria-label="Set tempo"><b data-bpm>${v}</b><span>BPM</span></button><button class="icon-btn" data-a="bpm-up" aria-label="Faster">${icon('plus')}</button></div>`;
GA['bpm-dn'] = (el) => { if (el._held) { el._held = false; return; } setBpm(curBpm() - 1); };
GA['bpm-up'] = (el) => { if (el._held) { el._held = false; return; } setBpm(curBpm() + 1); };
GA['bpm-set'] = async () => {
  const v = await ask({ title: 'Tempo (BPM)', value: String(curBpm()), ok: 'Set', inputmode: 'numeric' });
  if (v && !isNaN(+v)) setBpm(+v);
};
// press-and-hold on − / + to scrub the tempo
let holdT = 0, holdI = 0;
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('[data-a="bpm-up"],[data-a="bpm-dn"]');
  if (!b) return;
  const d = b.dataset.a === 'bpm-up' ? 1 : -1;
  holdT = setTimeout(() => { holdI = setInterval(() => { b._held = true; setBpm(curBpm() + d); }, 70); }, 420);
});
const endHold = () => { clearTimeout(holdT); clearInterval(holdI); };
document.addEventListener('pointerup', endHold, true);
document.addEventListener('pointercancel', endHold, true);


// =====================================================================
// KEEPING LYRICS SAFE — everything lives in this browser's storage
// =====================================================================
let persisted = null; // true once the browser agrees not to clear our storage by itself; null: can't ask
/** Ask the browser to keep our storage (at start, after installing, and from Settings). */
async function protectStorage() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return;
    persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch (e) { /* not supported */ }
}
// installed to the home screen: browsers usually agree then
window.addEventListener('appinstalled', () => { setTimeout(protectStorage, 1000); });
const storageNote = () => (persisted ? 'On — the browser won’t clear your lyrics by itself' : persisted === false ? 'Off — tap to ask the browser again' : 'Not available in this browser');
/** How much this device holds for FlowPad, e.g. "12 MB used". */
async function storageUse() {
  try {
    if (!navigator.storage || !navigator.storage.estimate) return '';
    const { usage } = await navigator.storage.estimate();
    return usage == null ? '' : `${mb(usage)} used`;
  } catch (e) { return ''; }
}
/** Saved rhythms (from before Rhythm went) as templates: their hits as stresses, the last one the rhyme. */
const flowsAsTemplates = (flows, have = []) => flows
  .filter((x) => x && x.steps && x.steps.length >= 2 && !have.some((t) => t.id === `f-${x.id}`))
  .map((x) => ({ id: `f-${x.id}`, name: x.name || 'Rhythm', shape: FP.tpl.fromSteps(x.steps, x.n || 16), user: true }));
const backupData = () => ({ app: 'FlowPad', version: 1, exported: new Date().toISOString(), projects: S.projects, folders: S.folders, files: S.files, patterns: S.patterns, bars: S.bars, reps: S.reps, templates: S.templates, phrases: S.phrases });
const backupDay = () => new Date().toISOString().slice(0, 10);
function backedUp() {
  S.settings.lastBackup = Date.now();
  S.settings.backupSnooze = 0;
  saveSettings();
}
/** Lyrics only: songs, folders and drum patterns, as a small .json. */
function exportBackup() {
  download(`flowpad-backup-${backupDay()}.json`, new Blob([JSON.stringify(backupData(), null, 1)], { type: 'application/json' }));
  backedUp();
  toast('Backup saved — keep it somewhere safe (Drive, email, cloud)');
}
const AUDIO_EXT = { 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac', 'video/mp4': 'mp4', 'video/quicktime': 'mov' };
const extOf = (type) => AUDIO_EXT[String(type || '').split(';')[0]] || 'bin';
/** What a full backup will hold, and how big it'll be. */
async function backupAudio() {
  const [beats, takes] = await Promise.all([db.all('beats'), db.all('recordings')]);
  const size = [...beats, ...takes].reduce((n, x) => n + ((x.blob && x.blob.size) || 0), 0);
  return { beats, takes, size };
}
const mb = (n) => `${n < 1e6 ? '< 1' : Math.round(n / 1e6)} MB`;
/**
 * Everything: a .zip of the lyrics backup plus every imported beat and take as its own audio
 * file (backup.json says which is which), so a new phone or a cleared browser gets them all back.
 */
async function exportFull() {
  const { beats, takes } = await backupAudio();
  const strip = (x, dir) => { const { blob, ...rest } = x; return blob ? { ...rest, audio: `${dir}/${x.id}.${extOf(blob.type)}`, audioType: blob.type } : rest; };
  const data = { ...backupData(), beats: beats.map((b) => strip(b, 'beats')), recordings: takes.map((t) => strip(t, 'takes')) };
  const entries = [{ name: 'backup.json', data: JSON.stringify(data, null, 1) }];
  [...beats, ...takes].forEach((x, i) => { const m = (i < beats.length ? data.beats : data.recordings)[i < beats.length ? i : i - beats.length]; if (x.blob && m.audio) entries.push({ name: m.audio, data: x.blob }); });
  toast('Packing your backup…');
  const zip = await FP.zip.build(entries);
  download(`flowpad-backup-${backupDay()}.zip`, zip);
  backedUp();
  toast(`Backup saved (${mb(zip.size)}) — keep it somewhere safe (Drive, email, cloud)`);
}
/** Back up: everything (with the audio), or just the lyrics. */
async function backupSheet(after) {
  const { beats, takes, size } = await backupAudio();
  const what = [beats.length && plural(beats.length, 'beat'), takes.length && plural(takes.length, 'old recording')].filter(Boolean).join(' and ');
  sheet({
    title: 'Back up',
    items: [
      { label: 'Everything', icon: 'download', hint: `Songs, bar bank, patterns${what ? `, ${what}` : ''} · .zip · ${mb(size)}`, onClick: async () => { try { await exportFull(); } catch (e) { toast('Couldn’t pack the backup — try Lyrics only'); } if (after) after(); } },
      { label: 'Lyrics only', icon: 'file', hint: 'Songs, folders, bar bank and patterns · small .json', onClick: () => { exportBackup(); if (after) after(); } },
      ...(takes.length ? [{ label: 'Delete old recordings', icon: 'trash', danger: true, hint: `${plural(takes.length, 'recording')} from before recording was removed · frees ${mb(takes.reduce((n, t) => n + ((t.blob && t.blob.size) || 0), 0))}`, onClick: () => deleteOldRecordings(takes) }] : []),
    ],
  });
}
/** Recording is gone from FlowPad; this frees the space its leftover takes still hold. */
async function deleteOldRecordings(takes) {
  if (!(await confirmBox({ title: 'Delete old recordings?', message: `${plural(takes.length, 'recording')} will be permanently deleted. Back up Everything first if you want to keep them.`, ok: 'Delete', danger: true }))) return;
  await Promise.all(takes.map((t) => db.del('recordings', t.id)));
  toast(`Deleted ${plural(takes.length, 'old recording')}`);
}
/** Restore a .json or .zip backup: added to the library, songs already here updated to it. */
async function restoreBackup(fl) {
  let data, files = null;
  try {
    if (/\.zip$/i.test(fl.name) || fl.type === 'application/zip' || fl.type === 'application/x-zip-compressed') {
      files = await FP.zip.read(fl);
      data = JSON.parse(await files.get('backup.json').text());
    } else data = JSON.parse(await fl.text());
    if (!data || data.app !== 'FlowPad') throw new Error('not a FlowPad backup');
  } catch (err) {
    toast('That file isn’t a FlowPad backup');
    return false;
  }
  const n = (data.files || []).length, audio = files ? (data.beats || []).length + (data.recordings || []).length : 0;
  if (!(await confirmBox({ title: 'Restore this backup?', message: `${plural(n, 'song')}${audio ? ` and ${(audio === 1 ? '1 beat or take' : `${audio} beats and takes`)}` : ''} will be added. Songs that are already here are updated to the backup.`, ok: 'Restore' }))) return false;
  for (const s of ['projects', 'folders', 'files', 'patterns', 'bars']) for (const o of data[s] || []) await db.put(s, o);
  // templates and phrases: added to yours (the same one once); an older backup's saved rhythms, as templates
  const tpls = [...(data.templates || []), ...flowsAsTemplates(data.flows || [], [...S.templates, ...(data.templates || [])])];
  for (const [k, list] of [['templates', tpls], ['phrases', data.phrases || []]]) {
    const have = new Set(S[k].map((x) => x.id)), add = list.filter((x) => x && !have.has(x.id));
    if (add.length) { S[k] = [...S[k], ...add]; await db.put('kv', { id: k, list: S[k] }); }
  }
  if (data.reps && data.reps.days) {
    // bars written per day: the higher count of the two for each day, the earlier start
    const days = { ...S.reps.days };
    for (const [k, n] of Object.entries(data.reps.days)) days[k] = Math.max(days[k] || 0, n);
    const start = [S.reps.start, data.reps.start].filter(Boolean).sort()[0] || null;
    await db.put('kv', { id: 'reps', days, start });
  }
  if (files) {
    for (const [store, list] of [['beats', data.beats], ['recordings', data.recordings]]) {
      for (const m of list || []) {
        const b = m.audio && files.get(m.audio);
        if (!b) continue;
        const { audio: _, audioType, ...rec } = m;
        await db.put(store, { ...rec, blob: new Blob([b], { type: audioType || '' }) });
      }
    }
  }
  await load();
  toast('Backup restored');
  return true;
}
// ---------- installing the app (home screen, full-screen, offline, storage kept more reliably) ----------
let installEvt = null; // Chrome / Edge / Android hand us their install prompt to show at a good moment
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
  // show the offer now if it's due and we're on the home screen — not in the middle of a search, and
  // not with a sheet open (a redraw would close it). Otherwise it shows the next time home draws.
  const q = document.querySelector('#q');
  if ((location.hash === '' || location.hash === '#/') && installOffer() === 'prompt' && !openSheets.length && !document.querySelector('.notice:not(.recap)') && !(q && q.value)) rerender();
});
window.addEventListener('appinstalled', () => { installEvt = null; S.settings.installed = true; saveSettings(); toast('FlowPad is on your home screen'); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** Offer installing from the second visit on, once there's a song — unless installed or dismissed. */
function installOffer() {
  if (standalone() || S.settings.installed || S.settings.installDismissed || (S.settings.opens || 0) < 2 || !S.files.length) return null;
  if (installEvt) return 'prompt';
  if (isIOS()) return 'ios';
  return null;
}
async function installNow() {
  if (!installEvt) return;
  installEvt.prompt();
  const { outcome } = await installEvt.userChoice;
  installEvt = null;
  if (outcome !== 'accepted') { S.settings.installDismissed = true; saveSettings(); }
}

/** Time for a reminder: lyrics changed since the last backup, and it's been a week (or never, after 3 days). */
function backupDue() {
  if (!S.files.length || Date.now() < (S.settings.backupSnooze || 0)) return false;
  const last = S.settings.lastBackup || 0;
  if (!S.files.some((f) => (f.updated || 0) > last)) return false;
  if (last) return Date.now() - last > 7 * 864e5;
  return Date.now() - Math.min(...S.files.map((f) => f.created || Date.now())) > 3 * 864e5;
}
