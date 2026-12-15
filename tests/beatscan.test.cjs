const test = require('node:test');
const assert = require('node:assert/strict');
const { structure: ST, beatscan: BS } = require('./setup.cjs');
const { makeSong, makeLoopBeat } = require('./fixtures/song.cjs');

const SONG = [['intro', 4], ['verse', 16], ['hook', 8], ['verse', 16], ['hook', 8]];
const read = (s) => {
  const d = ST.drums({ chans: s.chans, rate: s.rate, bpm: s.bpm, offset: s.start, bars: s.bars });
  const sc = BS.scan({ chans: s.chans, rate: s.rate, bpm: s.bpm, offset: s.start, bars: s.bars, hits: d.hits });
  return { d, sc };
};

/**
 * A groove to test the fine details on: kicks as long 808s (or short), hats on every 16th with the
 * off ones pushed late by `swing` (50 = straight), an open hat on step 14 and a 32nd-note roll in
 * every 4th bar.
 */
function groove({ bpm = 92, bars = 8, swing = 62, long808 = true, rate = 22050 }) {
  const bar = 240 / bpm, step = bar / 16, n = Math.ceil((bars * bar + 1) * rate), x = new Float32Array(n);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const add = (t0, dur, f) => { const a = Math.floor(t0 * rate), z = Math.min(n, Math.floor((t0 + dur) * rate)); for (let i = a; i < z; i++) x[i] += f((i - a) / rate); };
  let hp = 0;
  const hat = (t, dec) => add(t, dec * 6, (u) => { const v = rnd() * 2 - 1, d = v - hp; hp = v; return 0.12 * Math.exp(-u / dec) * d; });
  for (let b = 0; b < bars; b++) {
    const t = b * bar;
    for (const s of [0, 10]) add(t + s * step, long808 ? 0.9 : 0.25, (u) => 0.7 * Math.exp(-u / (long808 ? 0.5 : 0.05)) * Math.sin(2 * Math.PI * (48 * u + 30 * 0.03 * (1 - Math.exp(-u / 0.03)))));
    for (const s of [4, 12]) add(t + s * step, 0.2, (u) => Math.exp(-u / 0.05) * (0.4 * (rnd() * 2 - 1) + 0.2 * Math.sin(2 * Math.PI * 190 * u)));
    for (let s = 0; s < 16; s++) {
      if (s === 14) { hat(t + s * step, 0.09); continue; } // open
      const roll = b % 4 === 3 && s >= 8 && s < 12;
      const late = s % 2 && !roll ? ((swing - 50) / 50) * step : 0; // a roll runs straight
      hat(t + s * step + late, 0.012);
      if (roll) hat(t + (s + 0.5) * step, 0.01); // 32nds
    }
  }
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < n; i++) x[i] *= 0.8 / peak;
  return { chans: [x], rate, bpm, start: 0, bars };
}

test('file names: title, BPM, key and producer', () => {
  assert.deepEqual(BS.parseName('Dark Type Beat 140bpm Cmin (prod. Someone).mp3'), { title: 'Dark Type Beat', bpm: 140, key: 'C minor', producer: 'Someone' });
  assert.deepEqual(BS.parseName('[FREE] Night Drive | F# minor | 92 BPM.wav'), { title: 'Night Drive', bpm: 92, key: 'F# minor', producer: null });
  assert.deepEqual(BS.parseName('Ab Maj 130 bpm - Prod by K.wav'), { title: null, bpm: 130, key: 'Ab major', producer: 'K' });
  // a capital letter on its own is a word, not a key
  assert.deepEqual(BS.parseName('A Long Way Home.mp3'), { title: 'A Long Way Home', bpm: null, key: null, producer: null });
});

