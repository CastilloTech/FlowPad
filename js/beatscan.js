/* LosSoulx FlowPad — a beat in the library, looked at closely: what its file name says, its key,
 * swing, open hats, rolls and 808s, the feel of its drums, where it changes (suggested cuts), which
 * parts sound alike, laying a section template over it, separating its drums from the rest — and
 * scoring the guesses against what you corrected. Plain data in, data out: it runs in the worker,
 * on the page, and under the unit tests.
 */
(() => {
  'use strict';
  const FP = (globalThis.FP = globalThis.FP || {});
  const monoOf = (chans) => { if (chans.length < 2) return chans[0]; const m = new Float32Array(chans[0].length); for (let i = 0; i < m.length; i++) m[i] = (chans[0][i] + chans[1][i]) / 2; return m; };
  /** Down to about 22 kHz (every other sample, lightly smoothed): plenty for drums and notes. */
  function half(x, rate) {
    if (rate <= 32000) return { x, rate };
    const h = new Float32Array(x.length >> 1), last = x.length - 1;
    for (let i = 0; i < h.length; i++) { const j = 2 * i; h[i] = 0.25 * x[j > 0 ? j - 1 : 0] + 0.5 * x[j] + 0.25 * x[j < last ? j + 1 : last]; }
    return { x: h, rate: rate / 2 };
  }
  const median = (a) => { if (!a.length) return 0; const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };

  // =====================================================================
  // THE FILE NAME — "Dark Type Beat 140bpm Cmin (prod. Someone)"
  // =====================================================================
  const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  /** Title, BPM, key and producer from a beat's file name (each null when it doesn't say). */
  function parseName(raw) {
    let s = String(raw || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ');
    let bpm = null, key = null, producer = null;
    const b = s.match(/(\d{2,3}(?:\.\d)?)\s*bpm/i) || s.match(/bpm\s*(\d{2,3}(?:\.\d)?)/i);
    if (b && +b[1] >= 50 && +b[1] <= 220) { bpm = +b[1]; s = s.replace(b[0], ' '); }
    const p = s.match(/[([]?\s*\b(?:prod(?:uced)?\.?(?:\s*by)?|p\/)\s*[:.]?\s*([^)\]|–—-]+?)\s*(?:[)\]]|$|\s[|–—-]\s)/i);
    if (p && p[1].trim()) { producer = p[1].trim(); s = s.replace(p[0], ' '); }
    // a key needs a minor / major word after it ("Cmin", "F# minor", "Ab maj") or "key" before it — a
    // lone capital letter is just a word
    const k = s.match(/(^|[\s\-(\[|,])([A-G])\s?(#|♯|b|♭)?\s?(minor|Minor|MINOR|major|Major|MAJOR|min|Min|MIN|maj|Maj|MAJ|m)(?=$|[\s\-)\]|,.])/)
      || s.match(/\bkey\s*(?:of\s*)?:?\s*([A-G])(#|♯|b|♭)?\s*(minor|major|min|maj|m)?\b/i);
    if (k) {
      const off = k.length === 5 ? 1 : 0, letter = k[1 + off], acc = (k[2 + off] || '').replace('♯', '#').replace('♭', 'b'), q = (k[3 + off] || '').toLowerCase();
      const pc = NOTE[letter + acc] ?? NOTE[letter];
      if (pc != null) { key = `${NAMES[pc]} ${/^maj/.test(q) ? 'major' : q ? 'minor' : 'major'}`; s = s.replace(k[0].slice(off ? k[1].length : 0), ' '); }
    }
    s = s.replace(/[[(]\s*(free|free for profit|ffp)\s*[\])]/ig, ' ').replace(/^\s*free\s*[-–|]\s*/i, '').replace(/[[(]\s*[\])]/g, ' ');
    const title = s.replace(/\s*[|–—-]\s*(?=[|–—-]|$)/g, ' ').replace(/^[\s|–—-]+|[\s|–—-]+$/g, '').replace(/\s{2,}/g, ' ').trim();
    return { title: title || null, bpm, key, producer };
  }

  // =====================================================================
  // LISTENING CLOSELY — key, per-bar colour, swing, open hats, rolls, 808s
  // =====================================================================
  // Krumhansl–Kessler key profiles
  const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  const corr = (a, b) => {
    const ma = a.reduce((t, v) => t + v, 0) / a.length, mb = b.reduce((t, v) => t + v, 0) / b.length;
    let n = 0, da = 0, db = 0;
    for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
    return da && db ? n / Math.sqrt(da * db) : 0;
  };
  /** The key whose profile best matches a 12-note chroma: { key: 'A minor', conf: 0–1 }. */
  function keyOf(chroma) {
    const all = [];
    for (let r = 0; r < 12; r++) {
      const rot = (prof) => prof.map((_, i) => prof[(i - r + 12) % 12]);
      all.push({ key: `${NAMES[r]} major`, c: corr(chroma, rot(MAJ)) }, { key: `${NAMES[r]} minor`, c: corr(chroma, rot(MIN)) });
    }
    all.sort((a, b) => b.c - a.c);
    // the relative major / minor share every note: the runner-up that isn't it decides how sure
    const rel = (k) => { const [n, q] = k.split(' '), pc = NAMES.indexOf(n); return q === 'minor' ? `${NAMES[(pc + 3) % 12]} major` : `${NAMES[(pc + 9) % 12]} minor`; };
    const second = all.find((x, i) => i > 0 && x.key !== rel(all[0].key)) || all[1];
    return { key: all[0].c > 0.3 ? all[0].key : null, conf: Math.max(0, Math.min(1, Math.round((all[0].c - second.c) * 500) / 100)) };
  }

  /** The level of a band over time, in dB, every `w` samples. */
  function envDb(y, w) {
    const n = Math.floor(y.length / w), e = new Float32Array(n);
    for (let j = 0; j < n; j++) { let s = 0; for (let i = j * w, z = i + w; i < z; i++) s += y[i] * y[i]; e[j] = 10 * Math.log10(s / w + 1e-10); }
    return e;
  }

  /**
   * A beat's colour and groove, given its tempo, bar 1, length and drums (from js/structure.js):
   * - key (and how sure), from the notes held across the whole beat
   * - feat: per bar, 12 note strengths, 6 band levels and the overall level — for suggested cuts
   *   and look-alike parts
   * - swing: where the off-beat hats land, 50 (straight) to 75 (heavy) — null with no hats to tell
   * - open: per bar, which hat hits ring on (open hats), as 16 characters
   * - rolls: per bar, how many hat hits fall between the 16ths (32nds, triplet rolls)
   * - has808: the kick rings on as a long, low note
   */
  function scan({ chans, rate: rate0, bpm, offset, bars, hits = null }) {
    const { x, rate } = half(monoOf(chans), rate0);
    const fft = FP.mix.makeFft(4096), N = 4096, re = new Float64Array(N), im = new Float64Array(N), win = new Float64Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    const barLen = (240 / bpm) * rate, start = Math.round(offset * rate);
    // which pitch class each FFT bin belongs to (notes from ~65 Hz to ~2 kHz), and the band edges
    const pcOf = new Int8Array(N / 2).fill(-1), bandOf = new Int8Array(N / 2).fill(-1);
    const EDGES = [40, 100, 250, 800, 2500, 6000, rate / 2];
    for (let k = 1; k < N / 2; k++) {
      const hz = (k * rate) / N;
      if (hz >= 65 && hz <= 2100) pcOf[k] = ((Math.round(12 * Math.log2(hz / 440)) + 69) % 12 + 12) % 12;
      for (let b = 0; b < 6; b++) if (hz >= EDGES[b] && hz < EDGES[b + 1]) bandOf[k] = b;
    }
    const total = new Float64Array(12), feat = [];
    for (let b = 0; b < bars; b++) {
      const chroma = new Float64Array(12), band = new Float64Array(6);
      let frames = 0, lvl = 0;
      // four looks a bar, one on each beat (a little after, past the drum's attack)
      for (let q = 0; q < 4; q++) {
        const a = Math.round(start + b * barLen + (q + 0.15) * (barLen / 4));
        if (a + N > x.length) break;
        for (let i = 0; i < N; i++) { re[i] = x[a + i] * win[i]; im[i] = 0; }
        fft(re, im);
        let e = 0;
        for (let k = 1; k < N / 2; k++) {
          const p = re[k] * re[k] + im[k] * im[k];
          e += p;
          if (pcOf[k] >= 0) chroma[pcOf[k]] += Math.sqrt(p);
          if (bandOf[k] >= 0) band[bandOf[k]] += p;
        }
        lvl += e;
        frames++;
      }
      if (!frames) { feat.push(null); continue; }
      const cs = chroma.reduce((t, v) => t + v, 0) || 1;
      for (let i = 0; i < 12; i++) total[i] += chroma[i];
      feat.push([
        ...[...chroma].map((v) => Math.round((v / cs) * 1000) / 1000),
        ...[...band].map((v) => Math.round(10 * Math.log10(v / frames + 1e-12) * 10) / 10),
        Math.round(10 * Math.log10(lvl / frames + 1e-12) * 10) / 10,
      ]);
    }
    const key = keyOf([...total]);

    // the top end, finely: swing, open hats and rolls; the low end: 808s
    const { rbj, biquad } = FP.mix;
    const twice = (type, hz) => { const c = rbj(type, hz, rate, 0.707), y = biquad(x, c); return biquad(y, c, y); };
    const w = Math.max(16, Math.round(rate / 500)); // 2 ms
    const hiE = envDb(twice('high', 6500), w), loE = envDb(twice('low', 100), w);
    const step = (60 / bpm / 4) * (rate / w), s0 = start / w;
    const at = (e, f) => e[Math.max(0, Math.min(e.length - 1, Math.round(f)))];
    const rise = (e, f) => { const i = Math.round(f); return Math.max(0, Math.max(at(e, i), at(e, i + 1), at(e, i + 2)) - Math.min(at(e, i - 3), at(e, i - 2))); };
    const top = hiE.reduce((m, v) => Math.max(m, v), -200);

    // swing: in each 8th, where the hit between its two 16ths lands (the strongest jump from 35% to
    // 85% of the way through) — straight is halfway; only 8ths with a clear hit there count
    const pos = [];
    const lookSwing = (unit) => {
      for (let f = s0; f + unit < hiE.length && pos.length < 2000; f += unit) {
        let best = 0, bi = -1;
        for (let g = Math.round(f + 0.35 * unit); g <= Math.round(f + 0.85 * unit); g++) { const r = rise(hiE, g); if (r > best) { best = r; bi = g; } }
        if (best >= 6 && at(hiE, bi + 2) > top - 40) pos.push((bi - f) / unit);
      }
    };
    lookSwing(2 * step); // 16th hats: swing between 16ths
    let swing = null;
    if (pos.length < 24) { pos.length = 0; lookSwing(4 * step); } // hats on 8ths: swing between 8ths
    if (pos.length >= 24) swing = Math.round(Math.max(50, Math.min(75, median(pos) * 100)));

    // open hats: a hat that's still ringing (within 15 dB of its hit; a closed one is 30+ down) 60% of a step later; rolls: hits
    // between the 16ths, as strong as the beat's usual hat hits
    const open = [], rolls = [];
    const hatRises = [];
    for (let b = 0; b < bars; b++) for (let k = 0; k < 16; k++) hatRises.push(rise(hiE, s0 + (b * 16 + k) * step));
    const usualHat = Math.max(4, 0.6 * median(hatRises.filter((r) => r >= 3)));
    for (let b = 0; b < bars; b++) {
      const hat = (hits && hits[b] && hits[b].hat) || '';
      let o = '', n = 0;
      for (let k = 0; k < 16; k++) {
        const f = s0 + (b * 16 + k) * step;
        const peak = Math.max(at(hiE, f), at(hiE, f + 1), at(hiE, f + 2));
        // a hat hit here (read in the drums, or a clear jump) still ringing, with no new hit in between
        let later = 0;
        for (let g = Math.round(f + 0.25 * step); g <= Math.round(f + 0.75 * step); g++) later = Math.max(later, rise(hiE, g));
        const hitHere = hat[k] === '1' || rise(hiE, f) >= usualHat;
        o += hitHere && later < 0.5 * usualHat && at(hiE, f + 0.6 * step) > peak - 15 && at(hiE, f + 0.6 * step) > top - 30 ? '1' : '0';
        // between this 16th and the next: a 32nd, or a triplet's middle hits
        for (const frac of [0.5, 0.333, 0.667]) {
          if (rise(hiE, f + frac * step) >= usualHat && rise(hiE, f + frac * step) > 0.5 * Math.max(rise(hiE, f), rise(hiE, f + step))) { n++; break; }
        }
      }
      open.push(o);
      rolls.push(n);
    }

    // 808s: after each kick, how long the low end stays within 12 dB of where it hit
    const rings = [];
    for (let b = 0; b < bars && rings.length < 200; b++) {
      const kick = (hits && hits[b] && hits[b].kick) || '';
      for (let k = 0; k < 16; k++) {
        if (kick[k] !== '1') continue;
        const f = Math.round(s0 + (b * 16 + k) * step), p = Math.max(at(loE, f), at(loE, f + 2), at(loE, f + 5));
        let g = f + 5;
        while (g < loE.length && g - f < 1.5 * (rate / w) && loE[g] > p - 12) g++;
        rings.push(((g - f) * w) / rate);
      }
    }
    const has808 = rings.length >= 4 && median(rings) >= 0.22;
    return { key: key.key, keyConf: key.conf, feat, swing, open, rolls, has808 };
  }

  // =====================================================================
  // THE FEEL — from where the drums land
  // =====================================================================
  /** Boom bap, Trap, Drill, Half-time, Bounce, Four on the floor, Lo-fi, Swing… or null (no drums to tell by, or no clear feel). */
  function feel({ hits, bpm, swing = null, has808 = false }) {
    if (!hits || !hits.length) return null;
    const withDrums = hits.filter((h) => /1/.test(h.kick || '') || /1/.test(h.snare || ''));
    if (withDrums.length < 2) return null;
    const share = (k, steps) => {
      let on = 0, all = 0;
      for (const h of withDrums) for (let s = 0; s < 16; s++) if ((h[k] || '')[s] === '1') { all++; if (steps.includes(s)) on++; }
      return all ? on / all : 0;
    };
    const kicks = withDrums.reduce((t, h) => t + [...(h.kick || '')].filter((c) => c === '1').length, 0) / withDrums.length;
    const four = share('kick', [0, 4, 8, 12]) > 0.85 && kicks >= 3.5;
    const back = share('snare', [4, 12]), mid = share('snare', [8]), late = share('snare', [13, 14, 15]);
    if (four && back < 0.6) return 'Four on the floor';
    if (mid > back && mid >= 0.35) {
      if (late >= 0.2 && bpm >= 125) return 'Drill';
      return bpm >= 120 ? 'Trap' : 'Half-time';
    }
    if (back >= 0.5) {
      if (bpm >= 120) return has808 ? 'Trap' : 'Uptempo';
      if (bpm < 76) return 'Lo-fi';
      if (bpm >= 100) return 'Bounce';
      return 'Boom bap';
    }
    return swing && swing >= 58 ? 'Swing' : null;
  }

  // =====================================================================
  // WHERE THE BEAT CHANGES — suggested cuts, look-alike parts, templates
  // =====================================================================
  /** Each bar as one list of numbers on a common scale: notes, bands, level, and its drums. */
  function barVectors({ feat, hits }) {
    const n = feat.length, dims = 19;
    const rows = feat.map((v) => v || new Array(dims).fill(0));
    // bands and level as how far from their usual (in about 6 dB steps); notes as they are, ×2
    const mean = new Array(dims).fill(0), sd = new Array(dims).fill(0);
    for (const v of rows) v.forEach((x, i) => { mean[i] += x / n; });
    for (const v of rows) v.forEach((x, i) => { sd[i] += (x - mean[i]) ** 2 / n; });
    return rows.map((v, b) => {
      const h = (hits && hits[b]) || {}, cnt = (k) => [...(h[k] || '')].filter((c) => c === '1').length;
      return [
        ...v.slice(0, 12).map((x) => 2 * x),
        ...v.slice(12).map((x, j) => (x - mean[12 + j]) / Math.max(6, Math.sqrt(sd[12 + j]))),
        Math.min(1, cnt('kick') / 3), Math.min(1, cnt('snare') / 2), Math.min(1, cnt('hat') / 8),
      ];
    });
  }
  const dist = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); };
  const meanOf = (vs) => { const m = new Array(vs[0].length).fill(0); for (const v of vs) v.forEach((x, i) => { m[i] += x / vs.length; }); return m; };

  /**
   * Where the beat most likely changes: bars where the two bars before sound unlike the two after
   * (the drums dropping out or coming back, the 808 coming in, the level jumping), favouring every
   * 4th and 8th bar, as beats are built. `bias` shifts every cut (learnt from your corrections).
   * Returns [{ bar, score 0–1 }], in order.
   */
  function cuts({ feat, hits, bias = 0 }) {
    const N = feat.length;
    if (N < 8) return [];
    const v = barVectors({ feat, hits });
    // the last bar, if it's the ring-out (much quieter than the rest), isn't a part of its own
    const nov = new Array(N).fill(0);
    for (let b = 2; b <= N - 2; b++) {
      const before = meanOf(v.slice(Math.max(0, b - 4), b)), after = meanOf(v.slice(b, Math.min(N, b + 4)));
      const near = dist(meanOf(v.slice(b - 2, b)), meanOf(v.slice(b, b + 2)));
      nov[b] = 0.6 * near + 0.4 * dist(before, after);
    }
    const sorted = [...nov.slice(2, N - 1)].sort((a, b) => a - b), med = sorted[Math.floor(sorted.length / 2)] || 0;
    const mad = median(sorted.map((x) => Math.abs(x - med))) || 0.05;
    const out = [];
    for (let b = 2; b <= N - 2; b++) {
      const grid = b % 8 === 0 ? 1.35 : b % 4 === 0 ? 1.15 : 0.7;
      const s = nov[b] * grid;
      // a peak: the most change within 2 bars either side
      const peak = nov.slice(Math.max(2, b - 2), Math.min(N - 1, b + 3)).every((x, i, arr) => x * ((Math.max(2, b - 2) + i) % 8 === 0 ? 1.35 : (Math.max(2, b - 2) + i) % 4 === 0 ? 1.15 : 0.7) <= s + 1e-9);
      if (peak && nov[b] > med + 3 * mad && nov[b] > 0.35) out.push({ bar: b, s });
    }
    const top = out.reduce((m, c) => Math.max(m, c.s), 0) || 1;
    return out.map((c) => ({ bar: Math.max(1, Math.min(N - 1, c.bar + bias)), score: Math.round((c.s / top) * 100) / 100 }))
      .filter((c, i, a) => i === 0 || c.bar !== a[i - 1].bar);
  }

  /**
   * Parts that sound like part `p` ({ from, to }), from `parts` (each { from, to }): those whose
   * notes, bands and drums are much closer to it than parts usually are to each other.
   */
  function lookAlikes({ feat, hits }, p, parts) {
    const v = barVectors({ feat, hits });
    const vec = (x) => meanOf(v.slice(x.from, Math.max(x.from + 1, x.to)));
    const others = parts.filter((x) => x.from !== p.from || x.to !== p.to);
    if (!others.length) return [];
    const ref = vec(p), ds = others.map((x) => dist(ref, vec(x)));
    const pair = [];
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) pair.push(dist(vec(parts[i]), vec(parts[j])));
    const usual = median(pair) || 1;
    return others.filter((x, i) => ds[i] < 0.55 * usual && ds[i] < 1.2 && Math.abs((x.to - x.from) - (p.to - p.from)) <= Math.max(2, 0.5 * (p.to - p.from)));
  }

  const TEMPLATES = [
    { id: 'radio', name: 'Intro · Hook · Verse · Hook · Verse · Hook · Outro', parts: [['Intro', 4], ['Hook', 8], ['Verse', 16], ['Hook', 8], ['Verse', 16], ['Hook', 8], ['Outro', 4]] },
    { id: 'hookfirst', name: 'Hook · Verse · Hook · Verse · Hook', parts: [['Hook', 8], ['Verse', 16], ['Hook', 8], ['Verse', 16], ['Hook', 8]] },
    { id: 'classic', name: 'Intro 8 · Verse · Hook · Verse · Hook · Outro 8', parts: [['Intro', 8], ['Verse', 16], ['Hook', 8], ['Verse', 16], ['Hook', 8], ['Outro', 8]] },
    { id: 'bridge', name: 'Intro · Verse · Hook · Bridge · Hook', parts: [['Intro', 4], ['Verse', 16], ['Hook', 8], ['Bridge', 8], ['Hook', 8]] },
    { id: 'verses', name: 'Three verses (a freestyle)', parts: [['Verse', 16], ['Verse', 16], ['Verse', 16]] },
  ];
  /**
   * A template's sections laid over a beat of N bars: each change snapped to a suggested cut within
   * 3 bars when there is one; the last section runs to the end (sections past the end are dropped).
   * Returns [{ name, bars }].
   */
  function fitTemplate(parts, cutList, N) {
    const bars = cutList.map((c) => c.bar), out = [];
    let at = 0;
    for (let i = 0; i < parts.length && at < N; i++) {
      const [name, n] = parts[i];
      let end = Math.min(N, at + n);
      if (i === parts.length - 1) end = N;
      else {
        const near = bars.filter((b) => b > at && Math.abs(b - end) <= 3).sort((a, b) => Math.abs(a - end) - Math.abs(b - end))[0];
        if (near != null) end = near;
      }
      if (end <= at) continue;
      out.push({ name, bars: end - at });
      at = end;
    }
    if (at < N && out.length) out[out.length - 1].bars += N - at;
    return out;
  }

  // =====================================================================
  // DRUMS ON THEIR OWN — harmonic / percussive separation (no model: the drums are what's short in
  // time and wide in pitch, the rest what's long in time and narrow in pitch)
  // =====================================================================
  /** Median of `n` numbers from `buf` (a scratch array): quickselect. */
  function med(buf, n) {
    const k = n >> 1;
    let lo = 0, hi = n - 1;
    while (lo < hi) {
      const p = buf[(lo + hi) >> 1];
      let i = lo, j = hi;
      while (i <= j) { while (buf[i] < p) i++; while (buf[j] > p) j--; if (i <= j) { const t = buf[i]; buf[i] = buf[j]; buf[j] = t; i++; j--; } }
      if (k <= j) hi = j; else if (k >= i) lo = i; else break;
    }
    return buf[k];
  }
  /** Just the drums of a beat (one channel, about 22 kHz): returns { x, rate }. */
  function percussive(chans, rate0) {
    const { x, rate } = half(monoOf(chans), rate0);
    const N = 1024, H = 256, B = N / 2 + 1, F = Math.max(1, Math.floor((x.length - N) / H) + 1);
    const fft = FP.mix.makeFft(N), win = new Float64Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
    const mag = new Float32Array(F * B), reS = new Float32Array(F * B), imS = new Float32Array(F * B);
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let f = 0; f < F; f++) {
      for (let i = 0; i < N; i++) { re[i] = (x[f * H + i] || 0) * win[i]; im[i] = 0; }
      fft(re, im);
      for (let k = 0; k < B; k++) { const j = f * B + k; reS[j] = re[k]; imS[j] = im[k]; mag[j] = Math.hypot(re[k], im[k]); }
    }
    const TH = 17, TF = 17, buf = new Float32Array(Math.max(TH, TF));
    const out = new Float32Array(x.length), norm = new Float32Array(x.length);
    for (let f = 0; f < F; f++) {
      for (let k = 0; k < B; k++) {
        let n = 0;
        for (let g = f - (TH >> 1); g <= f + (TH >> 1); g++) if (g >= 0 && g < F) buf[n++] = mag[g * B + k];
        const h = med(buf, n);
        n = 0;
        for (let q = k - (TF >> 1); q <= k + (TF >> 1); q++) if (q >= 0 && q < B) buf[n++] = mag[f * B + q];
        const p = med(buf, n), m = (p * p) / (p * p + h * h + 1e-12), j = f * B + k;
        re[k] = reS[j] * m; im[k] = imS[j] * m;
        if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; }
      }
      fft(re, im, true);
      for (let i = 0; i < N; i++) { const t = f * H + i; if (t < out.length) { out[t] += re[i] * win[i]; norm[t] += win[i] * win[i]; } }
    }
    for (let i = 0; i < out.length; i++) if (norm[i] > 1e-6) out[i] /= norm[i];
    return { x: out, rate };
  }
  /** The drums read from the separated drums (the outline still from the whole beat). */
  function drumsHQ(args) {
    const p = percussive(args.chans, args.rate);
    const full = FP.structure.drums(args);
    const sep = FP.structure.drums({ ...args, chans: [p.x], rate: p.rate });
    return { hits: sep.hits, wave: full.wave };
  }

  // =====================================================================
  // HOW GOOD THE GUESSES WERE — against what you corrected
  // =====================================================================
  /** A tempo guess against the one you settled on: exact (within 1.5%), double, half, or other. */
  function tempoVerdict(guess, final) {
    if (!guess || !final) return null;
    const r = guess / final, near = (x) => Math.abs(r - x) / x <= 0.015;
    return near(1) ? 'exact' : near(2) ? 'double' : near(0.5) ? 'half' : near(1.5) || near(2 / 3) ? 'third' : 'other';
  }
  /** Hits in a guessed pattern against your fixed one ({ kick, snare, hat } of 16 0/1): found, extra, missed. */
  function drumScore(guess, fixed) {
    let tp = 0, fp = 0, fn = 0;
    for (const k of ['kick', 'snare', 'hat']) for (let s = 0; s < 16; s++) {
      const g = +!!(guess[k] || [])[s], f = +!!(fixed[k] || [])[s];
      if (g && f) tp++; else if (g) fp++; else if (f) fn++;
    }
    return { tp, fp, fn };
  }
  /** Suggested cuts against the cuts you kept: how many of yours were suggested (within a bar), and the usual offset. */
  function cutScore(suggested, kept) {
    let hit = 0;
    const offs = [];
    for (const b of kept) {
      const near = suggested.map((s) => s - b).sort((p, q) => Math.abs(p) - Math.abs(q))[0];
      if (near != null && Math.abs(near) <= 1) hit++;
      if (near != null && Math.abs(near) <= 3) offs.push(0 - near || 0);
    }
    return { kept: kept.length, found: hit, offs };
  }

  FP.beatscan = { parseName, scan, keyOf, feel, cuts, lookAlikes, TEMPLATES, fitTemplate, percussive, drumsHQ, tempoVerdict, drumScore, cutScore };
})();
