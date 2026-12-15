/* LosSoulx FlowPad — the song tools' plain logic: which banked bar fits an empty bar, a mumbled
 * flow onto the steps, a song's vocal put together from takes, and its words on a clock for the
 * lyric video. Plain data in, data out (no DOM), so it runs under the unit tests too.
 */
(() => {
  'use strict';
  const FP = (window.FP = window.FP || {});
  const mod = (a, n) => ((a % n) + n) % n;

  // ---------- a song brief: the words it leans on ----------
  const STOP = new Set('the a an and or but of to in on at for with from by is are was were be been it its this that these those i me my you your we our they them he she his her im ive dont cant aint got get just like so no not yeah uh'.split(' '));
  /** The words a brief is about: its topic, hook, mood, key words and what they bring to mind (lower case). */
  function briefWords(brief) {
    const out = new Set();
    if (!brief) return out;
    const add = (s) => String(s || '').toLowerCase().replace(/[’']/g, '').split(/[^a-z]+/).forEach((w) => { if (w.length > 2 && !STOP.has(w)) out.add(w); });
    add(brief.topic); add(brief.hook); add(brief.mood);
    (brief.words || []).forEach(add);
    (brief.rel || []).forEach(add);
    return out;
  }
  /** The brief's words in a line, in order, each once. */
  function briefHits(text, set) {
    if (!set || !set.size) return [];
    const seen = new Set();
    return String(text).toLowerCase().replace(/[’']/g, '').split(/[^a-z]+/).filter((w) => set.has(w) && !seen.has(w) && seen.add(w));
  }
  /**
   * Prompts for when the writing stalls, from the brief: the hook, the topic, the mood, a key word.
   * Returns a list to go round.
   */
  function briefPrompts(brief) {
    if (!brief) return [];
    const out = [];
    if (brief.topic) out.push(`About: ${brief.topic}`);
    if (brief.hook) out.push(`Hook: “${brief.hook}”`);
    if (brief.mood) out.push(`Mood: ${brief.mood}`);
    (brief.words || []).slice(0, 10).forEach((w) => out.push(`Work in: ${w}`));
    if (brief.topic) out.push(`What does ${brief.topic} look like up close?`, `Where were you the first time you felt ${brief.mood || 'it'}?`);
    return out;
  }

  // ---------- fill this bar: banked bars scored for one empty bar ----------
  /**
   * list: banked bars ({ id, text, unused }). ctx: { prev (the word it should rhyme with, or ''),
   * rhyme(a, b) → 2 rhymes / 1 slant / 0, count(text) → syllables, lastWord(text), want (syllables
   * it should have, or null), pocket(text) → 0–1 of its stresses on the beat (or null), brief (Set),
   * skip(bar) → true to leave it out }. Returns [{ b, score, why: [short reasons], m (its rhyme) }], best first.
   */
  function scoreBars(list, ctx) {
    const out = [];
    for (const b of list) {
      if (!b || !b.text || (ctx.skip && ctx.skip(b))) continue;
      let score = 0;
      const why = [];
      const lw = ctx.lastWord ? ctx.lastWord(b.text) : '';
      const m = ctx.prev && lw ? ctx.rhyme(lw, ctx.prev) : 0;
      if (m === 2) { score += 10; why.push(`rhymes with “${ctx.prev}”`); } else if (m === 1) { score += 5; why.push(`slant on “${ctx.prev}”`); }
      if (ctx.want) {
        const n = ctx.count(b.text), off = Math.abs(n - ctx.want);
        if (off <= 1) { score += 4; why.push(`${n} syllables`); } else score -= Math.min(off, 6);
      }
      const p = ctx.pocket ? ctx.pocket(b.text) : null;
      if (p != null) { score += 4 * p; if (p >= 0.75) why.push('stresses on the beat'); }
      const hits = briefHits(b.text, ctx.brief);
      if (hits.length) { score += 2.5 * Math.min(2, hits.length); why.push(`on your brief: ${hits.slice(0, 2).join(', ')}`); }
      if (b.unused) score += 1;
      out.push({ b, score: +score.toFixed(2), why, m });
    }
    return out.sort((a, z) => z.score - a.score);
  }

  // ---------- mumble it: a flow hummed over the beat, onto the steps ----------
  /**
   * Where the beat was at time t (seconds), in bars (bar 2, halfway = 2.5): log is the transport's
   * steps ({ t, bar, step, n }) on the same clock.
   */
  function barAt(log, t, bpm) {
    if (!log.length) return Math.max(0, (t * bpm) / 240);
    const at = (e) => e.bar + e.step / e.n;
    if (t <= log[0].t) return at(log[0]) - ((log[0].t - t) * bpm) / 240;
    let lo = 0, hi = log.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (log[m].t <= t) lo = m; else hi = m - 1; }
    const a = log[lo], b = log[lo + 1];
    if (!b) return at(a) + ((t - a.t) * bpm) / 240;
    return at(a) + ((at(b) - at(a)) * (t - a.t)) / (b.t - a.t);
  }
  /**
   * Syllable onsets of a mumbled take ({ t } seconds from its start) → the steps they hit in each bar.
   * log: the transport's steps, in seconds from the take's start; lag: how late the voice reached
   * the recording; from..to: the bars that count (transport numbering); grid(bar) → its steps (16,
   * 12 or 24). A sound a hair before a bar line belongs to the next bar. Returns [{ bar, steps }].
   */
  function onsetBars(onsets, log, { lag = 0, bpm = 90, from = 0, to = from + 1, grid = () => 16 } = {}) {
    const by = new Map();
    for (let b = from; b < to; b++) by.set(b, new Set());
    for (const o of onsets) {
      const pos = barAt(log, o.t - lag, bpm);
      const n0 = grid(Math.floor(pos));
      const bar = Math.floor(pos + 1 / (2 * n0));
      if (!by.has(bar)) continue;
      const n = grid(bar);
      by.get(bar).add(Math.min(n - 1, Math.max(0, Math.round((pos - bar) * n))));
    }
    return [...by].map(([bar, s]) => ({ bar, steps: [...s].sort((a, b) => a - b) }));
  }

  // ---------- the song from its takes ----------
  /** How much of a stretch of a recording has a voice on it: the share of its 10 ms frames above `floor` (0–1 amplitude). */
  function activity(chan, rate, a, b, floor) {
    const hop = Math.max(1, Math.round(rate * 0.01));
    let on = 0, n = 0;
    for (let i = Math.max(0, Math.floor(a * rate)); i + hop <= Math.min(chan.length, Math.floor(b * rate)); i += hop) {
      let s = 0;
      for (let j = i; j < i + hop; j += 2) s += chan[j] * chan[j];
      if (Math.sqrt(s / (hop / 2)) > floor) on++;
      n++;
    }
    return n ? on / n : 0;
  }
  /**
   * The song's bars a take holds: song bar (0..L-1) → { a, b }, the stretch of the take (seconds)
   * where that bar plays. timing: { log, lat, bpm, first } as the take kept it; duration: its
   * length. A bar counts once (its first time round), and only if the take ran right through it.
   */
  function takeBars(timing, duration, L) {
    const out = new Map();
    if (!timing || !timing.log || !L) return out;
    const lag = (timing.lat || 0) + 0.02, first = timing.first || 0, barDur = 240 / (timing.bpm || 90);
    const starts = new Map();
    for (const e of timing.log) if (e.step === 0 && !starts.has(e.bar)) starts.set(e.bar, e.t);
    [...starts.keys()].sort((x, y) => x - y).forEach((bar) => {
      if (bar < first) return; // the count-in, a pre-roll
      const a = starts.get(bar) + lag;
      const b = (starts.has(bar + 1) ? starts.get(bar + 1) : starts.get(bar) + barDur) + lag;
      const j = mod(bar, L);
      if (a < -0.05 || b > duration + 0.25 || out.has(j)) return;
      out.set(j, { a: Math.max(0, a), b });
    });
    return out;
  }
  /**
   * Which take sings each bar of the song. takes: [{ id, created, bars: Map j → { a, b } (only
   * bars with a voice on them) }]. pick(j) → the take chosen for bar j's section, or null. alias:
   * Map j → j' — a bar with the same words as bar j' (a linked hook) borrows its take there when
   * it has none of its own. For each bar: the chosen take, unless a newer punch-in (punch: true)
   * covers the bar too; else the newest take that covers it. Returns per bar { id, a, b, from? } or null.
   */
  function comp(L, takes, { pick = () => null, alias = new Map() } = {}) {
    const newest = [...takes].sort((a, b) => b.created - a.created);
    const own = (j) => {
      const p = pick(j), P = p && takes.find((t) => t.id === p && t.bars.has(j));
      const pool = newest.filter((t) => t.bars.has(j) && (!P || (t.punch && t.created > P.created)));
      const t = pool[0] || P;
      return t ? { id: t.id, ...t.bars.get(j) } : null;
    };
    const out = Array.from({ length: L }, (_, j) => own(j));
    for (let j = 0; j < L; j++) {
      if (out[j] || !alias.has(j)) continue;
      const src = out[alias.get(j)];
      if (src && src.from == null) out[j] = { ...src, from: alias.get(j) };
    }
    return out;
  }
  /**
   * The comp as stretches of takes to lay end to end: [{ id, from, to, at, fadeIn, fadeOut }] —
   * from / to: seconds in the take; at: where it starts in the song (bar j at j × barDur). Bars
   * in a row from one take run on as one stretch; a stretch after silence starts a little early (a
   * word's pickup), one before silence rings out; where two takes meet they cross-fade.
   */
  function segments(plan, barDur, { pre = 0.25, post = 0.35, xf = 0.04, duration = () => Infinity } = {}) {
    const out = [];
    let j = 0;
    while (j < plan.length) {
      const p = plan[j];
      if (!p) { j++; continue; }
      let z = j;
      while (z + 1 < plan.length && plan[z + 1] && plan[z + 1].id === p.id && Math.abs(plan[z + 1].a - plan[z].b) < 0.06 && (plan[z + 1].from != null) === (p.from != null)) z++;
      let from = p.a, to = plan[z].b, at = j * barDur, fadeIn = 0.01, fadeOut = 0.05;
      if (j > 0 && plan[j - 1]) { from -= xf / 2; at -= xf / 2; fadeIn = xf; } else { const d = Math.min(pre, from, at); from -= d; at -= d; }
      if (z + 1 < plan.length && plan[z + 1]) { to += xf / 2; fadeOut = xf; } else to = Math.min(duration(p.id), to + post);
      out.push({ id: p.id, from: +from.toFixed(4), to: +to.toFixed(4), at: +at.toFixed(4), fadeIn, fadeOut, bars: [j, z] });
      j = z + 1;
    }
    return out;
  }

  // ---------- the lyric video's clock ----------
  /**
   * The song's lines with each word on a clock. bars: [{ at (s), dur (s), cells, label? }].
   * A word split over steps ("ci-", "ty") is one word, at its first syllable; a step holding two
   * words gives both its moment. Returns [{ t0, t1, label, words: [{ t, text }] }] (empty bars left out).
   */
  function lyricLines(bars) {
    const out = [];
    for (const bar of bars) {
      const N = bar.cells.length, words = [];
      let open = null;
      bar.cells.forEach((raw, k) => {
        const c = (raw || '').trim();
        if (!c) return;
        const t = +(bar.at + (k / N) * bar.dur).toFixed(4);
        c.split(/\s+/).forEach((p, i, parts) => {
          const cont = i === parts.length - 1 && p.length > 1 && p.endsWith('-');
          const piece = cont ? p.slice(0, -1) : p;
          if (i === 0 && open) open.text += piece; else { open = { t, text: piece }; words.push(open); }
          if (!cont) open = null;
        });
      });
      if (words.length) out.push({ t0: bar.at, t1: +(bar.at + bar.dur).toFixed(4), label: bar.label || '', words });
    }
    return out;
  }

  FP.kit = { briefWords, briefHits, briefPrompts, scoreBars, barAt, onsetBars, activity, takeBars, comp, segments, lyricLines };
})();