test('tempo: how sure, and the runners-up', () => {
  const s = makeSong({ bpm: 90, style: 'boombap', lead: 1.3, seed: 3, sections: SONG });
  const r = ST.tempo(s.chans, s.rate);
  assert.equal(r.bpm, 90);
  assert.ok(r.conf > 0.1 && r.conf <= 1, `conf ${r.conf}`);
  assert.ok(r.alts.every((t) => Math.abs(t - 45) > 2 && Math.abs(t - 180) > 4), 'half and double aren’t runners-up');
  assert.deepEqual(ST.tempo(s.chans, s.rate, { bpm: 90 }).conf, 1, 'a tempo from the file name is taken as given');
});

test('scan: the key of a song in A minor, and a straight beat has no swing', () => {
  const { sc } = read(makeSong({ bpm: 90, style: 'boombap', lead: 0.5, seed: 3, sections: SONG }));
  assert.equal(sc.key, 'A minor');
  assert.equal(sc.feat.length, 52);
  assert.equal(sc.feat[10].length, 19);
  assert.ok(sc.swing == null || sc.swing <= 53, `swing ${sc.swing}`);
});

test('scan: swing, open hats, rolls and 808s', () => {
  const s = groove({ swing: 62 });
  const { d, sc } = read(s);
  assert.ok(Math.abs(sc.swing - 62) <= 3, `swing ${sc.swing}`);
  assert.ok(sc.has808, 'long kicks are 808s');
  assert.ok(sc.open.filter((o) => o[14] === '1').length >= 6, `open hats ${JSON.stringify(sc.open)}`);
  assert.ok(sc.open.every((o) => [...o].every((c, i) => i === 14 || c === '0')), 'only the ringing one is open');
  assert.ok(sc.rolls[3] >= 3 && sc.rolls[7] >= 3, `rolls ${sc.rolls}`);
  assert.ok(sc.rolls[1] === 0 && sc.rolls[5] === 0, `no rolls elsewhere ${sc.rolls}`);
  assert.equal(d.hits[2].snare, '0000100000001000');
  const short = read(groove({ swing: 50, long808: false }));
  assert.ok(!short.sc.has808, 'short kicks aren’t');
  assert.ok(short.sc.swing <= 53, `straight ${short.sc.swing}`);
});

test('feel: boom bap, trap, drill, four on the floor', () => {
  const bar = (kick, snare, hat = '1010101010101010') => ({ kick, snare, hat });
  const many = (b) => new Array(8).fill(b);
  assert.equal(BS.feel({ hits: many(bar('1000000100100000', '0000100000001000')), bpm: 90 }), 'Boom bap');
  assert.equal(BS.feel({ hits: many(bar('1001000000100000', '0000000010000000', '1'.repeat(16))), bpm: 140 }), 'Trap');
  assert.equal(BS.feel({ hits: many(bar('1000001000100000', '0000000010000010')), bpm: 142 }), 'Drill');
  assert.equal(BS.feel({ hits: many(bar('1000100010001000', '0000000000000000')), bpm: 124 }), 'Four on the floor');
  assert.equal(BS.feel({ hits: many(bar('0'.repeat(16), '0'.repeat(16))), bpm: 90 }), null, 'no drums: no feel');
});

test('cuts: where a song changes, on its section lines', () => {
  const { d, sc } = read(makeSong({ bpm: 90, style: 'boombap', lead: 1.3, seed: 3, sections: SONG }));
  assert.deepEqual(BS.cuts({ feat: sc.feat, hits: d.hits }).map((c) => c.bar), [4, 20, 28, 44]);
  // and a loop-based type beat that only changes what plays
  const l = makeLoopBeat({ bpm: 135, seed: 4, sections: [['bare', 8], ['full', 16], ['lift', 16], ['full', 16]] });
  const r = read(l);
  assert.deepEqual(BS.cuts({ feat: r.sc.feat, hits: r.d.hits }).map((c) => c.bar), [8, 24, 40]);
  // learnt from your corrections: every cut a bar later
  assert.deepEqual(BS.cuts({ feat: r.sc.feat, hits: r.d.hits, bias: 1 }).map((c) => c.bar), [9, 25, 41]);
});

