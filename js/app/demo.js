/* LosSoulx FlowPad — a demo song: a beat, a shape (verses and hooks), the hooks started from the
 * bar bank, and the bars still to write counted on its row until it's done. */
'use strict';

/** Song shapes: [section, bars]. */
const DEMO_SHAPES = [
  { id: 'vhvh', name: 'Verse · Hook ×2', parts: [['Verse 1', 16], ['Hook', 8], ['Verse 2', 16], ['Hook', 8]] },
  { id: 'hvh', name: 'Short', parts: [['Hook', 8], ['Verse', 16], ['Hook', 8]] },
  { id: 'full', name: 'Full song', parts: [['Intro', 4], ['Verse 1', 16], ['Hook', 8], ['Verse 2', 16], ['Hook', 8], ['Outro', 4]] },
];
const demoShape = (id) => DEMO_SHAPES.find((s) => s.id === id) || DEMO_SHAPES[0];
const shapeBars = (s) => s.parts.reduce((a, [, n]) => a + n, 0);

/** A demo's progress for its row: "24 of 48 bars", then the next finishing step. */
function demoProgress(f) {
  if (!f.demo) return '';
  const all = f.sheet.filter((r) => r.type === 'bar').length, w = writtenBars(f);
  if (w < all) return `${w} of ${all} bars`;
  const n = finishNext(f);
  return n ? `all ${all} bars · next: ${n.short}` : `all ${all} bars`;
}

// =====================================================================
// SECTIONS — a song's labels and the bars under them
// =====================================================================
/** Every section: { at (its label row; -1 for bars before any label), name, k (which one of that name), bars, empty }. */
function sectionsOf(f) {
  const out = [], seen = {};
  let s = null;
  f.sheet.forEach((r, i) => {
    if (r.type === 'label') { seen[r.text] = (seen[r.text] || 0) + 1; s = { at: i, name: r.text, k: seen[r.text], bars: 0, empty: 0 }; out.push(s); return; }
    if (r.type !== 'bar') return;
    if (!s) { s = { at: -1, name: f.title, k: 1, bars: 0, empty: 0 }; out.push(s); }
    s.bars++;
    if (!r.cells.some((c) => c.trim())) s.empty++;
  });
  return out;
}
/** The first section of a song with bars still to write (a section of only one empty bar at the end doesn't count). */
const nextSection = (f) => sectionsOf(f).find((s) => s.at >= 0 && s.empty && (s.empty > 1 || s.bars > 1));

// =====================================================================
// FINISHING — written, rehearsed, recorded, best take, exported, done
// =====================================================================
/** Song f got one step further: rehearsed, recorded, exported. */
function finishMark(f, key) {
  if (!f || (f.finish && f.finish[key])) return;
  f.finish = { ...(f.finish || {}), [key]: Date.now() };
  saveSoon('files', f);
}
/** Bars that are still empty (a single empty bar at the very end, where new ones start, doesn't count). */
function emptyBars(f) {
  const bars = f.sheet.filter((r) => r.type === 'bar'), empty = bars.filter((r) => !r.cells.some((c) => c.trim())).length;
  const last = bars[bars.length - 1];
  return !f.demo && last && !last.cells.some((c) => c.trim()) && empty === 1 ? 0 : empty;
}
function finishSteps(f) {
  const x = f.finish || {}, left = emptyBars(f);
  return [
    { id: 'write', label: 'Write every bar', short: 'write', done: writtenBars(f) > 0 && !left, hint: left ? `${plural(left, 'bar')} still empty` : `${plural(writtenBars(f), 'bar')} written` },
    { id: 'rehearse', label: 'Rehearse it', short: 'rehearse', done: !!x.rehearsed, hint: 'Loop it with the words lit until the cadence sits' },
    { id: 'record', label: 'Record a take', short: 'record', done: !!x.recorded, hint: 'The whole song, or a section at a time' },
    { id: 'best', label: 'Pick the best take', short: 'pick the best take', done: !!f.bestTake, hint: 'Takes → a take’s ⋯ → Mark as best take' },
    { id: 'export', label: 'Export it with the beat', short: 'export', done: !!x.exported, hint: 'Mixed and mastered, one file to send' },
    { id: 'done', label: 'Mark it Done', short: 'mark it Done', done: statusOf(f) === 'done', hint: 'It moves to Done on the home screen' },
  ];
}
const finishNext = (f) => finishSteps(f).find((s) => !s.done) || null;

