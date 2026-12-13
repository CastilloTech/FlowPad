/* LosSoulx FlowPad — writing every day: the rule of 100, the bar bank, freewrites, and search. */
'use strict';

// ---------- days (local, so "today" ends at your midnight) ----------
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = dayOf(k); d.setDate(d.getDate() + n); return dayKey(d); };
const daysBetween = (a, b) => Math.round((dayOf(b) - dayOf(a)) / 864e5);

// =====================================================================
// THE RULE OF 100 — Alex Hormozi's: do the work 100 times a day, for 100 days, before you judge
// whether it works. Here a rep is a bar: every bar you write (in a song or a freewrite) counts once,
// the first time it gets words. Copies, harvests and bars put back from the bank don't count again.
// =====================================================================
const repTarget = () => S.settings.repTarget || 100;
const barsOn = (k) => S.reps.days[k] || 0;
const barsToday = () => barsOn(dayKey());
const barsTotal = () => Object.values(S.reps.days).reduce((a, n) => a + n, 0);

/** n more bars written today. */
function countBars(n) {
  if (!n) return;
  const k = dayKey(), before = barsOn(k), t = repTarget();
  S.reps.days[k] = before + n;
  if (!S.reps.start) S.reps.start = k;
  saveSoon('kv', S.reps);
  if (before < t && before + n >= t) {
    window.dispatchEvent(new CustomEvent('fp:reps', { detail: { target: t } })); // Flow mode says so its own way
    buzz([30, 60, 30]);
    const st = streak();
    toast(`${t} bars today ✓${st > 1 ? ` — ${st}-day streak` : ''}`);
  }
}
/** Days in a row at the target, up to today (or yesterday, while today's still going). */
function streak() {
  const t = repTarget();
  let k = dayKey(), n = 0;
  const met = (d) => barsOn(d) >= t || !!(S.ws && S.ws.shielded && S.ws.shielded[d]); // a streak shield covers a missed day
  if (!met(k)) k = addDays(k, -1);
  while (met(k)) { n++; k = addDays(k, -1); }
  return n;
}
/** Where this run of 100 days stands. */
function repRun() {
  const today = dayKey(), start = S.reps.start || today, t = repTarget();
  const day = daysBetween(start, today) + 1;
  let hit = 0;
  for (let i = 0; i < Math.min(day, 100); i++) if (barsOn(addDays(start, i)) >= t) hit++;
  return { start, today, day, hit, done: day > 100 };
}

function repsCard() {
  if (S.settings.repsHidden) return '';
  const t = repTarget(), n = barsToday(), st = streak(), { start, today, day, hit, done } = repRun();
  const cells = range(100).map((i) => {
    const k = addDays(start, i), m = barsOn(k);
    const c = k > today ? 'fut' : m >= t || (S.ws && S.ws.shielded[k]) ? 'met' : m > 0 ? 'part' : k === today ? '' : 'miss';
    return `<i class="${c}${k === today ? ' now' : ''}"></i>`;
  }).join('');
  return `<div class="reps" data-a="reps" role="button" tabindex="0" aria-label="Rule of 100: ${n} of ${t} bars today. Day ${Math.min(day, 100)} of 100.">
    <span class="reps-h"><span class="reps-t">Rule of 100</span><span class="reps-d">${done ? `100 days done · ${hit} hit` : `Day ${day} of 100`}</span></span>
    <span class="reps-row"><span class="reps-n"><b>${n}</b> / ${t} bars today${n >= t ? ' ✓' : ''}</span><button class="btn primary reps-go" data-a="fwgo">${icon('pen', 'sm')}Freewrite</button></span>
    <span class="reps-bar${n >= t ? ' met' : ''}"><i style="width:${Math.min(100, (n / t) * 100)}%"></i></span>
    <span class="reps-s">${st ? `${plural(st, 'day')} in a row · ` : ''}${barsTotal().toLocaleString()} bars total</span>
    <span class="reps-grid" aria-hidden="true">${cells}</span>
  </div>`;
}

