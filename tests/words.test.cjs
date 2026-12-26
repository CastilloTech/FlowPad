const test = require('node:test');
const assert = require('node:assert/strict');
const { words: W, syl } = require('./setup.cjs');

const vowels = (phrase) => phrase.split(' ').flatMap((w) => syl.wordInfo(w).syls.map((s) => s.v));

test('multis: the same vowels over the last syllables — one word or two (offline)', async () => {
  const r = await W.multis('pen tight');
  assert.ok(r.list.length >= 5, r.list.map((x) => x.word).join());
  assert.ok(r.list.some((x) => x.word === 'ten night' || x.word === 'then fight'), r.list.map((x) => x.word).join());
  for (const x of r.list) assert.deepEqual(vowels(x.word), ['EH', 'AY'], x.word);
  assert.ok(!r.list.some((x) => x.word === 'pen tight'), 'not the phrase itself');
});

test('multis: a two-syllable word rhymes on both its syllables; one syllable is no multi', async () => {
  const r = await W.multis('city');
  assert.ok(['pity', 'gritty', 'witty'].every((w) => r.list.some((x) => x.word === w)), r.list.map((x) => x.word).join());
  assert.deepEqual((await W.multis('grind')).list, []);
});

test('vowel sounds: readable, from the stressed syllable on', () => {
  assert.equal(syl.sound('dawn'), 'aw');
  assert.equal(syl.sound('city'), 'ih·ee');
  assert.equal(syl.sound('talk'), 'aw');
  assert.equal(syl.sound('fire'), 'ire', 'a vowel before an R is its own sound');
  assert.equal(syl.sound('more'), 'or');
  assert.equal(syl.sound('pen tight', 2), 'eh·eye', 'a phrase’s last syllables, for multis');
  assert.deepEqual(syl.vowelTail('remember'), ['EH', 'ER']);
});

test('vowel matches: the same vowel sound with other consonants, perfect rhymes left out (offline)', async () => {
  const r = await W.vowels('night');
  assert.equal(r.sound, 'eye');
  assert.ok(r.list.length >= 5, r.list.map((x) => x.word).join());
  assert.ok(r.list.some((x) => x.word === 'time') && r.list.some((x) => x.word === 'like'), r.list.map((x) => x.word).join());
  for (const x of r.list) assert.deepEqual(syl.vowelTail(x.word), ['AY'], x.word);
  assert.ok(!r.list.some((x) => syl.rhymeKey(x.word) === syl.rhymeKey('night')), 'perfect rhymes are the rhymes’ job');
  assert.ok(!r.list.some((x) => x.word === 'fire'), '“fire” has an R after its vowel: another sound');
});
