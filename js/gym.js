/* LosSoulx FlowPad — the cadence gym's plain logic: cadences made for a rung of the ladder,
 * scoring a grid you placed or a bar you tapped, a cadence with one thing changed, the ladder
 * itself, the deck of cadences you're learning (spaced repetition), and the pocket of a line
 * placed by hand. Plain data in, data out (no DOM), so it runs under the unit tests too.
 *
 * A cadence here: { n (steps a bar: 16, 12 or 24), bars: [[steps], …], pickup (a hit on the last
 * step before bar 1) }.
 */
(() => {
  'use strict';
  const FP = (window.FP = window.FP || {});

  /** A small seeded random source (0–1), so a round can be made again from its seed. */
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const int = (rand, a, z) => a + Math.floor(rand() * (z - a + 1));
  const pickN = (rand, pool, k) => { const p = [...pool], out = []; while (out.length < k && p.length) out.push(p.splice(Math.floor(rand() * p.length), 1)[0]); return out.sort((x, y) => x - y); };
  const range = (n) => Array.from({ length: n }, (_, i) => i);

  // ---------- the ladder: what each rung's cadences are made of ----------
  const RUNGS = [
    { name: 'On the beat', n: 16, make: (r) => pickN(r, [0, 4, 8, 12], int(r, 2, 4)) },
    { name: '8ths', n: 16, make: (r) => pickN(r, range(8).map((i) => i * 2), int(r, 3, 6)) },
    { name: 'Syncopated', n: 16, make: (r) => [...new Set([...pickN(r, range(8).map((i) => i * 2), int(r, 3, 5)), ...pickN(r, range(8).map((i) => i * 2 + 1), int(r, 1, 2))])].sort((a, b) => a - b) },
    { name: '16ths', n: 16, make: (r) => pickN(r, range(16), int(r, 6, 10)) },
    { name: 'Triplets', n: 12, make: (r) => pickN(r, range(12), int(r, 4, 8)) },
    { name: 'Space and pickups', n: 16, pickup: 0.6, make: (r) => pickN(r, range(16), int(r, 2, 4)) },
    { name: 'Fast triplets', n: 24, make: (r) => [...new Set([...pickN(r, range(12).map((i) => i * 2), int(r, 4, 7)), ...pickN(r, range(12).map((i) => i * 2 + 1), int(r, 1, 3))])].sort((a, b) => a - b) },
    { name: 'Two-bar phrases', n: 16, bars: 2, make: (r) => pickN(r, range(16), int(r, 4, 8)) },
  ];
  /** A cadence for rung i. only: the grids allowed (a drill that needs 16ths keeps to them). */
  function make(i, rand, { only = null } = {}) {
    let k = Math.max(0, Math.min(RUNGS.length - 1, i));
    while (only && !only.includes(RUNGS[k].n) && k > 0) k--;
    const R = RUNGS[k], bars = [];
    for (let b = 0; b < (R.bars || 1); b++) { let s = R.make(rand); if (!s.length) s = [0]; bars.push(s); }
    return { n: R.n, bars, pickup: !!R.pickup && rand() < R.pickup, rung: k };
  }
  /** The base rung for a skill level (1–10). */
  const rungFor = (lv) => Math.max(0, Math.min(RUNGS.length - 1, Math.floor((lv - 1) * 0.8)));

  // ---------- scoring ----------
  /** A cadence as keys ("p" the pickup, "b:k" step k of bar b). */
  const keysOf = (c) => [...(c.pickup ? ['p'] : []), ...c.bars.flatMap((s, b) => s.map((k) => `${b}:${k}`))];
  /**
   * A placed grid against the target (lists of keys): which are right, missed and extra; the score
   * is the right ones over all that were in either (1 = exactly it).
   */
  function gridScore(target, placed) {
    const T = new Set(target), P = new Set(placed);
    const right = [...T].filter((k) => P.has(k)), missed = [...T].filter((k) => !P.has(k)), extra = [...P].filter((k) => !T.has(k));
    return { right, missed, extra, score: T.size + extra.length ? right.length / (T.size + extra.length) : 1 };
  }
  /**
   * Taps (seconds from the start of the bar) against a bar's steps: each step takes the nearest tap
   * within half a step (at most 120 ms). Within 30 ms is tight (full marks), 60 ms close, further
   * just a hit. Taps that hit no step count against. Returns { hits: [{ k, off (s) | null }],
   * extras, score, lean (mean ms: + late, − early) }.
   */
  function tapScore(steps, taps, barDur, n) {
    const step = barDur / n, win = Math.min(step * 0.5, 0.12), used = new Set();
    const hits = steps.map((k) => {
      const t = (k / n) * barDur;
      let best = -1, bd = win + 1e-9;
      taps.forEach((x, j) => { const d = Math.abs(x - t); if (!used.has(j) && d <= bd) { bd = d; best = j; } });
      if (best < 0) return { k, off: null };
      used.add(best);
      return { k, off: +(taps[best] - t).toFixed(4) };
    });
    const extras = taps.filter((x, j) => !used.has(j) && x > -step / 2 && x < barDur - step / 2).length;
    const pts = hits.reduce((a, h) => a + (h.off == null ? 0 : Math.abs(h.off) <= 0.03 ? 1 : Math.abs(h.off) <= 0.06 ? 0.75 : 0.4), 0);
    const got = hits.filter((h) => h.off != null);
    return { hits, extras, score: steps.length ? pts / (steps.length + extras * 0.5) : 0, lean: got.length ? Math.round((got.reduce((a, h) => a + h.off, 0) / got.length) * 1000) : 0 };
  }
  /**
   * The same cadence with one thing changed in its first bar: a hit moved one or two steps, added or
   * taken away. Returns { cad, kind, at (the step that's different), from (a move: where it was) }.
   */
  function variant(cad, rand) {
    const s = cad.bars[0], n = cad.n, free = range(n).filter((k) => !s.includes(k));
    const kinds = ['move', ...(free.length ? ['add'] : []), ...(s.length > 2 ? ['remove'] : [])];
    for (let tries = 0; tries < 20; tries++) {
      const kind = kinds[Math.floor(rand() * kinds.length)];
      if (kind === 'add') { const at = free[Math.floor(rand() * free.length)]; return { cad: { ...cad, bars: [[...s, at].sort((a, b) => a - b), ...cad.bars.slice(1)] }, kind, at }; }
      if (kind === 'remove') { const at = s[Math.floor(rand() * s.length)]; return { cad: { ...cad, bars: [s.filter((k) => k !== at), ...cad.bars.slice(1)] }, kind, at }; }
      const from = s[Math.floor(rand() * s.length)], to = from + (rand() < 0.5 ? -1 : 1) * (rand() < 0.7 ? 1 : 2);
      if (to < 0 || to >= n || s.includes(to)) continue;
      return { cad: { ...cad, bars: [s.map((k) => (k === from ? to : k)).sort((a, b) => a - b), ...cad.bars.slice(1)] }, kind, at: to, from };
    }
    const at = free[0] ?? 0;
    return { cad: { ...cad, bars: [[...s, at].sort((a, b) => a - b), ...cad.bars.slice(1)] }, kind: 'add', at };
  }
  /** n different cadences for "which one was it": the answer and close ones (one change away). */
  function choices(cad, rand, k = 3) {
    const out = [cad], seen = new Set([JSON.stringify(cad.bars)]);
    for (let tries = 0; out.length < k && tries < 50; tries++) {
      const v = variant(out[Math.floor(rand() * out.length)], rand).cad, key = JSON.stringify(v.bars);
      if (!seen.has(key)) { seen.add(key); out.push(v); }
    }
    // shuffled, so the answer isn't always first
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return { list: out, answer: out.indexOf(cad) };
  }

  // ---------- the ladder ----------
  /** After a round: 3 clean ones in a row (90+) up a rung, 2 misses (under 50) down one. st: { rung, clean, miss }. */
  function ladder(st, score, top = RUNGS.length - 1) {
    const s = { rung: 0, clean: 0, miss: 0, ...st };
    if (score >= 0.9) { s.clean++; s.miss = 0; if (s.clean >= 3) { s.rung = Math.min(top, s.rung + 1); s.clean = 0; } }
    else if (score < 0.5) { s.miss++; s.clean = 0; if (s.miss >= 2) { s.rung = Math.max(0, s.rung - 1); s.miss = 0; } }
    else s.clean = 0;
    return s;
  }

  // ---------- the deck: cadences you're learning, back when they're due ----------
  const BOX_DAYS = [1, 2, 4, 8, 16, 32];
  const addDays = (day, n) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const deckKey = (c) => `${c.n}:${c.pickup ? 'p.' : ''}${c.bars.map((s) => s.join('.')).join('|')}`;
  /**
   * A round with cadence c went `score` (0–1) on `day`: right (90+) moves it up a box and further
   * off; a miss (under 70) brings it back tomorrow. Learned: box 3 and up. Returns the entry.
   */
  function deckNote(deck, c, score, day, name = '') {
    const key = deckKey(c), e = deck[key] || (deck[key] = { cad: { n: c.n, bars: c.bars, pickup: !!c.pickup }, seen: 0, right: 0, box: 0, due: day });
    if (name && !e.name) e.name = name;
    e.seen++;
    if (score >= 0.9) { e.right++; e.box = Math.min(BOX_DAYS.length - 1, e.box + 1); e.due = addDays(day, BOX_DAYS[e.box]); } else if (score < 0.7) { e.box = 0; e.due = addDays(day, 1); }
    return e;
  }
  /** The deck's cadences due by `day`, the longest waiting first. */
  const deckDue = (deck, day) => Object.values(deck).filter((e) => e.due <= day).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.box - b.box));
  const learned = (e) => e.box >= 3;

  // ---------- a line placed on the grid by hand ----------
  /**
   * How a line placed by hand sits: steps (one per syllable, in order), stress (true = stressed),
   * drums (steps of 16 with a kick or snare). on: stressed syllables on a drum; of: as many as could
   * be (the stressed ones, or the drums if fewer); inOrder: the steps only go forwards.
   */
  function pocketPlaced(steps, stress, drums) {
    const st = stress.filter(Boolean).length;
    const on = steps.filter((k, i) => stress[i] && drums.has(k)).length;
    return { on, of: Math.min(st, drums.size), inOrder: steps.every((k, i) => !i || k > steps[i - 1]) };
  }
  /**
   * A line's good placement (steps) with `count` of its stressed syllables pushed off the drums —
   * each by a step, keeping the order — for "fix the bar". Returns the new steps and which moved.
   */
  function unfix(steps, stress, drums, count, rand, n = 16) {
    const out = [...steps], moved = [];
    const cand = steps.map((k, i) => (stress[i] && drums.has(k) ? i : -1)).filter((i) => i >= 0);
    for (const i of pickN(rand, cand, cand.length)) {
      if (moved.length >= count) break;
      const lo = i ? out[i - 1] : -1, hi = i < out.length - 1 ? out[i + 1] : n;
      const opts = [out[i] - 1, out[i] + 1, out[i] + 2, out[i] - 2].filter((k) => k > lo && k < hi && k >= 0 && k < n && !drums.has(k));
      if (!opts.length) continue;
      out[i] = opts[Math.floor(rand() * opts.length)];
      moved.push(i);
    }
    return { steps: out, moved: moved.sort((a, b) => a - b) };
  }
  /**
   * Switch it up: bar b (steps) against bar a — the same number of hits, and as different as asked:
   * 'little' wants a similarity of 0.35–0.75, 'lot' 0.35 or less. Returns { sim, score }.
   */
  function switchScore(a, b, n, mode) {
    const cells = (s) => range(n).map((k) => (s.includes(k) ? 'x' : ''));
    const sim = FP.cadence.similarity(cells(a), cells(b));
    const [lo, hi] = mode === 'lot' ? [0, 0.35] : [0.35, 0.75];
    const off = sim < lo ? lo - sim : sim > hi ? sim - hi : 0;
    const count = a.length === b.length ? 1 : Math.max(0, 1 - Math.abs(a.length - b.length) * 0.25);
    return { sim: +sim.toFixed(3), score: +(Math.max(0, 1 - off * 4) * count).toFixed(3) };
  }

  FP.gym = { rng, RUNGS, make, rungFor, keysOf, gridScore, tapScore, variant, choices, ladder, deckKey, deckNote, deckDue, learned, addDays, pocketPlaced, unfix, switchScore };
})();