/** What it is, the daily target, a fresh 100 days, and whether it shows on the home screen. */
function repsSheet(after) {
  const { day, hit, done } = repRun(), best = Math.max(0, ...Object.values(S.reps.days));
  const sh = sheet({
    title: 'Rule of 100',
    html: `<p class="msg">Alex Hormozi’s rule of 100: do the work 100 times a day for 100 days before you decide whether it’s working. Volume first — getting good comes from the reps.</p>
      <p class="msg">Here a rep is a bar. Every bar you write counts once, in a song or a freewrite. Copies, harvests and bars from the bank don’t count again.</p>
      <div class="set-row"><div class="lbl">Bars a day</div><div class="seg" id="rt">${[25, 50, 100, 200].map((v) => `<button data-v="${v}" class="${repTarget() === v ? 'on' : ''}">${v}</button>`).join('')}</div></div>
      <label class="set-row"><div><div class="lbl">On the home screen</div><div class="sub">Today’s bars and your 100 days</div></div><input type="checkbox" class="switch" id="rshow" ${S.settings.repsHidden ? '' : 'checked'}></label>
      <p class="src">${done ? '100 days done' : `Day ${day} of 100`} · ${plural(hit, 'day')} at the target · ${barsTotal().toLocaleString()} bars total · best day ${best}</p>
      <div class="sheet-actions"><button class="btn" data-a="rweek">${icon('sparkle', 'sm')}This week</button><button class="btn" data-a="rnew">Start a new 100 days</button></div>`,
    actions: {
      rweek: () => { sh.close(); recapSheet(); },
      rnew: async () => {
        if (!(await confirmBox({ title: 'Start a new 100 days?', message: 'Day 1 is today. Every bar you’ve written stays counted.', ok: 'Start' }))) return;
        S.reps.start = dayKey();
        saveSoon('kv', S.reps);
        sh.close();
        if (after) after();
      },
    },
  });
  $('#rt', sh.el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    S.settings.repTarget = +b.dataset.v;
    saveSettings();
    $$('#rt button', sh.el).forEach((x) => x.classList.toggle('on', x === b));
    if (after) after();
  });
  $('#rshow', sh.el).addEventListener('change', (e) => { S.settings.repsHidden = !e.target.checked; saveSettings(); if (after) after(); });
}
/** The home screen's card, redrawn where it is (a full redraw would close the sheet you're in). */
function refreshRepsCard() {
  const main = $('#home-main');
  if (!main) return;
  const old = $('.reps', main), html = repsCard();
  if (old) { if (html) old.outerHTML = html; else old.remove(); } else if (html) main.insertAdjacentHTML('afterbegin', html);
}
GA.reps = () => repsSheet(refreshRepsCard);

// =====================================================================
// THE BAR BANK — single bars kept for later: their words on their steps, and where they came from.
// =====================================================================
const bankBar = (id) => S.bars.find((b) => b.id === id);
const bankSorted = () => [...S.bars].sort((a, b) => (b.created || 0) - (a.created || 0));

async function bankAdd(cells, from) {
  const now = Date.now();
  const b = { id: FP.uid(), cells: [...cells], text: barView(cells).text, fileId: from ? from.id : null, fileTitle: from ? from.title : '', created: now, updated: now };
  S.bars.push(b);
  await db.put('bars', b);
  return b;
}
async function bankRemove(id) {
  S.bars = S.bars.filter((b) => b.id !== id);
  await db.del('bars', id);
}
/** A bar from the bank as a row of a song (already counted: it was written once). */
const bankRow = (b) => ({ type: 'bar', cells: [...b.cells], pat: null, c: 1 });

/** A song's text and per-bar beats, from its rows (what the editor does as you type). */
function syncSheet(f) {
  const bars = {};
  f.text = f.sheet.map((row, i) => {
    if (row.type === 'bar') { if (row.pat) bars[i] = row.pat; return barView(row.cells).text; }
    return row.type === 'label' ? `[${row.text}]` : '';
  }).join('\n');
  f.beat.bars = bars;
}

const hl = (text, q) => {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  return i < 0 ? esc(text) : `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`;
};
function bankItem(b, q = '') {
  const sub = [b.fileTitle && `from ${b.fileTitle}`, plural(syl.count(b.text), 'syllable'), ago(b.created)].filter(Boolean).join(' · ');
  const tags = (b.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  return `<li class="row" data-a="bk" data-id="${b.id}"><span class="row-ic">${icon('bank')}</span><div class="row-main"><div class="row-t wrap">${hl(b.text, q)}</div><div class="row-s">${tags}${esc(sub)}</div></div><span class="icon-btn" aria-hidden="true">${icon('more')}</span></li>`;
}

function BarBank() {
  setTop({ back: '#/', title: 'Bar bank', sub: plural(S.bars.length, 'bar') });
  view.innerHTML = `<div class="page no-tabs">
    ${S.bars.length
      ? `<label class="search sm">${icon('search')}<input id="bq" type="search" placeholder="Search your bars" autocomplete="off" aria-label="Search your bars"></label>${tagsUsed().length ? `<div class="chips tagf" id="tagf">${tagsUsed().map((t) => `<button class="chip sm" data-tag="${esc(t)}" aria-pressed="false">${esc(t)}</button>`).join('')}</div>` : ''}<ul class="list" id="bl"></ul>`
      : empty('bank', 'No bars banked yet', 'In a song, tap a bar’s ⋯ and pick Move to bar bank. After a freewrite, the lines you pick can go here too.')}
  </div>`;
  const list = $('#bl'), q = $('#bq');
  if (!list) return;
  const show = () => {
    const s = q.value.trim().toLowerCase();
    const hits = bankSorted().filter((b) => (!tag || (b.tags || []).includes(tag)) && (!s || `${b.text}\n${b.fileTitle}\n${(b.tags || []).join(' ')}`.toLowerCase().includes(s)));
    list.innerHTML = hits.length ? hits.map((b) => bankItem(b, s)).join('') : `<li>${empty('search', 'No matches', 'Try another word.')}</li>`;
  };
  let tag = null;
  const tf = $('#tagf');
  if (tf) tf.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tag]');
    if (!b) return;
    tag = tag === b.dataset.tag ? null : b.dataset.tag;
    $$('[data-tag]', tf).forEach((x) => { x.classList.toggle('on', x.dataset.tag === tag); x.setAttribute('aria-pressed', String(x.dataset.tag === tag)); });
    show();
  });
  q.addEventListener('input', show);
  show();
}

