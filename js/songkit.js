/* LosSoulx FlowPad — the song tools' plain logic: a song brief's words and prompts, and which
 * banked bar fits an empty bar. Plain data in, data out (no DOM), so it runs under the unit tests too.
 */
(() => {
  'use strict';
  const FP = (window.FP = window.FP || {});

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

  FP.kit = { briefWords, briefHits, briefPrompts, scoreBars };
})();
