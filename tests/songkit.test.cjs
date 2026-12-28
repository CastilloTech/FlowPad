const test = require('node:test');
const assert = require('node:assert/strict');
const { kit: K, syl } = require('./setup.cjs');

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

test('alike: a line you nearly have already, not one that just starts the same', () => {
  assert.equal(K.alike('City lights glow all night', 'city lights, glow all night!'), 1, 'case and punctuation ignored');
  assert.ok(K.alike('city lights glow all night', 'city lights glowing all night') >= 0.75, 'one word changed');
  assert.ok(K.alike('I been goin all night', 'I been going all nights') >= 0.75, 'words a letter off count half');
  assert.equal(K.alike('we ride till the morning', 'we ride till the morning comes'), 0, 'a word added on the end: a new rhyme');
  assert.ok(K.alike('yeah we ride till the morning', 'we ride till the morning') >= 0.75, 'a word added in front');
  assert.equal(K.alike('I been on the road all night', 'I been on the road all day'), 0, 'a new end word is a new line');
  assert.equal(K.alike('keep it moving', 'keep it real'), 0);
  assert.equal(K.alike('never stop until the light', 'I been on the road all night'), 0);
  assert.equal(K.alike('', 'anything'), 0);
});
