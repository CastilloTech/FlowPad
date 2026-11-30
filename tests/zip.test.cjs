const test = require('node:test');
const assert = require('node:assert/strict');
const { zip: Z } = require('./setup.cjs');

test('zip: files in, the same files out — text and binary, names with spaces and accents', async () => {
  const audio = new Uint8Array(70000).map((_, i) => (i * 31) & 255);
  const z = await Z.build([
    { name: 'backup.json', data: '{"app":"FlowPad"}' },
    { name: 'beats/Café beat 1.mp3', data: new Blob([audio]) },
    { name: 'takes/empty.webm', data: new Blob([]) },
  ]);
  const files = await Z.read(z);
  assert.deepEqual([...files.keys()], ['backup.json', 'beats/Café beat 1.mp3', 'takes/empty.webm']);
  assert.equal(await files.get('backup.json').text(), '{"app":"FlowPad"}');
  assert.deepEqual(new Uint8Array(await files.get('beats/Café beat 1.mp3').arrayBuffer()), audio);
  assert.equal(files.get('takes/empty.webm').size, 0);
});

test('zip: the checksum is the standard one, and a file that is not a zip is refused', async () => {
  assert.equal(Z.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  await assert.rejects(Z.read(new Blob(['just some text'])), /not a zip/);
});