/** Open song f in the editor and do something there: { act: rehearse | takes | fill | flow | jump, at }. */
function openTo(f, job) {
  S.edNext = { id: f.id, ...job };
  if (S.cur && S.cur.id === f.id && S.edRun) { S.edRun(); return; }
  go(`#/e/${f.id}`);
}

/** The finish checklist: each step done or a tap away. */
function finishSheet(f) {
  const steps = finishSteps(f), n = steps.filter((s) => s.done).length;
  const sh = sheet({
    title: 'Finish checklist',
    html: `<p class="msg">${esc(f.title)} · ${n} of ${steps.length} done</p>
      <ul class="list fin">${steps.map((s) => `<li class="row${s.done ? ' on' : ''}" data-fin="${s.id}"><span class="row-ic${s.done ? ' accent' : ''}">${icon(s.done ? 'check' : 'play')}</span><div class="row-main"><div class="row-t">${esc(s.label)}</div><div class="row-s">${esc(s.hint)}</div></div></li>`).join('')}</ul>`,
  });
  $('.fin', sh.el).addEventListener('click', async (e) => {
    const r = e.target.closest('[data-fin]');
    if (!r) return;
    const id = r.dataset.fin, sec = nextSection(f);
    sh.close();
    if (id === 'write') openTo(f, sec ? { act: 'jump', at: sec.at } : { act: 'jump' });
    else if (id === 'rehearse') openTo(f, { act: 'rehearse' });
    else if (id === 'record' || id === 'best' || id === 'export') openTo(f, { act: 'takes' });
    else if (id === 'done') {
      f.status = statusOf(f) === 'done' ? 'draft' : 'done';
      await saveNow('files', f);
      toast(f.status === 'done' ? `“${f.title}” is done` : `“${f.title}” is a draft again`);
      if (!S.cur) rerender();
    }
  });
}
GA.finish = (el) => { const f = file(el.dataset.id); if (f) finishSheet(f); };

// =====================================================================
// INTO A SECTION — lines from a harvest or a drill, into the empty bars of any song's section
// =====================================================================
/** Songs with sections to fill, demos first: [{ f, s }]. */
function sectionTargets(only = null) {
  const songs = S.files.filter((f) => (only ? f === only : !isFreewrite(f) && statusOf(f) !== 'done')).sort((a, b) => (!!b.demo - !!a.demo) || byUpd(a, b));
  const out = [];
  for (const f of songs) for (const s of sectionsOf(f)) if (s.at >= 0) out.push({ f, s });
  return out.slice(0, 24);
}
/** Pick a song's section and put `texts` in it, fitted to that song's beat. */
function intoSection(texts, { title = 'Into a song', fit = null, only = null } = {}) {
  const list = sectionTargets(only);
  if (!list.length) { toast('No songs with sections yet — start a Demo song'); return; }
  sheet({
    title,
    items: list.map(({ f, s }) => ({
      label: `${f.title} · ${s.name}`, icon: f.demo ? 'flow' : 'file',
      hint: s.empty ? `${plural(s.empty, 'empty bar')} · ${plural(texts.length, 'line')} go in` : `${plural(s.bars, 'bar')} · added at its end`,
      onClick: () => {
        S.bankIn = { id: f.id, fit, parts: [{ name: s.name, k: s.k, texts }] };
        if (S.cur && S.cur.id === f.id && S.edRun) S.edRun(); else go(`#/e/${f.id}`);
      },
    })),
  });
}

