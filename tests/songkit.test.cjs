const test = require('node:test');
const assert = require('node:assert/strict');
const { kit: K, syl } = require('./setup.cjs');

const log16 = (bars, bpm, t0 = 0, from = 0) => {
  const out = [], step = 60 / bpm / 4;
  for (let b = 0; b < bars; b++) for (let k = 0; k < 16; k++) out.push({ t: t0 + (b * 16 + k) * step, bar: from + b, step: k, n: 16 });
  return out;
};

test('brief: its words, the ones a line uses, and prompts to go round', () => {
  const brief = { topic: 'Leaving my hometown', mood: 'bittersweet', hook: 'I can’t go back', words: ['highway', 'Mama'] };
  const w = K.briefWords(brief);
  for (const x of ['leaving', 'hometown', 'bittersweet', 'back', 'highway', 'mama']) assert.ok(w.has(x), x);
  assert.ok(!w.has('my') && !w.has('can'), 'little words are left out');
  assert.deepEqual(K.briefHits('Mama on the highway, hometown in the mirror — mama', w), ['mama', 'highway', 'hometown']);
  const p = K.briefPrompts(brief);
  assert.equal(p[0], 'About: Leaving my hometown');
  assert.ok(p.includes('Hook: “I can’t go back”') && p.includes('Work in: highway'));
  assert.deepEqual(K.briefPrompts(null), []);
});

test('fill this bar: a rhyme beats the length, the length and the brief break ties, bars in the song left out', () => {
  const lastWord = (t) => (t.match(/[A-Za-z']+(?=[^A-Za-z']*$)/) || [''])[0];
  const rhyme = (a, b) => (syl.rhymeKey(a) && syl.rhymeKey(a) === syl.rhymeKey(b) ? 2 : 0);
  const bars = [
    { id: 'long', text: 'I been on the road since the summer of the drought and the rain' },
    { id: 'rhy', text: 'Every scar is just a lesson from the pain' },
    { id: 'brief', text: 'Mama on the highway every night', unused: true },
    { id: 'plain', text: 'Counting every blessing every night', unused: true },
    { id: 'used', text: 'Already in the song' },
  ];
  const ctx = { prev: 'rain', rhyme, lastWord, count: (t) => syl.count(t), want: 9, brief: K.briefWords({ words: ['highway'] }), skip: (b) => b.id === 'used' };
  const r = K.scoreBars(bars, ctx);
  assert.deepEqual(r.map((x) => x.b.id).slice(0, 3), ['rhy', 'brief', 'plain']);
  assert.ok(!r.some((x) => x.b.id === 'used'));
  assert.ok(r[0].why.includes('rhymes with “rain”'), r[0].why.join());
  assert.ok(r[1].why.some((x) => /^on your brief: highway/.test(x)), r[1].why.join());
  assert.equal(r[r.length - 1].b.id, 'long', 'far off the length: last');
  // stresses on the beat count too
  const withPocket = K.scoreBars(bars.slice(2, 4), { ...ctx, prev: '', brief: null, pocket: (t) => (/Counting/.test(t) ? 1 : 0) });
  assert.equal(withPocket[0].b.id, 'plain');
  assert.ok(withPocket[0].why.includes('stresses on the beat'));
});

test('mumble: onsets over two bars land on their steps, a hair early goes to the next bar, the count-in is ignored', () => {
  const bpm = 90, sixteenth = 60 / bpm / 4, lag = 0.05;
  // transport: a count-in bar (-1), then bars 4 and 5 of the song, the take starting 0.3 s before the count-in
  const log = log16(3, bpm, 0.3, -1).map((e) => (e.bar >= 0 ? { ...e, bar: e.bar + 4 } : e));
  const barStart = (b) => 0.3 + (b - 3) * 16 * sixteenth; // bar 4 starts one bar after the count-in
  const at = (b, k) => barStart(b) + k * sixteenth + lag;
  const onsets = [at(3, 4), at(4, 0), at(4, 3), at(4, 6), at(4, 8), at(5, 0) - 0.01, at(5, 8), at(5, 11)].map((t) => ({ t, s: 20 }));
  const r = K.onsetBars(onsets, log, { lag, bpm, from: 4, to: 6 });
  assert.deepEqual(r, [{ bar: 4, steps: [0, 3, 6, 8] }, { bar: 5, steps: [0, 8, 11] }]);
  // a triplet bar: on its own grid
  const r3 = K.onsetBars([at(4, 0), at(4, 4), at(4, 8)].map((t) => ({ t })), log, { lag, bpm, from: 4, to: 5, grid: () => 12 });
  assert.deepEqual(r3, [{ bar: 4, steps: [0, 3, 6] }]);
});

