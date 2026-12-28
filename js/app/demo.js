/* LosSoulx FlowPad — a song from start to done: a beat and a shape (hook first, by default), its
 * steps — beat, brief, each section, rehearse, export — and the next one a tap away. A song is
 * done when every section is written and its lyrics are exported: nothing to mark by hand. */
'use strict';

/** Song shapes: [section, bars]. The hooks are linked: write one, the others follow. */
const DEMO_SHAPES = [
  { id: 'hookfirst', name: 'Hook first', parts: [['Intro', 4], ['Hook', 8], ['Verse 1', 16], ['Hook', 8], ['Verse 2', 16], ['Hook', 8]] },
  { id: 'vhvh', name: 'Verse · Hook ×2', parts: [['Verse 1', 16], ['Hook', 8], ['Verse 2', 16], ['Hook', 8]] },
  { id: 'hvh', name: 'Short', parts: [['Hook', 8], ['Verse', 16], ['Hook', 8]] },
  { id: 'full', name: 'Full song', parts: [['Intro', 4], ['Verse 1', 16], ['Hook', 8], ['Verse 2', 16], ['Hook', 8], ['Outro', 4]] },
  { id: 'blank', name: 'Blank', parts: [] },
];
const demoShape = (id) => DEMO_SHAPES.find((s) => s.id === id) || DEMO_SHAPES[0];
const shapeBars = (s) => s.parts.reduce((a, [, n]) => a + n, 0);
/** How long bars of 4/4 last at a tempo, as 3:01. */
const barsTime = (bars, bpm) => fmtDur((bars * 240) / (bpm || 90));
/** A song's length: its bars, and how long they play at its tempo. */
function songLength(f) {
  const n = f.sheet.filter((r) => r.type === 'bar').length;
  return `${plural(n, 'bar')} · ${barsTime(n, f.bpm)} at ${Math.round(f.bpm)} BPM`;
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
const isHook = (name) => /hook|chorus/i.test(name);
/**
 * The sections to write, as steps: hooks first (write the hook, the song follows), then the verses
 * in order, the intro and outro last; a linked copy of a hook is the same words, so it's one step. A song without labels is one
 * step. The single empty bar at the end of a song, where new ones start, isn't one to write.
 */
function writeSections(f) {
  const bars = f.sheet.map((r, i) => (r.type === 'bar' ? i : -1)).filter((i) => i >= 0);
  const tail = bars.length > 1 && !f.sheet[bars[bars.length - 1]].cells.some((c) => c.trim()) ? bars[bars.length - 1] : -1;
  const out = [], links = new Set();
  let s = null;
  f.sheet.forEach((r, i) => {
    if (r.type === 'label') {
      if (r.link && links.has(r.link)) { s = null; return; }
      if (r.link) links.add(r.link);
      s = { at: i, name: r.text, bars: 0, empty: 0 };
      out.push(s);
      return;
    }
    if (r.type !== 'bar') return;
    if (!s && !out.length) { s = { at: null, name: 'Write it', bars: 0, empty: 0 }; out.push(s); }
    if (!s) return;
    s.bars++;
    if (i !== tail && !r.cells.some((c) => c.trim())) s.empty++;
  });
  const list = out.filter((x) => x.bars), edge = (x) => /^(intro|outro)/i.test(x.name);
  return [...list.filter((x) => isHook(x.name)), ...list.filter((x) => !isHook(x.name) && !edge(x)), ...list.filter(edge)];
}

// =====================================================================
// STEPS — beat, brief, each section, rehearse, export. Done is worked out, never set by hand.
// =====================================================================
/** Song f got one step further: rehearsed, exported. */
function finishMark(f, key) {
  if (!f || (f.finish && f.finish[key])) return;
  f.finish = { ...(f.finish || {}), [key]: Date.now() };
  saveSoon('files', f);
}
/** The lyrics are out (shared, copied, printed, downloaded): exported — and, with every section written, done. */
function markExported(f) {
  const was = statusOf(f);
  finishMark(f, 'exported');
  if (was !== 'done' && statusOf(f) === 'done') {
    buzz([20, 50, 20, 50, 40]);
    if (S.settings.sounds) audio.ui('bar');
    setTimeout(() => toast(`“${f.title}” is done ✓ · ${weekDone().length} of ${WEEK_GOAL} this week`), 400);
  } else if (was !== 'done') {
    const n = stageNext(f);
    if (n) setTimeout(() => toast(`Exported · next: ${n.label}`), 400);
  }
  if (!S.cur) rerender();
}
function songStages(f) {
  const x = f.finish || {}, p = f.track ? null : pattern(f.beat && f.beat.def);
  const lite = f.track && (S.beatsLite || []).find((b) => b.id === f.track.id);
  return [
    { id: 'beat', label: 'Beat', verb: 'Pick a beat', done: !!(f.track || (p && p.id !== 'p-blank')), hint: lite ? `${lite.name} · ${Math.round(f.bpm)} BPM` : p ? `${p.name} · ${Math.round(f.bpm)} BPM` : 'A beat from your library, or a drum pattern' },
    { id: 'brief', label: 'Brief', verb: 'Write the brief', done: hasBrief(f), hint: briefLine(f) || 'What it’s about, the mood, the hook, key words' },
    ...writeSections(f).map((s) => ({
      id: `w${s.at ?? ''}`, label: s.name, verb: `Write ${s.at == null ? 'it' : s.name}`, write: true, at: s.at, empty: s.empty,
      done: !s.empty && s.bars > 0 && (s.at != null || writtenBars(f) > 0), hint: s.empty ? `${plural(s.empty, 'bar')} to write` : `${plural(s.bars, 'bar')} written`,
    })),
    { id: 'rehearse', label: 'Rehearse', verb: 'Rehearse it', done: !!(x.rehearsed || x.exported), hint: 'The whole song looped over the beat, its words lit as you go' },
    { id: 'export', label: 'Export', verb: 'Export it', done: !!x.exported, hint: 'Share, copy, print or download the lyrics — then it’s done' },
  ];
}
const stageNext = (f) => songStages(f).find((s) => !s.done) || null;
/** Done: every section written and the lyrics exported (the beat and the brief help, but don't hold it up). */
function songDone(f) {
  if (!f || !f.sheet || isFreewrite(f) || !(f.finish && f.finish.exported) || !writtenBars(f)) return false;
  return songStages(f).every((s) => !s.write || s.done);
}
/** When it was finished (its export), for the week's count. */
const doneAt = (f) => (statusOf(f) === 'done' ? (f.finish && f.finish.exported) || f.updated || 0 : 0);

/** A song's row: how far along, and the next step (and when it's due, if it has a date). */
function demoProgress(f) {
  const st = songStages(f), n = st.filter((s) => s.done).length, nx = st.find((s) => !s.done);
  const due = dueInfo(f);
  return `${due ? `${due.text} · ` : ''}${nx ? `${n} of ${st.length} steps · next: ${nx.label.toLowerCase()}` : `${st.length} of ${st.length} steps`}`;
}

// ---------- a song's due date ----------
/**
 * When song f is due, in words, and whether it's behind: late, or more steps left than the days
 * allow at about two steps a day. null without a date, or once it's done.
 */
function dueInfo(f) {
  if (!f || !f.due || statusOf(f) === 'done') return null;
  const d = daysBetween(dayKey(), f.due), st = songStages(f), left = st.filter((s) => !s.done).length;
  const text = d < 0 ? `${plural(-d, 'day')} late` : d === 0 ? 'due today' : d === 1 ? 'due tomorrow'
    : d < 7 ? `due ${dayOf(f.due).toLocaleDateString(undefined, { weekday: 'short' })}` : `due ${dayOf(f.due).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  return { days: d, text, late: d < 0, behind: d < 0 || left > (d + 1) * 2, left };
}
/** Set or clear song f's due date. */
function dueSheet(f, after) {
  const today = dayKey(), sun = addDays(weekStart(today), 6);
  const picks = [['Today', today], ['Tomorrow', addDays(today, 1)], ...(sun > addDays(today, 1) ? [['This Sunday', sun]] : []), ['In a week', addDays(today, 7)], ['In two weeks', addDays(today, 14)]];
  const set = (k) => {
    if (k) f.due = k; else delete f.due;
    saveSoon('files', f);
    sh.close();
    const di = dueInfo(f);
    toast(k ? `“${f.title}” ${di ? di.text : 'has a date'}` : 'No due date');
    if (after) after();
  };
  const sh = sheet({
    title: 'Due date',
    html: `<p class="msg">${f.due ? `Now: ${esc(dayOf(f.due).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))}.` : 'When should this song be done?'} Its row and the week card count down to it and point at the step that’s next.</p>
      <div class="chips due-picks">${picks.map(([l, k]) => `<button class="chip${f.due === k ? ' on' : ''}" data-due="${k}">${esc(l)}</button>`).join('')}</div>
      <label class="set-row"><div><div class="lbl">Or a day</div></div><input type="date" id="dued" value="${esc(f.due || '')}" min="${today}"></label>
      <div class="sheet-actions">${f.due ? '<button class="btn" data-a="dueclr">No due date</button>' : ''}<button class="btn primary" data-a="dueok">Set</button></div>`,
    actions: {
      dueclr: () => set(null),
      dueok: () => { const v = $('#dued', sh.el).value; if (v) set(v); else sh.close(); },
    },
  });
  sh.el.addEventListener('click', (e) => { const b = e.target.closest('[data-due]'); if (b) set(b.dataset.due); });
}

/** Open song f in the editor and do something there: { act: rehearse | beat | fill | flow | jump, at }. */
function openTo(f, job) {
  S.edNext = { id: f.id, ...job };
  if (S.cur && S.cur.id === f.id && S.edRun) { S.edRun(); return; }
  go(`#/e/${f.id}`);
}
/** Take a step: the right tool, pointed at the right place. */
function runStage(f, s) {
  if (!f || !s) return;
  if (s.id === 'brief') { briefSheet(f, () => { if (S.cur === f && E && E.briefChanged) E.briefChanged(); else if (!S.cur) rerender(); }); return; }
  if (s.id === 'beat') openTo(f, { act: 'beat' });
  else if (s.write) openTo(f, s.at == null ? { act: 'jump' } : { act: 'flow', at: s.at, goal: s.empty || null });
  else if (s.id === 'rehearse') openTo(f, { act: 'rehearse' });
  else shareMenu(f);
}
/** The next step of song el.dataset.id (the week's slots, Continue). */
GA.snext = (el) => { const f = file(el.dataset.id); if (f) runStage(f, stageNext(f)); };

/** Every step of a song: each done or a tap away. */
function finishSheet(f) {
  const steps = songStages(f), n = steps.filter((s) => s.done).length;
  const sh = sheet({
    title: 'Steps',
    html: `<p class="msg">${esc(f.title)} · ${n} of ${steps.length} done · ${esc(songLength(f))}</p>
      <ul class="list fin">${steps.map((s) => `<li class="row${s.done ? ' on' : ''}" data-fin="${s.id}"><span class="row-ic${s.done ? ' accent' : ''}">${icon(s.done ? 'check' : 'play')}</span><div class="row-main"><div class="row-t">${esc(s.label)}</div><div class="row-s">${esc(s.hint)}</div></div></li>`).join('')}</ul>
      <p class="src">${songDone(f) ? 'Done ✓' : 'It’s done when every section is written and the lyrics are exported.'}</p>`,
  });
  $('.fin', sh.el).addEventListener('click', (e) => {
    const r = e.target.closest('[data-fin]');
    if (!r) return;
    sh.close();
    runStage(f, steps.find((s) => s.id === r.dataset.fin));
  });
}
GA.finish = (el) => { const f = file(el.dataset.id); if (f) finishSheet(f); };

// =====================================================================
// INTO A SECTION — lines from a harvest or Flow, into the empty bars of any song's section
// =====================================================================
/** Songs with sections to fill, this week's first: [{ f, s }]. */
function sectionTargets(only = null) {
  const wk = new Set(weekState().ids);
  const songs = S.files.filter((f) => (only ? f === only : !isFreewrite(f) && statusOf(f) !== 'done')).sort((a, b) => (wk.has(b.id) - wk.has(a.id)) || (!!b.demo - !!a.demo) || byUpd(a, b));
  const out = [];
  for (const f of songs) for (const s of sectionsOf(f)) if (s.at >= 0) out.push({ f, s });
  return out.slice(0, 24);
}
/** Pick a song's section and put `texts` in it, fitted to that song's beat. */
function intoSection(texts, { title = 'Into a song', fit = null, only = null, ids = null } = {}) {
  const list = sectionTargets(only);
  if (!list.length) { toast('No songs with sections yet — start a new song'); return; }
  sheet({
    title,
    items: list.map(({ f, s }) => ({
      label: `${f.title} · ${s.name}`, icon: 'file',
      hint: s.empty ? `${plural(s.empty, 'empty bar')} · ${plural(texts.length, ids ? 'bar' : 'line')} go${texts.length === 1 ? 'es' : ''} in` : `${plural(s.bars, 'bar')} · added at its end`,
      onClick: () => {
        S.bankIn = { id: f.id, fit, parts: [{ name: s.name, k: s.k, ...(ids ? { ids } : { texts }) }] };
        if (S.cur && S.cur.id === f.id && S.edRun) S.edRun(); else go(`#/e/${f.id}`);
      },
    })),
  });
}

// =====================================================================
// A SONG'S WEEK — bars written in it, day by day (for Your week)
// =====================================================================
/** Remember how many bars song f has written today (a week's progress). */
function demoDay(f) {
  if (!f.demo) return;
  const d = f.demo.days || (f.demo.days = {}), k = dayKey(), n = writtenBars(f);
  if (d[k] === n) return;
  d[k] = n;
  // a month is plenty
  const ks = Object.keys(d).sort();
  while (ks.length > 31) delete d[ks.shift()];
}
/** Songs worked on in the last 7 days: { f, now, gain, all }. */
function weekDemos() {
  const from = addDays(dayKey(), -6);
  return S.files.filter((f) => f.demo && f.demo.days && Object.keys(f.demo.days).some((k) => k >= from)).map((f) => {
    const ks = Object.keys(f.demo.days).sort(), before = ks.filter((k) => k < from).pop();
    const start = before ? f.demo.days[before] : 0, now = writtenBars(f);
    return { f, now, gain: now - start, all: f.sheet.filter((r) => r.type === 'bar').length };
  }).filter((x) => x.gain > 0).sort((a, b) => b.gain - a.gain);
}

// =====================================================================
// A NEW SONG — the beat, the shape, the hooks started from the bank
// =====================================================================
/** Hook bars from the bank for a new song: Hook-tagged ones (unused first), up to four, rhyming pairs first. */
function demoHook() {
  if (!S.bars.some((b) => (b.tags || []).includes('Hook'))) return [];
  return bankPairs(4, { hook: true }).filter((b) => (b.tags || []).includes('Hook'));
}

/** New songs start in this shape (Settings → New songs). */
const defaultShape = () => demoShape(S.settings.songShape || 'hookfirst').id;

/**
 * New song: its beat and shape, then its name. Into the week (two songs on the go at most: a third
 * asks to park one). track: a library beat to start on · pid / fid: where it goes (Songs by default).
 */
async function demoSetup({ track = null, pid = null, fid = null } = {}) {
  if (!(await weekRoom())) return;
  // your beats, the ones that suit the bars in your bank first (their usual length at that tempo)
  const fit = (b) => beatFit(b) ?? 0;
  const beats = (await db.all('beats')).sort((a, b) => fit(b) - fit(a) || (b.created || 0) - (a.created || 0));
  const best = beats.length > 1 && beatFit(beats[0]) > 0.6 ? beats[0].id : null;
  const pats = patternsSorted().filter((p) => p.id !== 'p-blank');
  const last = S.settings.demoSetup || S.settings.fwSetup || {};
  let pick = track && beats.some((b) => b.id === track) ? { track } : (last.track && beats.some((b) => b.id === last.track)) ? { track: last.track } : { pat: pattern(last.pat) ? last.pat : (pats[0] || {}).id };
  let bpm = last.bpm || S.settings.bpm || 90;
  let shape = defaultShape();
  const hook = demoHook();
  const beatOf = (id) => beats.find((b) => b.id === id);
  const sh = sheet({
    title: 'New song',
    cls: 'fwset demo',
    html: `<div class="sec-h">Beat</div>
      <div class="chips" id="dmb">${beats.map((b) => `<button class="chip sm" data-track="${b.id}" title="${esc(beatSub(b))}">${icon('rhyme', 'sm')}${esc(b.name)} <small>${b.bpm}${b.id === best ? ' · fits your bars' : ''}</small></button>`).join('')}${pats.map((p) => `<button class="chip sm" data-pat="${p.id}">${icon('drum', 'sm')}${esc(p.name)}</button>`).join('')}</div>
      <div class="set-row" id="dmt"><div><div class="lbl">Tempo</div><div class="sub" id="dmts"></div></div><div class="bpm"><button class="icon-btn" data-a="dmdn" aria-label="Slower">${icon('minus')}</button><span class="bpm-v"><b id="dmbpm"></b><span>BPM</span></span><button class="icon-btn" data-a="dmup" aria-label="Faster">${icon('plus')}</button></div></div>
      <div class="sec-h">Shape</div>
      <div class="chips" id="dms">${DEMO_SHAPES.map((s) => `<button class="chip sm" data-shape="${s.id}">${esc(s.name)}</button>`).join('')}</div>
      <p class="dm-parts" id="dmp"></p>
      ${hook.length ? `<label class="hv-fit" id="dmhk"><input type="checkbox" class="switch" id="dmhook" checked><span>Start the hooks from your bank <small>${plural(hook.length, 'Hook bar')}, repeated to fill each hook</small></span></label>` : ''}
      <button class="btn primary block fw-go" data-a="dmgo">${icon('file', 'sm')}Create the song</button>`,
    actions: {
      dmdn: () => { bpm = clamp(bpm - 1, 50, 200); draw(); },
      dmup: () => { bpm = clamp(bpm + 1, 50, 200); draw(); },
      dmgo: async () => {
        const title = await ask({ title: 'Name the song', value: 'Untitled', ok: 'Create' });
        if (!title) return;
        S.settings.demoSetup = { ...pick, bpm };
        saveSettings();
        sh.close();
        const b = pick.track && beatOf(pick.track);
        const useHook = hook.length && $('#dmhook', sh.el)?.checked;
        await newDemo({ title, pat: pick.pat || null, track: pick.track || null, bpm: b ? b.bpm : bpm, shape: demoShape(shape), hook: useHook ? hook : [], pid, fid });
      },
    },
  });
  const el = sh.el;
  function draw() {
    $$('#dmb [data-track], #dmb [data-pat]', el).forEach((c) => { const on = c.dataset.track ? c.dataset.track === pick.track : c.dataset.pat === pick.pat; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    $$('#dms [data-shape]', el).forEach((c) => { const on = c.dataset.shape === shape; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    const s = demoShape(shape), b = pick.track && beatOf(pick.track), t = b ? b.bpm : bpm;
    // how long it'll be: enough to see when a shape is a whole song
    $('#dmp', el).textContent = s.parts.length ? `${s.parts.map(([n, k]) => `${n} ${k}`).join(' · ')} — ${shapeBars(s)} bars, about ${barsTime(shapeBars(s), t)} at ${t} BPM` : 'No sections: just bars, to shape as you go';
    if ($('#dmhk', el)) $('#dmhk', el).hidden = !s.parts.some(([n]) => isHook(n));
    $('#dmbpm', el).textContent = t;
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

/** The song itself: its sections with empty bars, a draft, in this week; the editor puts the hook bars in, fitted to the beat. */
async function newDemo({ title, pat, track, bpm, shape, hook, pid = null, fid = null }) {
  const p = (pid && proj(pid)) || (await scratchProject()), now = Date.now();
  const sheetRows = [], linked = shape.parts.filter(([n]) => n === 'Hook').length > 1;
  shape.parts.forEach(([name, n], i) => {
    if (i) sheetRows.push({ type: 'blank' });
    // the hooks are linked: change one and the others follow
    sheetRows.push({ type: 'label', text: name, ...(linked && name === 'Hook' ? { link: 'hook' } : {}) });
    for (let k = 0; k < n; k++) sheetRows.push(newBarRow());
  });
  const f = normFile({ id: FP.uid(), projectId: p.id, folderId: fid, title, created: now, updated: now, status: 'draft', bpm: bpm || S.settings.bpm, beat: { def: pat || patternsSorted()[0]?.id || 'p-boombap', bars: {} }, ...(sheetRows.length ? { sheet: sheetRows } : {}) });
  if (track) f.track = { id: track, drums: false };
  f.demo = { shape: shape.id, created: now, days: { [dayKey()]: 0 } };
  syncSheet(f);
  S.files.push(f);
  await saveNow('files', f);
  weekAdd(f);
  // every hook gets the bank's hook bars, repeated until the hook is full
  const hooks = shape.parts.filter(([n]) => n === 'Hook');
  if (hook.length && hooks.length) {
    S.bankIn = { id: f.id, parts: hooks.map(([name, n]) => ({ name, ids: range(n).map((k) => hook[k % hook.length].id) })) };
  } else if (shape.parts.length) {
    setTimeout(() => toast('Tap a section’s name → Fill… or Write in Flow — or Next step on the home screen'), 600);
  }
  go(`#/e/${f.id}`);
  if (!shape.parts.length) setTimeout(() => { const c = $('#lines .cell'); if (c) c.click(); }, 50);
}
GA.demo = () => demoSetup();
