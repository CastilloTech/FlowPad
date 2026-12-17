/* LosSoulx FlowPad — the cadence gym: the Workshop's fourth skill. Drills on the grid alone (no
 * mic): hear a rhythm and place it, read one and tap it in time, spot what changed, pick the one you
 * heard, put a line's syllables on the beat, fix a bar, switch a cadence up, tell straight from
 * triplets, and leave space. Each round says what was right; a ladder moves up after clean rounds,
 * and a deck brings back the cadences you missed. Plain logic in js/gym.js.
 */
'use strict';

SKILLS.push({ id: 'cadence', name: 'Cadence', icon: 'drum', blurb: 'Hear it, read it, place it on the grid' });
const GY = FP.gym;
/** The Workshop's saved state with the gym's parts (older saves don't have them). */
const gymWs = () => { S.ws.ladder = S.ws.ladder || {}; S.ws.deck = S.ws.deck || {}; return S.ws; };
const GRID_NAME = { 16: '16ths', 12: 'Triplets', 24: 'Fast triplets' };

// ---------- the beat under a drill: one of your beats half the time, else a drum pattern ----------
function gymBeat() {
  const lib = (S.beatsLite || []).filter((b) => b.steps && ['kick', 'snare'].some((t) => (b.steps[t] || []).some(Boolean)));
  if (lib.length && Math.random() < 0.5) { const b = pickAny(lib); return { beat: b.id, name: b.name, steps: b.steps, bpm: b.bpm }; }
  const pats = patternsSorted().filter((p) => p.id !== 'p-blank' && drumsOf(p).size);
  const p = pickAny(pats.length ? pats : S.patterns);
  return { pat: p.id, name: p.name, bpm: p.bpm || 90 };
}
const beatName = (s) => (s.beat ? s.name : (pattern(s.pat) || {}).name) || 'the beat';
const gymDrums = (spec) => { const p = pocketPat(spec); return p ? drumsOf(p) : new Set([0, 4, 8, 12]); };
/** Step k of an n-step bar → its kick / snare marker (from the beat's 16 steps). */
function drumAt(spec, k, n) {
  const p = pocketPat(spec), x = (k * 16) / n;
  if (!p || !Number.isInteger(x)) return '';
  return p.steps.kick && p.steps.kick[x] ? 'k' : (p.steps.snare && p.steps.snare[x]) || (p.steps.clap && p.steps.clap[x]) ? 's' : '';
}

const gymBufs = new Map();
async function gymBeatBuf(id) {
  if (gymBufs.has(id)) return gymBufs.get(id);
  const rec = await db.get('beats', id);
  if (!rec) return null;
  try {
    const lite = (S.beatsLite || []).find((x) => x.id === id);
    const v = { rec, buf: await audio.decode(rec.blob), from: loudestBar(lite || rec) };
    gymBufs.set(id, v);
    return v;
  } catch (e) { return null; }
}
/**
 * Play bars over the drill's beat: seq is a list of bars, each null (just the beat) or a cadence bar
 * { steps, n, strong (a Set of steps to blip louder), pickup (a blip just before it) }.
 * slow: at 70%. countIn: bars of clicks first. Resolves once it's playing.
 */
async function gymPlay(spec, seq, { slow = false, countIn = 0, onStep = null, onStop = null } = {}) {
  const bpm = spec.bpm * (slow ? 0.7 : 1);
  let beat = null, getBar = null;
  if (spec.beat) {
    const b = await gymBeatBuf(spec.beat);
    if (b) {
      const span = Math.max(1, Math.min(8, b.rec.bars - b.from));
      beat = (bar, step, t) => { if (step === 0 && bar >= 0) audio.loopAt(t, { buffer: b.buf, offset: b.rec.offset + ((b.from + (bar % span)) * 240) / b.rec.bpm, bars: 1, bpm, rate: bpm / b.rec.bpm }); };
    }
  } else {
    const p = pattern(spec.pat);
    if (p) getBar = () => p.steps;
  }
  audio.play({
    kind: 'gym', bpm, countIn, bars: seq.length, loop: false, click: !getBar && !beat, getBar, beat,
    words: (bar, t, barDur) => {
      const x = seq[bar], nx = seq[bar + 1];
      if (x) x.steps.forEach((k) => audio.blipAt(t + (k / x.n) * barDur, x.strong ? x.strong.has(k) : k % (x.n / 4) === 0));
      if (nx && nx.pickup) audio.blipAt(t + barDur - barDur / nx.n, false);
    },
    onStep, onStop,
  });
}
/** A cadence as bars to play: [lead-in, its bars…]. */
const seqOf = (c) => [null, ...c.bars.map((s, b) => ({ steps: s, n: c.n, pickup: b === 0 && c.pickup }))];

