/* LosSoulx FlowPad — templates: a bar's stress shape to write into (template, rhyme, fill).
 *
 * A shape has one character per step: S = a stressed syllable, w = a weak one, R = the rhyme (a
 * stressed syllable that rhymes), · = a rest. "wSw·Sw S·Sww·R···" is "For-GET-ting · SLEEP, I
 * STAY · UP till it's · DAWN". The rules it checks: stresses and the rhyme land on their cells,
 * weak syllables can flex (a weak slot may stay empty, but never take a stress).
 *
 * Plain data in, data out (stress classes come in from the caller: 's1' = stressed), so it runs
 * under the unit tests too.
 */
(() => {
  'use strict';
  const FP = (window.FP = window.FP || {});
  const REST = '·';
  const strong = (c) => c === 'S' || c === 'R';

  /** A typed shape ("w S w · | S w S ·", dots or middots for rests) as one character a step. */
  const norm = (s) => String(s || '').replace(/[\s|]/g, '').replace(/[.\-_]/g, REST).replace(/s/g, 'S').replace(/W/g, 'w').replace(/r/g, 'R');
  /** A shape for reading: its beats apart ("w S w · | S w S ·"). */
  const pretty = (shape) => beats(shape).map((b) => b.shape.split('').join(' ')).join(' | ');

  /** A bar's words: [{ ks: [steps], text }] — a step ending in "-" carries its word into the next filled step. */
  function wordsOf(cells) {
    const out = [];
    let cur = null;
    cells.forEach((c, k) => {
      const t = (c || '').trim();
      if (!t) return;
      t.split(/\s+/).forEach((p, idx, parts) => {
        const cont = idx === parts.length - 1 && p.length > 1 && p.endsWith('-'), clean = cont ? p.slice(0, -1) : p;
        if (idx === 0 && cur && cur.open) { cur.text += clean; if (!cur.ks.includes(k)) cur.ks.push(k); } else { cur = { ks: [k], text: clean, open: false }; out.push(cur); }
        cur.open = cont;
      });
    });
    return out.map(({ ks, text }) => ({ ks, text }));
  }
  /** The steps of the last word in a bar. */
  const lastWord = (cells) => { const w = wordsOf(cells); return w.length ? w[w.length - 1].ks : []; };
  /** Where a bar's rhyme sits: the stressed syllable of its last word (or that word's first). -1 if empty. */
  function rhymeStep(cells, cls) {
    const w = lastWord(cells);
    if (!w.length) return -1;
    const st = w.filter((k) => cls[k] === 's1');
    return st.length ? st[st.length - 1] : w[0];
  }
  /** A bar's stress shape: its stressed syllables S, the rest w, empty steps ·, its rhyme R. */
  function fromBar(cells, cls) {
    const r = rhymeStep(cells, cls);
    return cells.map((c, k) => (k === r ? 'R' : !(c || '').trim() ? REST : cls[k] === 's1' ? 'S' : 'w')).join('');
  }
  /** A cadence (the steps it hits) as a shape: the hits on a beat stressed, the last one the rhyme. */
  function fromSteps(steps, n = 16) {
    const q = n / 4, last = steps[steps.length - 1];
    return Array.from({ length: n }, (_, k) => (k === last ? 'R' : !steps.includes(k) ? REST : k % q === 0 ? 'S' : 'w')).join('');
  }
  /** The shape cut into its beats: [{ a, z, shape }]. */
  function beats(shape) {
    const n = shape.length, q = Math.max(1, Math.round(n / 4));
    return [0, 1, 2, 3].map((b) => ({ a: b * q, z: Math.min(n, (b + 1) * q) - 1, shape: shape.slice(b * q, (b + 1) * q) }));
  }

  /**
   * A bar against its shape. null for an empty bar, else { fits, miss: [{ k, kind }], todo: [steps] }:
   * misses are what's written in the wrong place — 'weak' (a weak syllable on a stress slot),
   * 'rhyme' (on the rhyme slot), 'off' (a stressed syllable on a weak slot or a rest); todo, the
   * stress and rhyme slots not written yet (you can write the rhyme first, then fill).
   */
  function check(shape, cells, cls) {
    if (!cells.some((c) => (c || '').trim())) return null;
    const miss = [], todo = [];
    for (let k = 0; k < shape.length && k < cells.length; k++) {
      const c = shape[k], has = !!(cells[k] || '').trim(), st = cls[k] === 's1';
      if (strong(c)) { if (!has) todo.push(k); else if (!st) miss.push({ k, kind: c === 'R' ? 'rhyme' : 'weak' }); }
      else if (st) miss.push({ k, kind: 'off' });
    }
    return { fits: !miss.length && !todo.length, miss, todo };
  }

  /** A phrase as syllables with their stress: [{ t, s (1 stressed / 0), end (a word's last), fn (a little word) }]. */
  function pieces(text) {
    const out = [];
    FP.syl.analyzeLine(String(text || '')).tokens.forEach((tok) => {
      if (!tok.word) { const m = tok.text.match(/^[^\s]+/); if (m && out.length) out[out.length - 1].t += m[0]; return; } // punctuation hugs the word before
      const syls = tok.syls[0] && tok.syls[0].num ? [{ t: tok.text, s: 1 }] : tok.syls;
      syls.forEach((s, j) => out.push({ t: s.t, s: s.s === 1 ? 1 : 0, end: j === syls.length - 1, fn: syls.length === 1 && s.s !== 1 }));
    });
    return out;
  }
  /** A phrase's stress pattern: "forgetting sleep" → "wSwS". */
  const phraseShape = (text) => pieces(text).map((p) => (p.s ? 'S' : 'w')).join('');

  /**
   * Fit a phrase onto a slot's shape (a beat, or a whole bar): every stressed slot gets a stressed
   * syllable, weak syllables only go on weak slots (which may stay empty), nothing on a rest. Its
   * syllables' steps within the slot, or null if it can't fit.
   */
  function fit(text, slot) {
    const P = pieces(text), pos = [];
    for (let k = 0; k < slot.length; k++) if (slot[k] !== REST) pos.push(k);
    if (!P.length) return null;
    const memo = new Map();
    const go = (i, j) => {
      if (i === P.length) return pos.slice(j).every((k) => slot[k] === 'w') ? [] : null;
      if (j === pos.length) return null;
      const key = i * 64 + j;
      if (memo.has(key)) return memo.get(key);
      const c = slot[pos[j]], s = P[i].s;
      let res = null;
      if (strong(c)) { if (s) { const r = go(i + 1, j + 1); if (r) res = [pos[j], ...r]; } }
      else {
        if (!s) { const r = go(i + 1, j + 1); if (r) res = [pos[j], ...r]; }
        if (!res) res = go(i, j + 1); // a weak slot can stay empty
      }
      memo.set(key, res);
      return res;
    };
    return go(0, 0);
  }
  /** Step texts for a phrase put on steps (within a slot of n steps): a word carrying on gets its "-". */
  function place(text, steps, n) {
    const P = pieces(text), out = new Array(n).fill('');
    P.forEach((p, i) => {
      const k = steps[Math.min(i, steps.length - 1)], t = p.t + (p.end ? '' : '-');
      out[k] = !out[k] ? t : out[k].endsWith('-') ? out[k].slice(0, -1) + t : `${out[k]} ${t}`; // more syllables than steps: they share the last
    });
    return out;
  }
  /**
   * What the rhyme slot wants: its stressed syllable and the weak ones straight after it, up to a
   * rest ("R w ·" → a word stressed on its first of two syllables: "S w").
   */
  function rhymeWants(shape) {
    const r = shape.indexOf('R');
    if (r < 0) return null;
    let z = r;
    while (z + 1 < shape.length && shape[z + 1] === 'w') z++;
    return { k: r, z, pattern: 'S' + 'w'.repeat(z - r) };
  }
  /** Does a word's stress pattern fit a wanted one ("S", "Sw")? */
  const wordFits = (word, pattern) => phraseShape(word) === pattern;

  /**
   * A phrase from each beat of a written bar, with that beat's shape — the pieces a template's
   * slots can take. Beats that start or end in the middle of a word are left out.
   */
  function beatPhrases(cells, cls) {
    const out = [];
    const n = cells.length, q = Math.max(1, Math.round(n / 4));
    for (let b = 0; b < 4; b++) {
      const a = b * q, z = Math.min(n, a + q) - 1;
      let prev = a - 1;
      while (prev >= 0 && !(cells[prev] || '').trim()) prev--;
      if (prev >= 0 && /\S-$/.test(cells[prev].trim())) continue; // a word carried in from the beat before
      const ks = [];
      for (let k = a; k <= z; k++) if ((cells[k] || '').trim()) ks.push(k);
      if (!ks.length || /\S-$/.test(cells[ks[ks.length - 1]].trim())) continue; // carries on into the next beat
      let text = '';
      ks.forEach((k, i) => { const t = cells[k].trim(); text += t.endsWith('-') ? t.slice(0, -1) : t + (i < ks.length - 1 ? ' ' : ''); });
      const shape = cells.slice(a, z + 1).map((c, i) => (!(c || '').trim() ? REST : cls[a + i] === 's1' ? 'S' : 'w')).join('');
      out.push({ text: text.trim(), shape, beat: b });
    }
    return out;
  }

  /** Other shapes for the next block of bars: the same rhyme spot, a different ride. */
  function variations(shape) {
    const n = shape.length, q = n / 4, out = [], seen = new Set([shape]);
    const add = (name, note, s) => { if (s && !seen.has(s) && s.includes('R')) { seen.add(s); out.push({ name, note, shape: s }); } };
    // a stress on a beat start pushed one step late
    for (let b = 0; b < 3; b++) {
      const k = b * q;
      if (shape[k] === 'S' && shape[k + 1] !== 'R') { const a = shape.split(''); a[k] = shape[k + 1] === REST ? REST : 'w'; a[k + 1] = 'S'; add(`Late on beat ${b + 1}`, 'One stress pushed a step behind the beat', a.join('')); break; }
    }
    // busier: the rests before the rhyme filled with weak syllables
    const r = shape.indexOf('R');
    add('Busier', 'The rests before the rhyme filled in', shape.split('').map((c, k) => (c === REST && k < r ? 'w' : c)).join(''));
    // sparser: weak syllables right before a rest dropped, for a breath
    add('More air', 'A weak syllable before each rest left out', shape.split('').map((c, k) => (c === 'w' && shape[k + 1] === REST ? REST : c)).join(''));
    return out;
  }

  /** Templates to start from. */
  const STARTERS = [
    { id: 't-land', name: 'Pickup and land', note: 'For-GET-ting · SLEEP, I STAY · UP till it’s · DAWN', shape: 'wSw·SwS·Sww·R···' },
    { id: 't-beat', name: 'On the beat', note: 'Four heavy words, square on the beat', shape: 'S···S···S···R···' },
    { id: 't-talk', name: 'Talking', note: 'Weak, strong, all the way to the rhyme', shape: 'wSwSwSwSwSwSwR··' },
    { id: 't-sync', name: 'Syncopated', note: 'Stresses pushed off the beat', shape: 'S·wSw·S·S·wSw·R·' },
    { id: 't-lazy', name: 'Laid back', note: 'Late on every beat, relaxed', shape: '··Sw··Sw··Sw··R·' },
    { id: 't-trip', name: 'Triplet roll', note: 'Strong, weak, weak — rolling threes', shape: 'SwwSwwSwwR··' },
  ];
  /** Little words for weak slots. */
  const SMALL = ['the', 'I', 'to', 'it’s', 'a', 'in', 'my', 'and', 'on', 'we', 'you', 'at', 'for', 'with'];

  FP.tpl = { REST, norm, pretty, wordsOf, lastWord, rhymeStep, fromBar, fromSteps, beats, check, pieces, phraseShape, fit, place, rhymeWants, wordFits, beatPhrases, variations, STARTERS, SMALL };
})();