// =====================================================================
// A DEMO'S WEEK — bars written in it, day by day (for Your week)
// =====================================================================
/** Remember how many bars song f has written today (kept for demos: a week's progress). */
function demoDay(f) {
  if (!f.demo) return;
  const d = f.demo.days || (f.demo.days = {}), k = dayKey(), n = writtenBars(f);
  if (d[k] === n) return;
  d[k] = n;
  // a month is plenty
  const ks = Object.keys(d).sort();
  while (ks.length > 31) delete d[ks.shift()];
}
/** Demos worked on in the last 7 days: { f, now, gain, all }. */
function weekDemos() {
  const from = addDays(dayKey(), -6);
  return S.files.filter((f) => f.demo && f.demo.days && Object.keys(f.demo.days).some((k) => k >= from)).map((f) => {
    const ks = Object.keys(f.demo.days).sort(), before = ks.filter((k) => k < from).pop();
    const start = before ? f.demo.days[before] : 0, now = writtenBars(f);
    return { f, now, gain: now - start, all: f.sheet.filter((r) => r.type === 'bar').length };
  }).filter((x) => x.gain > 0).sort((a, b) => b.gain - a.gain);
}

/** Hook bars from the bank for a new demo: Hook-tagged ones (unused first), up to four, rhyming pairs first. */
function demoHook() {
  if (!S.bars.some((b) => (b.tags || []).includes('Hook'))) return [];
  return bankPairs(4, { hook: true }).filter((b) => (b.tags || []).includes('Hook'));
}