// ---------- the grid ----------
/**
 * One bar's grid: n cells in two rows (beats marked), each a button. on: steps lit; marks: step →
 * 'ok' | 'bad' | 'miss' | 'near'; text: step → a syllable on it; drums: show the beat's kicks and
 * snares under the cells; pickup: a cell before bar 1 (true / 'on' / a mark); read: not tappable.
 */
function gymGrid(n, { row = 0, on = [], marks = {}, text = {}, strong = new Set(), spec = null, pickup = null, read = false, sel = -1 } = {}) {
  const cell = (k) => {
    const m = marks[k] || '', d = spec ? drumAt(spec, k, n) : '';
    const tag = read ? 'span' : 'button'; // a grid to look at (and never a button inside the "which one" button)
    return `<${tag} ${read ? '' : 'type="button" '}class="gc${on.includes(k) ? ' on' : ''}${k % (n / 4) === 0 ? ' b' : ''}${m ? ` ${m}` : ''}${text[k] ? ' t' : ''}${strong.has(k) ? ' s1' : ''}${sel === k ? ' sel' : ''}" data-row="${row}" data-k="${k}" ${read ? '' : `aria-label="Step ${k + 1}${on.includes(k) ? ', on' : ''}"`}>${text[k] ? `<span>${esc(text[k])}</span>` : ''}${d ? `<i class="gd ${d}"></i>` : ''}</${tag}>`;
  };
  const pk = pickup == null ? '' : read ? `<span class="gc pk${typeof pickup === 'string' && pickup !== 'on' ? ` ${pickup}` : pickup ? ' on' : ''}"><small>and</small></span>` : `<button type="button" class="gc pk${pickup === 'on' || pickup === true ? ' on' : ''}${typeof pickup === 'string' && pickup !== 'on' ? ` ${pickup}` : ''}" data-row="${row}" data-k="p" aria-label="Pickup, before the bar"><small>and</small></button>`;
  return `<div class="gg${read ? ' read' : ''}" data-n="${n}" style="--n:${n / 2}" ${read ? `role="img" aria-label="${on.length} hits: steps ${on.map((k) => k + 1).join(', ')}"` : ''}>${pk ? `<div class="gpk">${pk}</div>` : ''}<div class="gcells">${range(n).map(cell).join('')}</div></div>`;
}

// ---------- the lines "fill" and "fix" work with: your banked bars, or these ----------
const GYM_LINES = ['I been on the road and I ain’t looking back', 'every single word is a brick in the wall', 'counting up the hours till the morning comes', 'they don’t want to see me with the crown on my head', 'pressure make diamonds so I stay in the mine', 'cold in the city but my heart on fire', 'started from the bottom with a pen and a dream', 'nothing in the fridge but the hunger in me', 'pull up to the block with the windows down', 'I keep it a hundred when the lights go out'];
function gymLine(rand) {
  const own = S.bars.map((b) => b.text).filter((t) => { const n = sylPieces(t).length; return n >= 6 && n <= 13; });
  const pool = own.length >= 3 && rand() < 0.5 ? own : GYM_LINES;
  const text = pool[Math.floor(rand() * pool.length)];
  const pcs = sylPieces(text).map((p) => p.t), v = barView(spreadCells(text, 'pack', 16));
  const stress = pcs.map((_, i) => v.cls[i] === 's1');
  return { text, pcs, stress };
}