// ---------- tags: what kind of bar it is, to find it again once the bank is big ----------
const TAGS = ['Punchline', 'Hook', 'Metaphor', 'Wordplay', 'Intro', 'Outro', 'Storytelling'];
const tagsUsed = () => [...new Set(S.bars.flatMap((b) => b.tags || []))].sort();
function tagSheet(b) {
  const all = () => [...new Set([...TAGS, ...tagsUsed()])];
  const sh = sheet({
    title: 'Tags',
    html: `<div class="chips" id="tgs"></div><div class="sheet-actions"><button class="btn" data-a="tgnew">${icon('plus', 'sm')}New tag</button><button class="btn primary" data-close>Done</button></div>`,
    actions: {
      tgnew: async () => {
        const v = (await ask({ title: 'New tag', placeholder: 'Flex, story, closer…', ok: 'Add' }) || '').trim();
        if (!v) return;
        b.tags = [...new Set([...(b.tags || []), v[0].toUpperCase() + v.slice(1)])];
        await saveNow('bars', b);
        draw();
      },
    },
  });
  const box = $('#tgs', sh.el);
  const draw = () => { box.innerHTML = all().map((t) => `<button class="chip sm${(b.tags || []).includes(t) ? ' on' : ''}" data-t="${esc(t)}" aria-pressed="${(b.tags || []).includes(t)}">${esc(t)}</button>`).join(''); };
  box.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-t]');
    if (!c) return;
    const t = c.dataset.t, has = (b.tags || []).includes(t);
    b.tags = has ? b.tags.filter((x) => x !== t) : [...(b.tags || []), t];
    await saveNow('bars', b);
    buzz(6);
    draw();
  });
  sh.onclose = () => { if (location.hash === '#/b') rerender(); };
  draw();
}

/** A banked bar: into a song, copied, its words changed, or let go. */
GA.bk = (el) => {
  const b = bankBar(el.dataset.id);
  if (!b) return;
  sheet({
    title: b.text.length > 40 ? `${b.text.slice(0, 40).trim()}…` : b.text,
    items: [
      { label: 'Add to a song…', icon: 'plus', hint: 'At the end of it; it stays in the bank too', onClick: () => songPicker(b) },
      { label: 'Tags…', icon: 'sparkle', hint: (b.tags || []).join(', ') || 'Punchline, hook, metaphor…', onClick: () => tagSheet(b) },
      { label: 'Copy words', icon: 'copy', onClick: async () => { try { await navigator.clipboard.writeText(b.text); toast('Copied'); } catch (e) { toast('Clipboard unavailable'); } } },
      { label: 'Edit words', icon: 'edit', hint: 'Spread evenly over the bar again', onClick: async () => {
        const v = await ask({ title: 'Edit bar', value: b.text });
        if (!v || v === b.text) return;
        b.cells = SH.spreadCells(v, 'even');
        b.text = barView(b.cells).text;
        await saveNow('bars', b);
        rerender();
      } },
      { label: 'Delete', icon: 'trash', danger: true, onClick: async () => {
        await bankRemove(b.id);
        rerender();
        toast('Bar deleted', { label: 'Undo', fn: async () => { S.bars.push(b); await db.put('bars', b); rerender(); } });
      } },
    ],
  });
};

