const test = require('node:test');
const assert = require('node:assert/strict');
const { gym: G } = require('./setup.cjs');

test('make: each rung keeps to its grid and size; a drill can keep to 16ths', () => {
  const r = G.rng(42);
  for (let i = 0; i < 40; i++) {
    const c0 = G.make(0, r);
    assert.equal(c0.n, 16);
    assert.ok(c0.bars[0].every((k) => k % 4 === 0) && c0.bars[0].length >= 2 && c0.bars[0].length <= 4);
    const c1 = G.make(1, r);
    assert.ok(c1.bars[0].every((k) => k % 2 === 0));
    const c2 = G.make(2, r);
    assert.ok(c2.bars[0].some((k) => k % 2 === 1), 'syncopated: an off-8th');
    assert.equal(G.make(4, r).n, 12);
    assert.equal(G.make(6, r).n, 24);
    assert.equal(G.make(7, r).bars.length, 2);
    assert.deepEqual(G.make(4, r, { only: [16] }).n, 16, 'triplets asked for 16ths only: the rung below');
    const s = G.make(3, r).bars[0];
    assert.deepEqual(s, [...new Set(s)].sort((a, b) => a - b), 'sorted, no repeats');
  }
  assert.ok(Array.from({ length: 40 }, () => G.make(5, r)).some((c) => c.pickup), 'space: pickups happen');
  assert.deepEqual(G.make(3, G.rng(7)), G.make(3, G.rng(7)), 'the same seed, the same cadence');
  assert.equal(G.rungFor(1), 0);
  assert.equal(G.rungFor(10), 7);
});

test('grid score: right, missed, extra — exactly it scores 1', () => {
  const t = G.keysOf({ n: 16, bars: [[0, 4, 6]], pickup: true });
  assert.deepEqual(t, ['p', '0:0', '0:4', '0:6']);
  assert.equal(G.gridScore(t, t).score, 1);
  const r = G.gridScore(t, ['0:0', '0:4', '0:7']);
  assert.deepEqual([r.right, r.missed, r.extra], [['0:0', '0:4'], ['p', '0:6'], ['0:7']]);
  assert.equal(r.score, 2 / 5);
});

test('tap score: tight taps score full, a late lean shows, a miss and an extra count against', () => {
  const bar = 2, n = 16, steps = [0, 4, 8, 12];
  const tight = G.tapScore(steps, [0.01, 0.51, 1.0, 1.52], bar, n);
  assert.equal(tight.score, 1);
  assert.equal(tight.lean, 10);
  const loose = G.tapScore(steps, [0.05, 0.5, 1.3, 1.75], bar, n);
  // 50 ms: close · on time · 1.3 is 300 ms off step 8 (no hit) and is an extra · 1.75 is 250 ms off 12 (no hit), extra
  assert.deepEqual(loose.hits.map((h) => h.off), [0.05, 0, null, null]);
  assert.equal(loose.extras, 2);
  assert.equal(+loose.score.toFixed(3), +(1.75 / 5).toFixed(3));
});

test('variant: one change — a move, an add or a removal — and choices hold the answer once', () => {
  const r = G.rng(3), c = { n: 16, bars: [[0, 4, 8, 12]], pickup: false };
  const kinds = new Set();
  for (let i = 0; i < 60; i++) {
    const v = G.variant(c, r), a = new Set(c.bars[0]), b = new Set(v.cad.bars[0]);
    kinds.add(v.kind);
    const diff = [...a].filter((k) => !b.has(k)).length + [...b].filter((k) => !a.has(k)).length;
    assert.equal(diff, v.kind === 'move' ? 2 : 1);
    assert.ok(v.kind === 'remove' ? a.has(v.at) && !b.has(v.at) : b.has(v.at) && !a.has(v.at));
    if (v.kind === 'move') assert.ok(a.has(v.from) && !b.has(v.from));
  }
  assert.deepEqual([...kinds].sort(), ['add', 'move', 'remove']);
  const ch = G.choices(c, r);
  assert.equal(ch.list.length, 3);
  assert.equal(ch.list[ch.answer], c);
  assert.equal(new Set(ch.list.map((x) => JSON.stringify(x.bars))).size, 3);
});

test('ladder: three clean rounds up, two misses down, in between resets the run', () => {
  let s = { rung: 2 };
  s = G.ladder(s, 0.95); s = G.ladder(s, 1); assert.equal(s.rung, 2);
  s = G.ladder(s, 0.92); assert.deepEqual(s, { rung: 3, clean: 0, miss: 0 });
  s = G.ladder(s, 0.95); s = G.ladder(s, 0.7); s = G.ladder(s, 0.95); s = G.ladder(s, 0.95); assert.equal(s.rung, 3, 'a 70 broke the run');
  s = G.ladder(s, 0.3); s = G.ladder(s, 0.2); assert.equal(s.rung, 2);
  assert.equal(G.ladder({ rung: 0, miss: 1 }, 0.1).rung, 0);
});

test('deck: right moves a cadence further off, a miss brings it back tomorrow; learned at box 3', () => {
  const deck = {}, c = { n: 16, bars: [[0, 3, 6]], pickup: false };
  let e = G.deckNote(deck, c, 1, '2026-12-16', 'Mine');
  assert.deepEqual([e.box, e.due, e.name], [1, '2026-12-18', 'Mine']);
  e = G.deckNote(deck, c, 0.95, '2026-12-18');
  e = G.deckNote(deck, c, 0.95, '2026-12-22');
  assert.deepEqual([e.box, e.due, G.learned(e), e.seen, e.right], [3, '2026-12-30', true, 3, 3]);
  e = G.deckNote(deck, c, 0.5, '2026-12-30');
  assert.deepEqual([e.box, e.due], [0, '2026-12-31']);
  G.deckNote(deck, { n: 12, bars: [[0, 4]] }, 0.8, '2026-12-30');
  assert.deepEqual(G.deckDue(deck, '2026-12-31').map((x) => x.cad.n), [12, 16]);
  assert.deepEqual(G.deckDue(deck, '2026-12-29'), []);
  assert.equal(G.addDays('2026-12-31', 1), '2027-01-01');
});

test('placed by hand: the pocket of a line; unfix pushes stressed syllables off the drums, in order', () => {
  const drums = new Set([0, 4, 8, 12]), stress = [true, false, true, false, true, false];
  assert.deepEqual(G.pocketPlaced([0, 2, 4, 6, 8, 10], stress, drums), { on: 3, of: 3, inOrder: true });
  assert.deepEqual(G.pocketPlaced([0, 2, 5, 6, 8, 7], stress, drums), { on: 2, of: 3, inOrder: false });
  const r = G.rng(9);
  for (let i = 0; i < 30; i++) {
    const u = G.unfix([0, 2, 4, 6, 8, 10], stress, drums, 2, r);
    assert.equal(u.moved.length, 2);
    assert.equal(G.pocketPlaced(u.steps, stress, drums).on, 1);
    assert.ok(G.pocketPlaced(u.steps, stress, drums).inOrder);
  }
});

test('switch score: the same count, and as different as asked', () => {
  const a = [0, 2, 4, 6, 8, 10];
  assert.equal(G.switchScore(a, a, 16, 'little').score, 0, 'the same: no switch at all');
  assert.equal(G.switchScore(a, [0, 2, 4, 7, 9, 11], 16, 'little').score, 1);
  assert.equal(G.switchScore(a, [1, 3, 5, 7, 9, 11], 16, 'lot').score, 1);
  assert.ok(G.switchScore(a, [1, 3, 5, 7], 16, 'lot').score < 1, 'two hits short');
});