// ---------- the drills ----------
/** The cadence for a round: from the drill's own list (your bar, the due ones), a due one now and then, or made fresh for the rung. */
function gymCad(spec, rand, i, only = null) {
  if (spec.pool && spec.pool.length) return { ...spec.pool[i % spec.pool.length], from: spec.from };
  const due = GY.deckDue(gymWs().deck, dayKey()).filter((e) => (!only || only.includes(e.cad.n)) && e.cad.bars.length === 1);
  if (due.length && rand() < 0.35) return { ...due[0].cad, name: due[0].name || '', due: true };
  return GY.make(spec.rung, rand, { only });
}
/** A laddered drill's setup: the rung it's on (or where its level puts you), and a beat. */
const rungDrill = (id) => ({ id, kind: 'grid', setup: (lv) => ({ ...gymBeat(), rung: (gymWs().ladder[id] || {}).rung ?? GY.rungFor(lv) }) });
const GYM_DRILLS = [
  {
    ...rungDrill('hear'), name: 'Hear it, place it', blurb: 'A rhythm plays — tap its steps on the grid', rounds: 5, ladder: true, deck: true,
    prompt: (s) => `A bar of ${esc(beatName(s))}, then a rhythm as blips. Tap the steps it hits, then Check. ▶ plays it again; <b>Slower</b> helps.`,
    task: (s, r, i) => ({ type: 'place', cad: gymCad(s, r, i) }),
  },
  {
    ...rungDrill('read'), name: 'Read it, tap it', blurb: 'Read a rhythm off the grid, tap it in time', rounds: 4, ladder: true, deck: true,
    prompt: (s) => `Read the dots, then Start: a bar of clicks counts you in, and you tap the rhythm on the pad over ${esc(beatName(s))}. Scored to the millisecond — your headphone delay is taken off.`,
    task: (s, r, i) => { const c = gymCad(s, r, i, [16, 12]); return { type: 'tap', cad: { ...c, bars: [c.bars[0]], pickup: false } }; },
  },
  {
    ...rungDrill('spot'), name: 'Spot the difference', blurb: 'Two rhythms, one thing changed — find it', rounds: 5, ladder: true,
    prompt: () => 'The grid shows the first rhythm. ▶ plays it, then a second one with one hit moved, added or taken away. Tap the step that changed.',
    task: (s, r, i) => { const c = gymCad(s, r, i, [16, 12]); const a = { ...c, bars: [c.bars[0]], pickup: false }; return { type: 'spot', cad: a, v: GY.variant(a, r) }; },
  },
  {
    ...rungDrill('which'), name: 'Which one was it?', blurb: 'Hear a rhythm, pick its grid', rounds: 5, ladder: true,
    prompt: () => 'Listen, then pick the grid you heard. They’re close — one hit apart.',
    task: (s, r, i) => { const c = gymCad(s, r, i, [16, 12]); const a = { ...c, bars: [c.bars[0]], pickup: false }; return { type: 'which', cad: a, ch: GY.choices(a, r) }; },
  },
  {
    id: 'fill', name: 'Fill the line', kind: 'grid', blurb: 'Put a line’s syllables on the beat', rounds: 3,
    setup: () => gymBeat(),
    prompt: (s) => `Tap the steps for each syllable, in order, so the ones in CAPS land on the kicks and snares of ${esc(beatName(s))} (the dots under the steps).`,
    task: (s, r) => ({ type: 'syll', mode: 'fill', ...gymLine(r), drums: gymDrums(s) }),
  },
  {
    id: 'fix', name: 'Fix the bar', kind: 'grid', blurb: 'Stressed syllables off the pocket — move them back', rounds: 3,
    setup: (lv) => ({ ...gymBeat(), off: lv >= 5 ? 3 : 2 }),
    prompt: (s) => `A few stressed syllables (CAPS) are off the kicks and snares. Tap one, then the step it belongs on — the words keep their order. ${s.off} to fix.`,
    task: (s, r) => {
      const L = gymLine(r), drums = gymDrums(s);
      const good = FP.cadence.fit(L.stress, drums) || L.pcs.map((_, i) => i);
      const u = GY.unfix(good, L.stress, drums, s.off || 2, r);
      return { type: 'syll', mode: 'fix', ...L, drums, steps: u.steps, moved: u.moved, good };
    },
  },
  {
    id: 'switchgrid', name: 'Make it switch', kind: 'grid', blurb: 'Bar 2: the same hits, a different cadence', rounds: 3,
    setup: (lv) => ({ ...gymBeat(), rung: clamp(GY.rungFor(lv), 1, 3) }),
    prompt: () => 'Bar 1 is set. Build bar 2 with the same number of hits — switched up as much as it asks.',
    task: (s, r) => { const a = GY.make(s.rung, r, { only: [16] }).bars[0]; const n = a.length >= 3 ? a : [0, 4, 8, 12]; return { type: 'build', a: n, mode: r() < 0.5 ? 'little' : 'lot' }; },
  },
  {
    id: 'feel', name: 'Straight or triplet?', kind: 'grid', blurb: 'Hear it, pick the grid, then place it', rounds: 4, deck: true,
    setup: (lv) => ({ ...gymBeat(), rungs: lv >= 4 ? [3, 4, 6] : [1, 4] }),
    prompt: () => 'Listen: is it on 16ths, triplets or fast triplets? Pick the grid, then tap the steps.',
    task: (s, r) => ({ type: 'place', choose: true, cad: GY.make(s.rungs[Math.floor(r() * s.rungs.length)], r) }),
  },
  {
    id: 'space', name: 'Count the space', kind: 'grid', blurb: 'Few hits, lots of rest — and pickups before the bar', rounds: 5, deck: true,
    setup: () => ({ ...gymBeat(), rung: 5 }),
    prompt: () => 'Only a few hits, with rests between — some start on the “and” before the bar (the cell on the left). Tap where they land.',
    task: (s, r) => { const c = GY.make(5, r); return { type: 'place', cad: c, pickupCell: true }; },
  },
  {
    id: 'learn', name: 'Learn this cadence', kind: 'grid', hidden: true, blurb: 'One of your bars: hear it, spot it, tap it', rounds: 3, deck: true,
    setup: () => gymBeat(),
    prompt: (s) => `The cadence of <b class="drl-seed">${esc(s.from || 'your bar')}</b>: hear it and place it, spot a change in it, then tap it in time.`,
    task: (s, r, i) => { const c = { ...s.pool[0], pickup: false }; return i === 0 ? { type: 'place', cad: c } : i === 1 ? { type: 'spot', cad: c, v: GY.variant(c, r) } : { type: 'tap', cad: c }; },
  },
].map((d) => ({ ...d, skill: 'cadence' }));
DRILLS.push(...GYM_DRILLS);

