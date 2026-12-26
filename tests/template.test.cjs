const test = require('node:test');
const assert = require('node:assert/strict');
const { tpl: T, syl } = require('./setup.cjs');

/** A bar from a compact string: steps separated by spaces, "." = rest. */
const bar = (s, n = 16) => s.split(' ').map((x) => (x === '.' ? '' : x)).concat(new Array(n).fill('')).slice(0, n);
/** Stress classes the way the app reads them: a word's syllables, stressed ones 's1'. */
function cls(cells) {
  const out = new Array(cells.length).fill('');
  let word = [], ks = [];
  const flush = () => {
    if (!ks.length) return;
    const st = syl.analyzeLine(word.join('')).tokens.filter((t) => t.word).flatMap((t) => t.syls.map((s) => s.s));
    ks.forEach((k, i) => { out[k] = st[i] === 1 ? 's1' : 's0'; });
    word = []; ks = [];
  };
  cells.forEach((c, k) => {
    const t = c.trim();
    if (!t) return;
    word.push(t.replace(/-$/, '')); ks.push(k);
    if (!t.endsWith('-')) flush();
  });
  flush();
  return out;
}

const METHOD = bar('for- get- ting . sleep I stay . up till it’s . dawn . . .');

test('a template from a bar: stresses S, the rest w, rests ·, the last word’s stress R', () => {
  assert.equal(T.fromBar(METHOD, cls(METHOD)), 'wSw·SwS·Sww·R···');
  assert.equal(T.pretty('wSw·SwS·Sww·R···'), 'w S w · | S w S · | S w w · | R · · ·');
  assert.equal(T.norm('w S w · | S w S · | s w w . | r . . .'), 'wSw·SwS·Sww·R···');
  const two = bar('. . . . . . . . . . . . morn- ing . .');
  assert.equal(T.rhymeStep(two, cls(two)), 12, 'the rhyme is the stressed syllable of the last word');
});

test('cadences become templates: hits on the beat stressed, the last hit the rhyme', () => {
  assert.equal(T.fromSteps([0, 4, 8, 12]), 'S···S···S···R···');
  assert.equal(T.fromSteps([0, 3, 6, 8, 11, 14]), 'S··w··w·S··w··R·');
});

test('check: stresses and the rhyme on their cells, weak syllables flex, only up to what’s written', () => {
  const shape = 'wSw·SwS·Sww·R···';
  assert.deepEqual(T.check(shape, METHOD, cls(METHOD)), { fits: true, miss: [], todo: [] });
  // "I" on a stress slot (a weak word), "stay" on a weak one
  const off = bar('for- get- ting . sleep stay I . up till it’s . dawn');
  assert.deepEqual(T.check(shape, off, cls(off)).miss, [{ k: 5, kind: 'off' }, { k: 6, kind: 'weak' }]);
  // half written: the empty slots aren't misses, they're still to go
  const half = bar('for- get- ting');
  assert.deepEqual(T.check(shape, half, cls(half)), { fits: false, miss: [], todo: [4, 6, 8, 12] });
  // the rhyme first: nothing off, the rest to go
  const rhyme = bar('. . . . . . . . . . . . dawn');
  assert.deepEqual(T.check(shape, rhyme, cls(rhyme)).miss, []);
  // a weak slot left empty is fine
  const skip = bar('for- get- ting . sleep . stay . up till it’s . dawn');
  assert.equal(T.check(shape, skip, cls(skip)).fits, true);
  assert.equal(T.check(shape, bar(''), cls(bar(''))), null);
});

test('fill by shape: a phrase fits a beat when its stresses land on the stress slots', () => {
  assert.deepEqual(T.fit('forgetting', 'wSw·'), [0, 1, 2]);
  assert.deepEqual(T.fit('sleep I stay', 'SwS·'), [0, 1, 2]);
  assert.deepEqual(T.fit('up till it’s', 'Sww·'), [0, 1, 2]);
  assert.deepEqual(T.fit('dawn', 'R···'), [0]);
  assert.equal(T.fit('forgetting', 'SwS·'), null, 'a weak syllable can’t take a stress slot');
  assert.deepEqual(T.fit('up', 'Sww·'), [0], 'weak slots can stay empty');
  assert.equal(T.fit('the', 'S···'), null);
  assert.deepEqual(T.place('forgetting', [0, 1, 2], 4), ['for-', 'get-', 'ting', '']);
  assert.equal(T.phraseShape('forgetting sleep'), 'wSwS');
});

test('the rhyme slot: what it wants, and words that fit it', () => {
  assert.deepEqual(T.rhymeWants('wSw·SwS·Sww·R···'), { k: 12, z: 12, pattern: 'S' });
  assert.deepEqual(T.rhymeWants('wSw·SwS·Sww·Rw··'), { k: 12, z: 13, pattern: 'Sw' });
  assert.ok(T.wordFits('dawn', 'S'));
  assert.ok(!T.wordFits('morning', 'S'));
  assert.ok(T.wordFits('morning', 'Sw'));
});

test('phrases from a bar’s beats, with their shapes; beats cut through a word are left out', () => {
  assert.deepEqual(T.beatPhrases(METHOD, cls(METHOD)), [
    { text: 'forgetting', shape: 'wSw·', beat: 0 },
    { text: 'sleep I stay', shape: 'SwS·', beat: 1 },
    { text: 'up till it’s', shape: 'Sww·', beat: 2 },
    { text: 'dawn', shape: 'S···', beat: 3 },
  ]);
  const cut = bar('. . . for- get- ting . . . . . . . . . .');
  assert.deepEqual(T.beatPhrases(cut, cls(cut)), []);
});

test('variations keep the rhyme where it is', () => {
  const v = T.variations('wSw·SwS·Sww·R···');
  assert.ok(v.length >= 2);
  v.forEach((x) => { assert.equal(x.shape.indexOf('R'), 12); assert.equal(x.shape.length, 16); });
  assert.ok(v.some((x) => x.name === 'Busier' && x.shape === 'wSwwSwSwSwwwR···'));
});