/** Which song a banked bar goes into: the latest ones, or a new one. */
function songPicker(b) {
  const songs = [...S.files].sort(byUpd).slice(0, 15);
  sheet({
    title: 'Add to a song',
    items: [
      { label: 'New song', icon: 'plus', hint: 'With this bar first', onClick: async () => {
        const p = await scratchProject(), now = Date.now();
        const f = normFile({ id: FP.uid(), projectId: p.id, folderId: null, title: 'Untitled', created: now, updated: now, bpm: S.settings.bpm, beat: { def: patternsSorted()[0]?.id || 'p-boombap', bars: {} }, sheet: [bankRow(b)] });
        syncSheet(f);
        S.files.push(f);
        await saveNow('files', f);
        go(`#/e/${f.id}`);
      } },
      ...songs.map((f) => ({ label: f.title, icon: isFreewrite(f) ? 'pen' : 'file', hint: pathOf(f), onClick: () => addToSong(f, b) })),
    ],
  });
}
async function addToSong(f, b) {
  const rows = f.sheet, last = rows[rows.length - 1];
  // a trailing empty bar takes it; otherwise it goes after the last line
  if (last && last.type === 'bar' && !last.cells.some((c) => c.trim())) rows[rows.length - 1] = bankRow(b);
  else rows.push(bankRow(b));
  syncSheet(f);
  await saveNow('files', f);
  toast(`Added to “${f.title}”`, { label: 'Open', fn: () => go(`#/e/${f.id}`) });
}

/** Pick a banked bar (for the editor's "Insert from bar bank"). */
function bankPick(onPick) {
  const sh = sheet({
    title: 'Bar bank',
    html: `<label class="search sm">${icon('search')}<input id="bpq" type="search" placeholder="Search your bars" autocomplete="off" aria-label="Search your bars"></label><ul class="list" id="bpl"></ul>`,
  });
  const q = $('#bpq', sh.el), list = $('#bpl', sh.el);
  const show = () => {
    const s = q.value.trim().toLowerCase();
    const hits = bankSorted().filter((b) => !s || b.text.toLowerCase().includes(s));
    list.innerHTML = hits.length
      ? hits.map((b) => `<li class="row" data-pick="${b.id}"><span class="row-ic">${icon('bank')}</span><div class="row-main"><div class="row-t wrap">${hl(b.text, s)}</div><div class="row-s">${esc(b.fileTitle ? `from ${b.fileTitle}` : ago(b.created))}</div></div></li>`).join('')
      : `<li>${empty('search', 'No matches', 'Try another word.')}</li>`;
  };
  q.addEventListener('input', show);
  list.addEventListener('click', (e) => {
    const r = e.target.closest('[data-pick]');
    if (!r) return;
    sh.close();
    onPick(bankBar(r.dataset.pick));
  });
  show();
}

// =====================================================================
// FREEWRITES — every one in the Freewrites folder on the home screen, named by when you wrote it.
// =====================================================================
const fwProject = () => S.projects.find((p) => p.kind === 'freewrites');
const isFreewrite = (f) => { const p = proj(f.projectId); return !!p && p.kind === 'freewrites'; };
async function ensureFwProject() {
  let p = fwProject();
  if (!p) {
    p = { id: FP.uid(), name: 'Freewrites', kind: 'freewrites', created: Date.now(), updated: Date.now() };
    S.projects.push(p);
    await db.put('projects', p);
  }
  return p;
}
async function scratchProject() {
  let p = S.projects.find((x) => x.name === 'Scratchpad' && !x.kind);
  if (!p) {
    p = { id: FP.uid(), name: 'Scratchpad', created: Date.now(), updated: Date.now() };
    S.projects.push(p);
    await db.put('projects', p);
  }
  return p;
}
const fwTitle = (d = new Date()) => `Freewrite · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;

/** A new freewrite: into the Freewrites folder, straight into Flow mode. */
async function newFreewrite({ pat = null, track = null, bpm = null } = {}) {
  const p = await ensureFwProject(), now = Date.now();
  const f = normFile({ id: FP.uid(), projectId: p.id, folderId: null, title: fwTitle(), created: now, updated: now, status: 'idea', bpm: bpm || S.settings.bpm, beat: { def: pat || patternsSorted()[0]?.id || 'p-boombap', bars: {} } });
  if (track) f.track = { id: track, drums: false };
  S.files.push(f);
  await db.put('files', f);
  S.flowNext = true;
  go(`#/e/${f.id}`);
}

const writtenBars = (f) => f.sheet.filter((r) => r.type === 'bar' && r.cells.some((c) => c.trim())).length;
function fwRow(f) {
  const fw = f.fw || {}, mins = Math.round((fw.secs || 0) / 60);
  const sub = [plural(writtenBars(f), 'bar'), mins ? `${mins} min` : '', firstLine(f) || 'Empty'].filter(Boolean).join(' · ');
  return `<li class="row" data-go="#/e/${f.id}"><span class="row-ic accent">${icon('pen')}</span><div class="row-main"><div class="row-t">${esc(f.title)}</div><div class="row-s">${esc(sub)}</div></div><button class="icon-btn" data-a="more-file" data-id="${f.id}" aria-label="Options for ${esc(f.title)}">${icon('more')}</button></li>`;
}