// ---------- a drill's rounds, on screen ----------
/**
 * Run a grid drill's rounds in root. ctx: { progress(text), canFinish(bool), finish() }. Returns
 * { rounds(), result(), stop() }.
 */
function gymMount(d, root, spec, ctx) {
  const total = spec.rounds || d.rounds, rand = GY.rng(spec.seed ?? ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0));
  const ws = gymWs(), rung0 = spec.rung;
  const st = { i: 0, scores: [], lean: [], learnedNew: 0, slow: false, stopped: false, ladderUp: false };
  let task = null, answer = null, checked = false, tapRun = null;
  const stopAudio = () => { if (audio.state().kind === 'gym') audio.stop(); };

  function next() {
    if (st.stopped) return;
    if (st.i >= total) { ctx.finish(); return; }
    task = d.task(spec, rand, st.i);
    S.gymTask = task; // for the tests: the round's answer
    checked = false;
    answer = task.type === 'syll' ? { steps: task.mode === 'fix' ? [...task.steps] : [], sel: -1 } : task.type === 'which' ? null : { on: new Set(), grid: task.choose ? 0 : task.cad ? task.cad.n : 16, pick: null };
    draw();
    ctx.progress(`Round ${st.i + 1} of ${total}`);
  }

  const cadLabel = (c) => [c.name ? `“${c.name}”` : '', c.due ? 'due again' : '', c.from ? '' : GRID_NAME[c.n] && GY.RUNGS[c.rung] ? GY.RUNGS[c.rung].name : GRID_NAME[c.n]].filter(Boolean).join(' · ');
  const playBtns = (extra = '') => `<div class="gym-play"><button type="button" class="btn" data-g="play">${icon('play', 'sm')}Play</button><button type="button" class="chip sm${st.slow ? ' on' : ''}" data-g="slow" aria-pressed="${st.slow}">Slower</button>${extra}</div>`;
  const foot = (left = '') => `<div class="gym-foot"><span class="gym-msg" id="gmsg">${left}</span>${checked ? `<button type="button" class="btn primary" data-g="next">${st.i + 1 >= total ? 'See your score' : 'Next round'}</button>` : `<button type="button" class="btn primary" data-g="check" ${canCheck() ? '' : 'disabled'}>Check</button>`}</div>`;
  function canCheck() {
    if (!task) return false;
    if (task.type === 'syll') return answer.steps.length === task.pcs.length && answer.steps.every((k) => k != null);
    if (task.type === 'build') return answer.on.size === task.a.length;
    if (task.type === 'place') return !!answer.grid && (answer.on.size > 0);
    return false;
  }

  function draw() {
    const t = task, head = `<div class="gym-h"><b>Round ${st.i + 1} / ${total}</b><span>${esc(t.cad ? (t.choose && !checked ? '' : cadLabel(t.cad)) : t.type === 'syll' ? (t.mode === 'fix' ? 'Fix it' : 'Place it') : t.mode === 'lot' ? 'Switch it up a lot' : 'Switch it up a little')}</span></div>`;
    let body = '';
    if (t.type === 'place') {
      const c = t.cad, n = answer.grid;
      const marks = checked ? answer.marks : {};
      body = `${playBtns(checked ? `<button type="button" class="btn" data-g="both">${icon('play', 'sm')}Hear both</button>` : '')}
        ${t.choose ? `<div class="seg wide" id="ggrid">${[16, 12, 24].map((g) => `<button type="button" data-gg="${g}" class="${answer.grid === g ? 'on' : ''}${checked && g === c.n ? ' right' : ''}">${GRID_NAME[g]}</button>`).join('')}</div>` : ''}
        ${n ? c.bars.map((_, b) => gymGrid(n, { row: b, on: [...answer.on].filter((x) => x.startsWith(`${b}:`)).map((x) => +x.split(':')[1]), marks: Object.fromEntries(Object.entries(marks).filter(([k]) => k.startsWith(`${b}:`)).map(([k, v]) => [+k.split(':')[1], v])), pickup: b === 0 && (t.pickupCell || c.pickup || (GY.RUNGS[c.rung] || {}).pickup) ? (marks.p || (answer.on.has('p') ? 'on' : false)) : null, read: checked })).join('') : '<p class="gym-ask">Which grid is it on?</p>'}
        ${foot(checked ? answer.say : n ? 'Tap the steps you heard' : '')}`;
    } else if (t.type === 'tap') {
      const c = t.cad;
      body = `${gymGrid(c.n, { on: c.bars[0], marks: checked ? answer.marks : {}, read: true })}
        <div class="gym-play">${checked ? '' : `<button type="button" class="btn" data-g="tstart" ${tapRun ? 'disabled' : ''}>${icon('play', 'sm')}${tapRun ? 'Listen…' : 'Start'}</button>`}<button type="button" class="chip sm${st.slow ? ' on' : ''}" data-g="slow" aria-pressed="${st.slow}">Slower</button>${checked ? `<button type="button" class="btn" data-g="play">${icon('play', 'sm')}Hear it</button>` : ''}</div>
        ${checked ? '' : `<button type="button" class="tapbig gym-pad" id="gpad" ${tapRun && tapRun.live ? '' : 'disabled'}>Tap</button>`}
        ${checked ? foot(answer.say) : `<div class="gym-foot"><span class="gym-msg" id="gmsg">${tapRun ? (tapRun.live ? 'Tap!' : 'Four clicks…') : 'Read it, then Start'}</span></div>`}`;
    } else if (t.type === 'spot') {
      const c = t.cad, marks = {};
      if (checked) { marks[t.v.at] = answer.right ? 'ok' : 'miss'; if (t.v.from != null) marks[t.v.from] = answer.right ? 'ok' : 'miss'; if (!answer.right && answer.pick != null) marks[answer.pick] = 'bad'; }
      body = `${playBtns()}${gymGrid(c.n, { on: c.bars[0], marks, read: checked })}${foot(checked ? answer.say : 'Tap the step that changed')}`;
    } else if (t.type === 'which') {
      body = `${playBtns()}<div class="gym-ch">${t.ch.list.map((c, j) => `<button type="button" class="gym-opt${checked && j === t.ch.answer ? ' right' : ''}${checked && j === answer && j !== t.ch.answer ? ' wrong' : ''}" data-opt="${j}" ${checked ? 'disabled' : ''}>${gymGrid(c.n, { on: c.bars[0], read: true })}</button>`).join('')}</div>${checked ? foot(answer === t.ch.answer ? 'That’s the one' : 'Not that one — the right one is lit') : '<div class="gym-foot"><span class="gym-msg">Pick the grid you heard</span></div>'}`;
    } else if (t.type === 'syll') {
      const text = {}, strong = new Set();
      answer.steps.forEach((k, i) => { if (k == null) return; text[k] = t.stress[i] ? t.pcs[i].toUpperCase() : t.pcs[i]; if (t.stress[i]) strong.add(k); });
      const marks = {};
      if (checked) answer.steps.forEach((k, i) => { if (t.stress[i]) marks[k] = t.drums.has(k) ? 'ok' : 'bad'; });
      const placed = answer.steps.filter((k) => k != null).length;
      body = `<p class="gym-line">${t.pcs.map((p, i) => `<span class="${t.stress[i] ? 's1' : ''}${t.mode === 'fill' && i === placed && !checked ? ' nx' : ''}">${esc(t.stress[i] ? p.toUpperCase() : p)}</span>`).join(' ')}</p>
        <div class="gym-play"><button type="button" class="btn" data-g="play">${icon('play', 'sm')}Hear it</button><button type="button" class="chip sm${st.slow ? ' on' : ''}" data-g="slow" aria-pressed="${st.slow}">Slower</button>${t.mode === 'fill' && !checked ? `<button type="button" class="btn" data-g="undo" ${placed ? '' : 'disabled'}>${icon('undo', 'sm')}Undo</button>` : ''}</div>
        ${gymGrid(16, { on: answer.steps.filter((k) => k != null), text, strong, marks, spec, read: checked, sel: answer.sel >= 0 ? answer.steps[answer.sel] : -1 })}
        ${foot(checked ? answer.say : t.mode === 'fill' ? (placed < t.pcs.length ? `Syllable ${placed + 1} of ${t.pcs.length}: “${t.pcs[placed]}”` : 'All placed — Check') : answer.sel >= 0 ? `Now the step for “${t.pcs[answer.sel]}”` : 'Tap a syllable to move it')}`;
    } else if (t.type === 'build') {
      const on = [...answer.on].map(Number);
      body = `${playBtns(checked ? `<button type="button" class="btn" data-g="both">${icon('play', 'sm')}Hear both</button>` : '')}
        <div class="gym-lbl">Bar 1</div>${gymGrid(16, { row: 0, on: t.a, read: true })}
        <div class="gym-lbl">Bar 2 · ${on.length} / ${t.a.length} hits</div>${gymGrid(16, { row: 1, on, read: checked })}
        ${foot(checked ? answer.say : `The same ${t.a.length} hits, ${t.mode === 'lot' ? 'mostly on different steps' : 'about half of them moved'}`)}`;
    }
    root.innerHTML = head + body;
  }

  // ---------- checking a round ----------
  function check() {
    const t = task;
    let score = 0;
    if (t.type === 'place') {
      const gridRight = answer.grid === t.cad.n;
      const g = GY.gridScore(GY.keysOf(t.cad), gridRight ? [...answer.on] : []);
      score = t.choose ? (gridRight ? 0.5 + 0.5 * g.score : 0) : g.score;
      answer.marks = {};
      if (gridRight) { g.right.forEach((k) => { answer.marks[k] = 'ok'; }); g.extra.forEach((k) => { answer.marks[k] = 'bad'; }); g.missed.forEach((k) => { answer.marks[k] = 'miss'; }); }
      answer.say = !gridRight ? `It was on ${GRID_NAME[t.cad.n].toLowerCase()}` : g.score === 1 ? 'Exactly it' : [`${g.right.length} right`, g.missed.length ? `${g.missed.length} missed` : '', g.extra.length ? `${g.extra.length} extra` : ''].filter(Boolean).join(' · ');
      if (t.choose && !gridRight) answer.grid = t.cad.n; // show the right grid, the answer on it
      if (t.choose && answer.marks && !gridRight) GY.keysOf(t.cad).forEach((k) => { answer.marks[k] = 'miss'; });
    } else if (t.type === 'spot') {
      answer.right = answer.pick === t.v.at || (t.v.from != null && answer.pick === t.v.from);
      score = answer.right ? 1 : 0;
      answer.say = answer.right ? `Yes — ${t.v.kind === 'move' ? 'a hit moved' : t.v.kind === 'add' ? 'a hit was added' : 'a hit was taken out'}` : `No — ${t.v.kind === 'move' ? `the hit on step ${t.v.from + 1} moved to ${t.v.at + 1}` : `step ${t.v.at + 1} was ${t.v.kind === 'add' ? 'added' : 'taken out'}`}`;
    } else if (t.type === 'which') {
      score = answer === t.ch.answer ? 1 : 0;
    } else if (t.type === 'syll') {
      const p = GY.pocketPlaced(answer.steps, t.stress, t.drums);
      score = p.of ? p.on / p.of : 1;
      answer.say = `${p.on} of ${p.of} stresses on the drums`;
    } else if (t.type === 'build') {
      const r = GY.switchScore(t.a, [...answer.on].map(Number).sort((a, b) => a - b), 16, t.mode);
      score = r.score;
      answer.say = `${Math.round((1 - r.sim) * 100)}% switched${score >= 0.9 ? ' — just right' : t.mode === 'lot' ? ' — switch more of it' : r.sim > 0.75 ? ' — move a few more' : ' — keep a few in place'}`;
    }
    done(score);
  }
  function done(score, lean = null) {
    checked = true;
    stopAudio();
    st.scores.push(score);
    if (lean != null) st.lean.push(lean);
    if (d.ladder && !spec.pool) {
      const before = (ws.ladder[d.id] || { rung: spec.rung }).rung;
      ws.ladder[d.id] = GY.ladder({ rung: spec.rung, ...(ws.ladder[d.id] || {}) }, score);
      spec.rung = ws.ladder[d.id].rung;
      if (spec.rung > before) { st.ladderUp = true; toast(`Up a rung: ${GY.RUNGS[spec.rung].name}`); }
    }
    if (d.deck && task.cad) {
      const e = GY.deckNote(ws.deck, task.cad, score, dayKey(), task.cad.name || task.cad.from || '');
      if (GY.learned(e) && e.box === 3 && score >= 0.9) st.learnedNew++;
    }
    saveWs();
    buzz(score >= 0.9 ? [10, 40, 10] : 8);
    if (S.settings.sounds) audio.ui(score >= 0.9 ? 'slot' : 'land');
    ctx.canFinish(true);
    draw();
  }

  // ---------- read it, tap it ----------
  async function tapStart() {
    const t = task, c = t.cad, taps = [];
    tapRun = { live: false, taps };
    draw();
    await gymPlay(spec, [{ steps: [], n: c.n }], {
      slow: st.slow, countIn: 1,
      onStep: (b, s) => { if ((b >= 0 || s >= 12) && tapRun && !tapRun.live) { tapRun.live = true; const p = root.querySelector('#gpad'); if (p) p.disabled = false; const m = root.querySelector('#gmsg'); if (m) m.textContent = 'Tap!'; } },
      onStop: () => {
        if (!tapRun || st.stopped) return;
        const bar0 = audio.timeline().log.find((e) => e.bar === 0 && e.step === 0), barDur = 240 / (spec.bpm * (st.slow ? 0.7 : 1));
        tapRun = null;
        if (checked || task !== t) return; // stopped by Next, or the round moved on
        const r = GY.tapScore(c.bars[0], bar0 ? taps.map((x) => x - bar0.t) : [], barDur, c.n);
        answer.marks = {};
        r.hits.forEach((h) => { answer.marks[h.k] = h.off == null ? 'miss' : Math.abs(h.off) <= 0.03 ? 'ok' : Math.abs(h.off) <= 0.06 ? 'near' : 'bad'; });
        const tight = r.hits.filter((h) => h.off != null && Math.abs(h.off) <= 0.03).length, close = r.hits.filter((h) => h.off != null && Math.abs(h.off) > 0.03 && Math.abs(h.off) <= 0.06).length, missed = r.hits.filter((h) => h.off == null).length;
        answer.say = [`${tight} tight`, close ? `${close} close` : '', missed ? `${missed} missed` : '', r.extras ? `${r.extras} extra` : '', r.hits.some((h) => h.off != null) ? (Math.abs(r.lean) <= 10 ? 'right on time' : `${Math.abs(r.lean)} ms ${r.lean > 0 ? 'late' : 'early'} on average`) : ''].filter(Boolean).join(' · ');
        done(r.score, r.hits.some((h) => h.off != null) ? r.lean : null);
      },
    });
  }
  root.addEventListener('pointerdown', (e) => {
    const pad = e.target.closest('#gpad');
    if (!pad || !tapRun || !tapRun.live) return;
    e.preventDefault();
    // when it was heard: the touch's own time, minus the speaker / headphone delay
    tapRun.taps.push(audio.now() - Math.max(0, performance.now() - e.timeStamp) / 1000 - audio.latency());
    pad.classList.remove('hit'); void pad.offsetWidth; pad.classList.add('hit');
  });

  // ---------- taps on the round ----------
  root.addEventListener('click', (e) => {
    const t = task;
    if (!t) return;
    const g = e.target.closest('[data-g]');
    if (g) {
      const a = g.dataset.g;
      if (a === 'slow') { st.slow = !st.slow; g.classList.toggle('on', st.slow); g.setAttribute('aria-pressed', String(st.slow)); return; }
      if (a === 'check') { if (canCheck()) check(); return; }
      if (a === 'next') { st.i++; stopAudio(); next(); return; }
      if (a === 'tstart') { tapStart(); return; }
      if (a === 'undo') { answer.steps.pop(); draw(); return; }
      if (a === 'play') {
        if (t.type === 'place' || t.type === 'tap' || t.type === 'which') gymPlay(spec, seqOf(t.cad), { slow: st.slow });
        else if (t.type === 'spot') gymPlay(spec, [null, { steps: t.cad.bars[0], n: t.cad.n }, { steps: t.v.cad.bars[0], n: t.cad.n }], { slow: st.slow });
        else if (t.type === 'syll') { const steps = answer.steps.filter((k) => k != null); gymPlay(spec, [null, { steps, n: 16, strong: new Set(answer.steps.filter((k, i) => k != null && t.stress[i])) }], { slow: st.slow }); }
        else if (t.type === 'build') gymPlay(spec, [null, { steps: t.a, n: 16 }, { steps: [...answer.on].map(Number), n: 16 }], { slow: st.slow });
        return;
      }
      if (a === 'both') {
        // what it was, then what you placed
        if (t.type === 'place') { const mine = { ...t.cad, bars: t.cad.bars.map((_, b) => [...answer.on].filter((x) => x.startsWith(`${b}:`)).map((x) => +x.split(':')[1]).sort((p, q) => p - q)), pickup: answer.on.has('p') }; gymPlay(spec, [...seqOf(t.cad), ...seqOf({ ...mine, n: answer.grid })], { slow: st.slow }); }
        else if (t.type === 'build') gymPlay(spec, [null, { steps: t.a, n: 16 }, { steps: [...answer.on].map(Number), n: 16 }], { slow: st.slow });
        return;
      }
    }
    const gg = e.target.closest('[data-gg]');
    if (gg && !checked) { answer.grid = +gg.dataset.gg; answer.on.clear(); draw(); return; }
    const opt = e.target.closest('[data-opt]');
    if (opt && t.type === 'which' && !checked) { answer = +opt.dataset.opt; check(); return; }
    const c = e.target.closest('.gc');
    if (!c || checked || c.closest('.gg.read')) return;
    const k = c.dataset.k, row = +c.dataset.row;
    if (t.type === 'place') {
      const key = k === 'p' ? 'p' : `${row}:${k}`;
      if (answer.on.has(key)) answer.on.delete(key); else answer.on.add(key);
      buzz(4);
      draw();
    } else if (t.type === 'spot') {
      answer.pick = +k;
      check();
    } else if (t.type === 'build' && row === 1) {
      const key = String(+k);
      if (answer.on.has(key)) answer.on.delete(key); else if (answer.on.size < t.a.length) answer.on.add(key); else { toast(`${t.a.length} hits — take one off first`); return; }
      buzz(4);
      draw();
    } else if (t.type === 'syll') {
      const kk = +k, at = answer.steps.indexOf(kk);
      if (t.mode === 'fill') {
        if (at >= 0 || answer.steps.length >= t.pcs.length) return;
        const last = answer.steps.length ? answer.steps[answer.steps.length - 1] : -1;
        if (kk <= last) { toast('After the last syllable — the words go in order'); return; }
        answer.steps.push(kk);
      } else if (at >= 0) answer.sel = answer.sel === at ? -1 : at;
      else if (answer.sel >= 0) {
        const i = answer.sel, lo = i ? answer.steps[i - 1] : -1, hi = i < answer.steps.length - 1 ? answer.steps[i + 1] : 16;
        if (kk <= lo || kk >= hi) { toast('Between its neighbours — the words keep their order'); return; }
        answer.steps[i] = kk;
        answer.sel = -1;
      }
      buzz(4);
      draw();
    }
  });

  next();
  return {
    rounds: () => st.scores.length,
    stop: () => { st.stopped = true; tapRun = null; stopAudio(); },
    result() {
      const n = st.scores.length, mean = n ? st.scores.reduce((a, x) => a + x, 0) / n : 0, clean = st.scores.filter((x) => x >= 0.9).length;
      const notes = [`${clean} of ${plural(n, 'round')} clean (90 or more)`];
      if (d.ladder && !spec.pool) notes.push(spec.rung > rung0 ? `Up to ${GY.RUNGS[spec.rung].name}` : spec.rung < rung0 ? `Back to ${GY.RUNGS[spec.rung].name} for now` : `On ${GY.RUNGS[spec.rung].name} — 3 clean rounds in a row move you up`);
      if (st.lean.length) { const l = Math.round(st.lean.reduce((a, x) => a + x, 0) / st.lean.length); notes.push(Math.abs(l) <= 10 ? 'Your taps sit right on time' : `You tap ${Math.abs(l)} ms ${l > 0 ? 'late' : 'early'} on average${l > 0 ? ' — lean in' : ' — sit back'}`); }
      if (st.learnedNew) notes.push(`${plural(st.learnedNew, 'cadence')} learned`);
      if (st.slow) notes.push('Slower was on — try it at full speed next time');
      return { score: mean * 100, notes, stats: {} };
    },
  };
}

