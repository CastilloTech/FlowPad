const test = require('node:test');
const assert = require('node:assert/strict');
const { mix: M } = require('./setup.cjs');

/** `secs` of a sine (Hz, peak amplitude) at `rate`. */
const sine = (secs, rate, hz, amp) => Float32Array.from({ length: Math.round(secs * rate) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate));
const peak = (x, from = 0) => x.slice(from).reduce((m, v) => Math.max(m, Math.abs(v)), 0);

test('FFT: there and back gives what went in, and a sine lands in its bin', () => {
  const n = 1024, fft = M.makeFft(n), re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = Math.sin((2 * Math.PI * 32 * i) / n);
  const orig = Float64Array.from(re);
  fft(re, im, false);
  const mags = Array.from({ length: n / 2 }, (_, k) => Math.hypot(re[k], im[k]));
  assert.equal(mags.indexOf(Math.max(...mags)), 32);
  fft(re, im, true);
  for (let i = 0; i < n; i++) assert.ok(Math.abs(re[i] - orig[i]) < 1e-9);
});

test('biquads: a low-pass keeps the bass and takes the highs out; a high-pass the other way', () => {
  const rate = 44100, lo = M.rbj('low', 500, rate), hi = M.rbj('high', 2000, rate);
  const skip = 2000; // past the filter settling
  assert.ok(peak(M.biquad(sine(0.2, rate, 100, 0.5), lo), skip) > 0.45);
  assert.ok(peak(M.biquad(sine(0.2, rate, 8000, 0.5), lo), skip) < 0.05);
  assert.ok(peak(M.biquad(sine(0.2, rate, 100, 0.5), hi), skip) < 0.05);
  assert.ok(peak(M.biquad(sine(0.2, rate, 8000, 0.5), hi), skip) > 0.45);
});