function Freewrites(p) {
  setTop({
    back: '#/', title: p.name, sub: 'Write without stopping',
    onTitle: async () => { const v = await ask({ title: 'Rename folder', value: p.name }); if (v) { p.name = v; await saveNow('projects', p); rerender(); } },
  });
  const fis = S.files.filter((f) => f.projectId === p.id).sort((a, b) => (b.created || 0) - (a.created || 0));
  view.innerHTML = `<div class="page no-tabs">
    ${fis.length
      ? `<div class="sec-h">Freewrites <span class="count">${fis.length}</span></div><ul class="list">${fis.map(fwRow).join('')}</ul>`
      : empty('pen', 'No freewrites yet', 'Pick a goal, start the beat, and write without stopping. Every freewrite lands here.', [['Start a freewrite', 'fwnew', true]])}
  </div>
  <button class="fab" data-a="fwgo" aria-label="New freewrite">${icon('plus')}</button>`;
  VA.fwnew = freewriteSetup;
}

/** The home screen's way into freewrites and the bank. */
function writingRows() {
  const p = fwProject(), fws = p ? S.files.filter((f) => f.projectId === p.id) : [];
  const lastFw = fws.reduce((a, f) => Math.max(a, f.created || 0), 0);
  return `<ul class="list">
    ${workshopRow()}
    <li class="row" data-a="fwopen"><span class="row-ic accent">${icon('pen')}</span><div class="row-main"><div class="row-t">${esc(p ? p.name : 'Freewrites')}</div><div class="row-s">${fws.length ? `${plural(fws.length, 'freewrite')} · last ${ago(lastFw)}` : 'Write without stopping over a beat'}</div></div></li>
    <li class="row" data-go="#/b"><span class="row-ic">${icon('bank')}</span><div class="row-main"><div class="row-t">Bar bank</div><div class="row-s">${S.bars.length ? `${plural(S.bars.length, 'bar')} saved` : 'Bars you move out of songs, kept for later'}</div></div></li>
  </ul>`;
}
GA.fwopen = async () => go(`#/p/${(await ensureFwProject()).id}`);

// =====================================================================
// SEARCH — songs, freewrites and the bar bank: by words, or by the sound a line ends on.
// =====================================================================
/** Open a song at a line: the editor scrolls to it and flashes it. */
GA.hit = (el) => {
  S.jump = { id: el.dataset.id, r: +el.dataset.r };
  go(`#/e/${el.dataset.id}`);
};

function hitRow(f, s) {
  const lines = f.text.split('\n'), r = lines.findIndex((l) => l.toLowerCase().includes(s));
  const sub = r >= 0 ? snippet(f, s) : esc(pathOf(f));
  return `<li class="row" data-a="hit" data-id="${f.id}" data-r="${r}"><span class="row-ic accent">${icon(isFreewrite(f) ? 'pen' : 'file')}</span><div class="row-main"><div class="row-t">${hl(f.title, s)}</div><div class="row-s">${sub}</div></div></li>`;
}

function searchWords(q) {
  const s = q.toLowerCase();
  const hits = S.files.filter((f) => `${f.title}\n${f.text}`.toLowerCase().includes(s)).sort(byUpd);
  const songs = hits.filter((f) => !isFreewrite(f)), fws = hits.filter(isFreewrite);
  const bars = bankSorted().filter((b) => b.text.toLowerCase().includes(s));
  const sec = (title, list, row) => (list.length ? `<div class="sec-h">${title} <span class="count">${list.length}</span></div><ul class="list">${list.slice(0, 40).map(row).join('')}</ul>` : '');
  return (sec('Songs', songs, (f) => hitRow(f, s)) + sec('Freewrites', fws, (f) => hitRow(f, s)) + sec('Bar bank', bars, (b) => bankItem(b, s)))
    || empty('search', 'No matches', 'Try another word, or search by rhyme.');
}