test('look-alikes: the hooks sound like each other, the verses like each other', () => {
  const { d, sc } = read(makeSong({ bpm: 90, style: 'boombap', lead: 1.3, seed: 3, sections: SONG }));
  const parts = [{ from: 0, to: 4 }, { from: 4, to: 20 }, { from: 20, to: 28 }, { from: 28, to: 44 }, { from: 44, to: 52 }];
  assert.deepEqual(BS.lookAlikes({ feat: sc.feat, hits: d.hits }, parts[2], parts), [parts[4]]);
  assert.deepEqual(BS.lookAlikes({ feat: sc.feat, hits: d.hits }, parts[1], parts), [parts[3]]);
});

test('templates: sections snapped to the suggested cuts, the last to the end', () => {
  const t = BS.TEMPLATES.find((x) => x.id === 'radio');
  const cuts = [3, 13, 21, 38, 46].map((bar) => ({ bar, score: 1 }));
  assert.deepEqual(BS.fitTemplate(t.parts, cuts, 52), [
    { name: 'Intro', bars: 3 }, { name: 'Hook', bars: 10 }, { name: 'Verse', bars: 16 }, { name: 'Hook', bars: 9 }, { name: 'Verse', bars: 14 },
  ]);
  // nothing near: the template as it is; a short beat drops what doesn't fit
  assert.deepEqual(BS.fitTemplate([['Hook', 8], ['Verse', 16], ['Hook', 8]], [], 40), [{ name: 'Hook', bars: 8 }, { name: 'Verse', bars: 16 }, { name: 'Hook', bars: 16 }]);
  assert.deepEqual(BS.fitTemplate([['Hook', 8], ['Verse', 16], ['Hook', 8]], [], 20), [{ name: 'Hook', bars: 8 }, { name: 'Verse', bars: 12 }]);
  assert.deepEqual(BS.fitTemplate([['Intro', 4], ['Verse', 16], ['Hook', 8]], [{ bar: 5 }, { bar: 19 }], 30), [{ name: 'Intro', bars: 5 }, { name: 'Verse', bars: 14 }, { name: 'Hook', bars: 11 }]);
});

test('drums on their own: separating them keeps every hit, and the intro stays empty', () => {
  const s = makeSong({ bpm: 90, style: 'boombap', lead: 0.5, sections: [['intro', 4], ['verse', 8], ['hook', 4]], seed: 11 });
  const r = BS.drumsHQ({ chans: s.chans, rate: s.rate, bpm: 90, offset: s.start, bars: s.bars });
  assert.equal(r.wave.length, 64);
  assert.deepEqual(r.hits[1], { kick: '0'.repeat(16), snare: '0'.repeat(16), hat: '0'.repeat(16) });
  for (const b of [5, 9, 13]) {
    assert.equal(r.hits[b].kick, '1000000100100000', `bar ${b + 1} kick`);
    assert.equal(r.hits[b].snare, '0000100000001000', `bar ${b + 1} snare`);
  }
});

test('scoring the guesses: tempo, drums and cuts', () => {
  assert.equal(BS.tempoVerdict(140, 140.5), 'exact');
  assert.equal(BS.tempoVerdict(70, 140), 'half');
  assert.equal(BS.tempoVerdict(180, 90), 'double');
  assert.equal(BS.tempoVerdict(93, 140), 'third');
  assert.equal(BS.tempoVerdict(100, 140), 'other');
  const g = { kick: [1, 0, 0, 1], snare: [0, 0, 1, 0], hat: [] }, f = { kick: [1, 0, 0, 0], snare: [0, 0, 1, 0], hat: [0, 1] };
  assert.deepEqual(BS.drumScore(g, f), { tp: 2, fp: 1, fn: 1 });
  assert.deepEqual(BS.cutScore([4, 20, 28], [5, 20, 36]), { kept: 3, found: 2, offs: [1, 0] });
});