async function demoSetup({ track = null } = {}) {
  // your beats, the ones that suit the bars in your bank first (their usual length at that tempo)
  const fit = (b) => beatFit(b) ?? 0;
  const beats = (await db.all('beats')).sort((a, b) => fit(b) - fit(a) || (b.created || 0) - (a.created || 0));
  const best = beats.length > 1 && beatFit(beats[0]) > 0.6 ? beats[0].id : null;
  const pats = patternsSorted().filter((p) => p.id !== 'p-blank');
  const last = S.settings.demoSetup || S.settings.fwSetup || {};
  let pick = track && beats.some((b) => b.id === track) ? { track } : (last.track && beats.some((b) => b.id === last.track)) ? { track: last.track } : { pat: pattern(last.pat) ? last.pat : (pats[0] || {}).id };
  let bpm = last.bpm || S.settings.bpm || 90;
  let shape = demoShape(last.shape).id;
  const hook = demoHook();
  const beatOf = (id) => beats.find((b) => b.id === id);
  const sh = sheet({
    title: 'New demo song',
    cls: 'fwset demo',
    html: `<p class="msg">Pick the beat and the shape. The sections are laid out for you — fill them from your bar bank, or write them.</p>
      <div class="sec-h">Beat</div>
      <div class="chips" id="dmb">${beats.map((b) => `<button class="chip sm" data-track="${b.id}" title="${esc(beatSub(b))}">${icon('rhyme', 'sm')}${esc(b.name)} <small>${b.bpm}${b.id === best ? ' · fits your bars' : ''}</small></button>`).join('')}${pats.map((p) => `<button class="chip sm" data-pat="${p.id}">${icon('drum', 'sm')}${esc(p.name)}</button>`).join('')}</div>
      <div class="set-row" id="dmt"><div><div class="lbl">Tempo</div><div class="sub" id="dmts"></div></div><div class="bpm"><button class="icon-btn" data-a="dmdn" aria-label="Slower">${icon('minus')}</button><span class="bpm-v"><b id="dmbpm"></b><span>BPM</span></span><button class="icon-btn" data-a="dmup" aria-label="Faster">${icon('plus')}</button></div></div>
      <div class="sec-h">Shape</div>
      <div class="chips" id="dms">${DEMO_SHAPES.map((s) => `<button class="chip sm" data-shape="${s.id}">${esc(s.name)}</button>`).join('')}</div>
      <p class="dm-parts" id="dmp"></p>
      ${hook.length ? `<label class="hv-fit"><input type="checkbox" class="switch" id="dmhook" checked><span>Start the hooks from your bank <small>${plural(hook.length, 'Hook bar')}, repeated to fill each hook</small></span></label>` : ''}
      <button class="btn primary block fw-go" data-a="dmgo">${icon('file', 'sm')}Create the demo</button>`,
    actions: {
      dmdn: () => { bpm = clamp(bpm - 1, 50, 200); draw(); },
      dmup: () => { bpm = clamp(bpm + 1, 50, 200); draw(); },
      dmgo: async () => {
        const title = await ask({ title: 'Name the demo', value: 'Demo', ok: 'Create' });
        if (!title) return;
        S.settings.demoSetup = { ...pick, bpm, shape };
        saveSettings();
        sh.close();
        const b = pick.track && beatOf(pick.track);
        const useHook = hook.length && $('#dmhook', sh.el)?.checked;
        await newDemo({ title, pat: pick.pat || null, track: pick.track || null, bpm: b ? b.bpm : bpm, shape: demoShape(shape), hook: useHook ? hook : [] });
      },
    },
  });
  const el = sh.el;
  function draw() {
    $$('#dmb [data-track], #dmb [data-pat]', el).forEach((c) => { const on = c.dataset.track ? c.dataset.track === pick.track : c.dataset.pat === pick.pat; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    $$('#dms [data-shape]', el).forEach((c) => { const on = c.dataset.shape === shape; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    const s = demoShape(shape);
    $('#dmp', el).textContent = `${s.parts.map(([n, k]) => `${n} ${k}`).join(' · ')} — ${shapeBars(s)} bars`;
    const b = pick.track && beatOf(pick.track);
    $('#dmbpm', el).textContent = b ? b.bpm : bpm;
    $('#dmts', el).textContent = b ? 'Your beat’s own tempo' : 'For the drum pattern';
    $$('#dmt .icon-btn', el).forEach((x) => { x.disabled = !!b; });
  }
  el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-track], [data-pat], [data-shape]');
    if (!c) return;
    if (c.dataset.shape) shape = c.dataset.shape;
    else if (c.dataset.track) pick = { track: c.dataset.track };
    else { pick = { pat: c.dataset.pat }; const p = pattern(c.dataset.pat); if (p && p.bpm) bpm = p.bpm; }
    buzz(6);
    draw();
  });
  draw();
}

/** The demo itself: its sections with empty bars, a draft; the editor puts the hook bars in, fitted to the beat. */
async function newDemo({ title, pat, track, bpm, shape, hook }) {
  const p = await scratchProject(), now = Date.now();
  const sheetRows = [], linked = shape.parts.filter(([n]) => n === 'Hook').length > 1;
  shape.parts.forEach(([name, n], i) => {
    if (i) sheetRows.push({ type: 'blank' });
    // the hooks are linked: change one and the others follow
    sheetRows.push({ type: 'label', text: name, ...(linked && name === 'Hook' ? { link: 'hook' } : {}) });
    for (let k = 0; k < n; k++) sheetRows.push(newBarRow());
  });
  const f = normFile({ id: FP.uid(), projectId: p.id, folderId: null, title, created: now, updated: now, status: 'draft', bpm: bpm || S.settings.bpm, beat: { def: pat || patternsSorted()[0]?.id || 'p-boombap', bars: {} }, sheet: sheetRows });
  if (track) f.track = { id: track, drums: false };
  f.demo = { shape: shape.id, created: now, days: { [dayKey()]: 0 } };
  syncSheet(f);
  S.files.push(f);
  await saveNow('files', f);
  // every hook gets the bank's hook bars, repeated until the hook is full
  const hooks = shape.parts.filter(([n]) => n === 'Hook');
  if (hook.length && hooks.length) {
    S.bankIn = { id: f.id, parts: hooks.map(([name, n]) => ({ name, ids: range(n).map((k) => hook[k % hook.length].id) })) };
  } else {
    setTimeout(() => toast('Tap a section’s name → Fill from bank, or Write in Flow'), 600);
  }
  go(`#/e/${f.id}`);
}
GA.demo = () => demoSetup();