/** Every line (in songs, freewrites and the bank) that ends on a rhyme for q's last word: perfect first, then slant. */
function searchRhymes(q) {
  const w = lastWordOf(q.replace(/^-+/, ''));
  const k = w && syl.rhymeKey(w), v = w && syl.vowelKey(w);
  if (!k) return empty('rhyme', 'Type a word', 'Lines that end on a rhyme for it show here, like “pressure” → measure, treasure.');
  const out = [];
  const exact = k.startsWith('P:'), ok = syl.offlineKey(w);
  const test = (line) => {
    const lw = lastWordOf(line);
    if (!lw) return 0;
    const lk = syl.rhymeKey(lw);
    if (lk === k) return 2;
    // one has its dictionary sound and the other doesn't yet: compare both by spelling
    if (exact !== lk.startsWith('P:')) return syl.offlineKey(lw) === ok ? 2 : 0;
    return v && syl.vowelKey(lw) === v ? 1 : 0;
  };
  for (const f of S.files) {
    f.text.split('\n').forEach((l, r) => {
      if (!isBar(l)) return;
      const m = test(l);
      if (m) out.push({ m, line: l.trim(), f, r, t: f.updated || 0 });
    });
  }
  for (const b of S.bars) { const m = test(b.text); if (m) out.push({ m, line: b.text, b, t: b.created || 0 }); }
  // exact sounds from the online dictionary for the words compared: when they arrive, the search redoes itself
  if (!S.cur && syl.online) {
    const ends = new Set([w]);
    for (const f of S.files) for (const l of f.text.split('\n')) { if (ends.size >= 400) break; if (isBar(l)) ends.add(lastWordOf(l)); }
    for (const b of S.bars) if (ends.size < 400) ends.add(lastWordOf(b.text));
    S.searchWords = [...ends].join(' ');
    syl.lookup(ends);
  }
  if (!out.length) return empty('rhyme', `Nothing rhymes with “${w}” yet`, 'Lines you write that end on its sound will show here.');
  out.sort((a, b) => b.m - a.m || b.t - a.t);
  const mark = (line) => { const lw = lastWordOf(line), i = line.lastIndexOf(lw); return `${esc(line.slice(0, i))}<mark>${esc(lw)}</mark>${esc(line.slice(i + lw.length))}`; };
  const rows = out.slice(0, 60).map((h) => (h.b
    ? `<li class="row" data-a="bk" data-id="${h.b.id}"><span class="row-ic">${icon('bank')}</span><div class="row-main"><div class="row-t wrap">${mark(h.line)}</div><div class="row-s">Bar bank · ${h.m === 2 ? 'rhyme' : 'slant'}</div></div></li>`
    : `<li class="row" data-a="hit" data-id="${h.f.id}" data-r="${h.r}"><span class="row-ic accent">${icon(isFreewrite(h.f) ? 'pen' : 'file')}</span><div class="row-main"><div class="row-t wrap">${mark(h.line)}</div><div class="row-s">${esc(h.f.title)} · ${h.m === 2 ? 'rhyme' : 'slant'}</div></div></li>`)).join('');
  return `<div class="sec-h">Lines ending on “${esc(w)}” <span class="count">${out.length}</span></div><ul class="list">${rows}</ul>`;
}

/** Wire a search box (and its Words / Rhymes switch) to a results area; `onActive(bool)` while there's a query. */
function wireSearch(q, modeEl, res, onActive) {
  let mode = 'words', t = 0;
  const run = () => {
    const s = q.value.trim();
    onActive(!!s);
    modeEl.hidden = !s;
    res.innerHTML = !s ? '' : mode === 'rhyme' ? searchRhymes(s) : searchWords(s);
    // rhymes for words the dictionary hasn't sent yet: redone when they arrive
    S.lex = s && mode === 'rhyme' ? run : null;
  };
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 120); });
  modeEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    mode = b.dataset.m;
    $$('[data-m]', modeEl).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    run();
  });
}