test('activity: the share of a stretch with a voice on it', () => {
  const rate = 8000, x = new Float32Array(rate * 2);
  for (let i = rate; i < rate * 1.5; i++) x[i] = Math.sin(i / 3) * 0.3; // a voice from 1.0 s to 1.5 s
  assert.equal(K.activity(x, rate, 0, 1, 0.02), 0);
  assert.ok(Math.abs(K.activity(x, rate, 1, 2, 0.02) - 0.5) < 0.03);
});

test('take bars: which song bars a take ran through, after its count-in, looping round the song', () => {
  const bpm = 120, bar = 2;
  // a count-in, then bars 0..5 of a 4-bar song (it went round once more), recorded 0.1 s before the count-in
  const timing = { log: log16(7, bpm, 0.1, -1), bpm, lat: 0.03, first: 0 };
  const m = K.takeBars(timing, 0.1 + 6 * bar + 0.5, 4);
  assert.deepEqual([...m.keys()], [0, 1, 2, 3]);
  assert.deepEqual(m.get(0), { a: +(0.1 + bar + 0.05).toFixed(10), b: 0.1 + 2 * bar + 0.05 });
  // stopped halfway through bar 2: bars 0 and 1 only
  assert.deepEqual([...K.takeBars(timing, 0.1 + 3.5 * bar, 4).keys()], [0, 1]);
  // a section take from bar 2 with a pre-roll bar before it
  const sec = { log: log16(3, bpm, 0.2, 1), bpm, lat: 0, first: 2 };
  assert.deepEqual([...K.takeBars(sec, 0.2 + 3 * bar + 0.2, 8).keys()], [2, 3]);
});

test('comp: the newest take with a voice, the section’s pick unless a newer punch-in covers it, a linked hook borrows', () => {
  const span = (js, off = 0) => new Map(js.map((j) => [j, { a: off + j * 2, b: off + j * 2 + 2 }]));
  const full = { id: 'full', created: 1, bars: span([0, 1, 2, 3, 4, 5]) };
  const verse = { id: 'verse', created: 2, bars: span([0, 1, 2, 3], 10) };
  const punch = { id: 'punch', created: 3, punch: true, bars: span([2]) };
  const ids = (p) => p.map((x) => (x ? x.id + (x.from != null ? `<${x.from}` : '') : '-')).join(' ');
  assert.equal(ids(K.comp(8, [full, verse, punch])), 'verse verse punch verse full full - -');
  // the verse's pick is the full take: the newer punch-in still wins its bar
  const pick = (j) => (j < 4 ? 'full' : null);
  assert.equal(ids(K.comp(8, [full, verse, punch], { pick })), 'full full punch full full full - -');
  // bars 6 and 7 are the hook again (bars 4 and 5): they borrow its take
  const alias = new Map([[6, 4], [7, 5]]);
  const plan = K.comp(8, [full, verse, punch], { pick, alias });
  assert.equal(ids(plan), 'full full punch full full full full<4 full<5');
  assert.deepEqual(plan[6], { id: 'full', a: 8, b: 10, from: 4 });
});

test('segments: runs from one take join, a pickup before silence, a cross-fade where takes meet, a ring-out at the end', () => {
  const plan = [null, { id: 'A', a: 4, b: 6 }, { id: 'A', a: 6, b: 8 }, { id: 'B', a: 10, b: 12 }, null];
  const s = K.segments(plan, 2, { duration: (id) => (id === 'B' ? 12.2 : 30) });
  assert.deepEqual(s, [
    { id: 'A', from: 3.75, to: 8.02, at: 1.75, fadeIn: 0.01, fadeOut: 0.04, bars: [1, 2] },
    { id: 'B', from: 9.98, to: 12.2, at: 5.98, fadeIn: 0.04, fadeOut: 0.05, bars: [3, 3] },
  ]);
  // bar 1 of the song: no time before it for a pickup
  assert.equal(K.segments([{ id: 'A', a: 1, b: 3 }], 2)[0].at, 0);
});

test('lyric lines: words on the clock, split words joined, two words on a step share it, rests skipped', () => {
  const cells = ['late', '', 'night', '', 'ci-', 'ty', '', 'of a', 'dream', '', '', '', '', '', '', ''];
  const r = K.lyricLines([{ at: 10, dur: 2, cells, label: 'Hook' }, { at: 12, dur: 2, cells: new Array(16).fill('') }]);
  assert.equal(r.length, 1);
  assert.deepEqual(r[0], { t0: 10, t1: 12, label: 'Hook', words: [{ t: 10, text: 'late' }, { t: 10.25, text: 'night' }, { t: 10.5, text: 'city' }, { t: 10.875, text: 'of' }, { t: 10.875, text: 'a' }, { t: 11, text: 'dream' }] });
});