// ---------- the deck on the Workshop page ----------
/** Saved cadences join the deck (new, due today) the first time it's looked at. */
function gymDeckSync() {
  const deck = gymWs().deck, day = dayKey();
  for (const fl of (S.flows || []).filter((x) => x.user && x.steps && x.steps.length)) {
    const cad = { n: fl.n || 16, bars: [fl.steps], pickup: false }, key = GY.deckKey(cad);
    if (!deck[key]) deck[key] = { cad, seen: 0, right: 0, box: 0, due: day, name: fl.name };
  }
  return deck;
}
function gymDeckHTML() {
  const deck = gymDeckSync(), all = Object.values(deck), due = GY.deckDue(deck, dayKey());
  if (!all.length) return '<p class="gym-deck muted sm">Cadences you place and tap join your deck — the ones you miss come back the next day.</p>';
  return `<div class="gym-deck"><span><b>${all.filter(GY.learned).length}</b> learned · <b>${due.length}</b> due today · ${all.length} in your deck</span>${due.length ? `<button class="btn sm" data-a="gymdue">${icon('play', 'sm')}Practise the due ones</button>` : ''}</div>`;
}
/** Practise the due ones: up to five, as a Hear it, place it run. (Set up with the Workshop page's actions.) */
function gymDue() {
  const due = GY.deckDue(gymDeckSync(), dayKey()).slice(0, 5);
  if (!due.length) return;
  runDrill(drill('hear'), { spec: { pool: due.map((e) => ({ ...e.cad, name: e.name || '' })), rounds: due.length } });
}

/** A bar of a song → its cadence, as a drill: hear it and place it, spot a change, tap it in time. */
function learnCadence(f, r) {
  const row = f.sheet[r], n = row.cells.length, steps = row.cells.map((c, k) => (c.trim() ? k : -1)).filter((k) => k >= 0);
  if (steps.length < 2) { toast('Write a few words on this bar first'); return; }
  const ord = barLines(f).indexOf(r);
  const lite = f.track && !f.track.drums && (S.beatsLite || []).find((x) => x.id === f.track.id);
  let id = f.beat.bars[r] ?? f.beat.def;
  if (id === 'rest' || !pattern(id)) id = f.beat.def;
  const beat = lite ? { beat: lite.id, name: lite.name, steps: lite.steps, bpm: f.bpm } : { pat: id, name: (pattern(id) || {}).name, bpm: f.bpm };
  if (E && (T.drums || T.click)) { T.drums = T.click = false; E.syncTransport(); }
  runDrill(drill('learn'), { spec: { ...beat, pool: [{ n, bars: [steps], pickup: false, name: `${f.title} · bar ${ord + 1}` }], from: `${f.title} · bar ${ord + 1}` } });
}