// =====================================================================
// THE FREEWRITE SETUP — the beat (your imported ones first), the tempo and the goal, then go.
// It remembers the last choice, so most days it's one tap on Start.
// =====================================================================
const FW_GOALS = [['No goal', 0], ['16 bars', 1], ['32 bars', 2], ['10 min', 3], ['Today’s 100', 4]];
async function freewriteSetup() {
  const beats = (await db.all('beats')).sort((a, b) => (b.created || 0) - (a.created || 0));
  const pats = patternsSorted().filter((p) => p.id !== 'p-blank');
  const last = S.settings.fwSetup || {};
  let pick = (last.track && beats.some((b) => b.id === last.track)) ? { track: last.track } : { pat: pattern(last.pat) ? last.pat : (pats[0] || {}).id };
  let bpm = last.bpm || S.settings.bpm || 90;
  let goal = clamp(S.settings.flowGoal ?? 1, 0, 4);
  const beatOf = (id) => beats.find((b) => b.id === id);
  const sh = sheet({
    title: 'Freewrite',
    cls: 'fwset',
    html: `<div class="sec-h">Beat</div>
      <div class="chips" id="fwb">${beats.map((b) => `<button class="chip sm" data-track="${b.id}">${icon('rhyme', 'sm')}${esc(b.name)}</button>`).join('')}${pats.map((p) => `<button class="chip sm" data-pat="${p.id}">${icon('drum', 'sm')}${esc(p.name)}</button>`).join('')}</div>
      <div class="set-row" id="fwt"><div><div class="lbl">Tempo</div><div class="sub" id="fwts"></div></div><div class="bpm"><button class="icon-btn" data-a="fwdn" aria-label="Slower">${icon('minus')}</button><span class="bpm-v"><b id="fwbpm"></b><span>BPM</span></span><button class="icon-btn" data-a="fwup" aria-label="Faster">${icon('plus')}</button></div></div>
      <div class="sec-h">Goal</div>
      <div class="chips" id="fwg">${FW_GOALS.map(([l, i]) => `<button class="chip sm" data-g="${i}">${esc(i === 4 ? `Today’s ${repTarget()}` : l)}</button>`).join('')}</div>
      <button class="btn primary block fw-go" data-a="fwstart">${icon('pen', 'sm')}Start freewriting</button>`,
    actions: {
      fwdn: () => { bpm = clamp(bpm - 1, 50, 200); draw(); },
      fwup: () => { bpm = clamp(bpm + 1, 50, 200); draw(); },
      fwstart: async () => {
        S.settings.fwSetup = { ...pick, bpm };
        S.settings.flowGoal = goal;
        saveSettings();
        sh.close();
        const b = pick.track && beatOf(pick.track);
        await newFreewrite({ pat: pick.pat || null, track: pick.track || null, bpm: b ? b.bpm : bpm });
      },
    },
  });
  const el = sh.el;
  function draw() {
    $$('#fwb [data-track], #fwb [data-pat]', el).forEach((c) => { const on = c.dataset.track ? c.dataset.track === pick.track : c.dataset.pat === pick.pat; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    $$('#fwg [data-g]', el).forEach((c) => { const on = +c.dataset.g === goal; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    const b = pick.track && beatOf(pick.track);
    $('#fwbpm', el).textContent = b ? b.bpm : bpm;
    $('#fwts', el).textContent = b ? 'Your beat’s own tempo' : 'For the drum pattern';
    $$('#fwt .icon-btn', el).forEach((x) => { x.disabled = !!b; });
  }
  el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-track], [data-pat], [data-g]');
    if (!c) return;
    if (c.dataset.g != null) goal = +c.dataset.g;
    else if (c.dataset.track) pick = { track: c.dataset.track };
    else { pick = { pat: c.dataset.pat }; const p = pattern(c.dataset.pat); if (p && p.bpm) bpm = p.bpm; }
    buzz(6);
    draw();
  });
  draw();
}
GA.fwgo = () => freewriteSetup();

// =====================================================================
// CONTINUE — back into the last song you had open, at the bar you were on.
// =====================================================================
function contCard() {
  const l = S.settings.lastSong, f = l && file(l.id);
  if (!f) return '';
  const n = l.r != null && f.sheet[l.r] ? f.sheet.slice(0, l.r + 1).filter((x) => x.type === 'bar').length : 0;
  return `<button class="cont" data-a="cont" aria-label="Continue ${esc(f.title)}"><span class="cont-ic">${icon('play')}</span><span class="cont-m"><b>Continue</b><span>${esc(f.title)}${n ? ` · bar ${n}` : ''}</span></span></button>`;
}
GA.cont = () => {
  const l = S.settings.lastSong, f = l && file(l.id);
  if (!f) return;
  if (l.r != null && f.sheet[l.r] && f.sheet[l.r].type === 'bar') { S.cell[f.id] = { r: l.r, k: 0 }; S.jump = { id: f.id, r: l.r }; }
  go(`#/e/${f.id}`);
};

// =====================================================================
// SONG STATUS — Idea → Draft → Done, on the rows and as a filter on the home screen.
// =====================================================================
const STATUSES = [['idea', 'Idea', 'Just started, or a freewrite'], ['draft', 'Draft', 'Being written and shaped'], ['done', 'Done', 'Finished: written, rehearsed, recorded']];
const statusOf = (f) => f.status || 'draft';
const statusPill = (f) => { const s = statusOf(f); return `<span class="stp st-${s}">${STATUSES.find((x) => x[0] === s)[1]}</span>`; };
function statusSheet(f, after) {
  sheet({
    title: 'Status',
    items: STATUSES.map(([k, l, hint]) => ({ label: l, hint, icon: k === 'done' ? 'check' : k === 'idea' ? 'sparkle' : 'edit', on: statusOf(f) === k, onClick: async () => {
      f.status = k;
      await saveNow('files', f);
      toast(`“${f.title}” is ${k === 'idea' ? 'an idea' : k === 'draft' ? 'a draft' : 'done'}`);
      if (after) after(); else if (!S.cur) rerender();
    } })),
  });
}

// =====================================================================
// THE WEEK — on Sundays (and Mondays, if you missed it): what the last 7 days added up to.
// =====================================================================
const STOP = new Set('the a an and or but to of in on at for with my me i im i’m you your it its is are was be been this that they them we our so up down out from as by just like get got all no not yeah do dont don’t can cause what when how who why'.split(' '));
const weekKey = () => { const d = new Date(); d.setDate(d.getDate() - d.getDay()); return dayKey(d); };
function weekData() {
  const today = dayKey(), days = range(7).map((i) => addDays(today, i - 6)).map((k) => ({ k, n: barsOn(k) }));
  const total = days.reduce((a, d) => a + d.n, 0), best = days.reduce((a, d) => (d.n > a.n ? d : a), days[0]);
  const since = dayOf(days[0].k).getTime(), files = S.files.filter((f) => (f.updated || 0) >= since);
  // most-used words in what you worked on this week (not the little ones)
  const counts = new Map();
  for (const f of files) for (const w of (f.text.toLowerCase().match(/[a-z'’]+/g) || [])) if (w.length > 2 && !STOP.has(w)) counts.set(w, (counts.get(w) || 0) + 1);
  const words = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6);
  // lines with the most rhymes: words that rhyme with another word in the line or the lines either side
  const lines = [];
  for (const f of files) {
    const ls = f.text.split('\n');
    const keys = ls.map((l) => (isBar(l) ? (l.match(/[A-Za-z'’]+/g) || []).filter((w) => w.length > 2 && !STOP.has(w.toLowerCase())).map((w) => [syl.clean(w), syl.rhymeKey(w)]) : []));
    ls.forEach((l, i) => {
      if (!isBar(l)) return;
      const near = [...(keys[i - 1] || []), ...keys[i], ...(keys[i + 1] || [])];
      const score = keys[i].filter(([w, k]) => k && near.some(([w2, k2]) => k2 === k && w2 !== w)).length;
      if (score >= 2) lines.push({ text: l.trim(), score, f, r: i });
    });
  }
  lines.sort((a, b) => b.score - a.score);
  return { days, total, best, hit: days.filter((d) => d.n >= repTarget()).length, words, lines: lines.slice(0, 3) };
}
function recapCard() {
  const d = new Date().getDay();
  if ((d !== 0 && d !== 1) || S.settings.recapSeen === weekKey()) return '';
  const w = weekData();
  if (!w.total) return '';
  return `<div class="notice recap">${icon('sparkle')}<div class="grow"><b>Your week</b><span>${w.total.toLocaleString()} bars · best day ${dayOf(w.best.k).toLocaleDateString(undefined, { weekday: 'long' })}</span></div><button class="btn primary" data-a="recap">See it</button><button class="icon-btn muted" data-a="norecap" aria-label="Not now">${icon('x')}</button></div>`;
}
function recapSheet() {
  const w = weekData(), max = Math.max(1, ...w.days.map((d) => d.n)), t = repTarget();
  S.settings.recapSeen = weekKey();
  saveSettings();
  sheet({
    title: 'Your week',
    html: `<p class="recap-big"><b>${w.total.toLocaleString()}</b> bars in the last 7 days · ${plural(w.hit, 'day')} at ${t}</p>
      <div class="wk" aria-hidden="true">${w.days.map((d) => `<div class="wk-d${d.n >= t ? ' met' : ''}"><i style="height:${Math.round((d.n / max) * 100)}%"></i><span>${dayOf(d.k).toLocaleDateString(undefined, { weekday: 'narrow' })}</span></div>`).join('')}</div>
      <p class="src">Best day: ${dayOf(w.best.k).toLocaleDateString(undefined, { weekday: 'long' })}, ${plural(w.best.n, 'bar')}.</p>
      ${w.words.length ? `<div class="sec-h">Words you leaned on</div><div class="chips">${w.words.map(([x, n]) => `<span class="chip sm">${esc(x)}<sup>${n}</sup></span>`).join('')}</div>` : ''}
      ${w.lines.length ? `<div class="sec-h">Lines with the most rhymes</div><ul class="list">${w.lines.map((l) => `<li class="row" data-a="hit" data-id="${l.f.id}" data-r="${l.r}"><span class="row-ic accent">${icon('rhyme')}</span><div class="row-main"><div class="row-t wrap">${esc(l.text)}</div><div class="row-s">${esc(l.f.title)} · ${plural(l.score, 'rhyming word')}</div></div></li>`).join('')}</ul>` : ''}`,
  });
}
GA.recap = () => { recapSheet(); const c = $('.recap'); if (c) c.remove(); };
GA.norecap = () => { S.settings.recapSeen = weekKey(); saveSettings(); const c = $('.recap'); if (c) c.remove(); };
