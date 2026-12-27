/* LosSoulx FlowPad — signal maths for reading an imported beat: biquad filters and an FFT, and
 * the worker (js/mix-worker.js) that runs the heavy listening off the main thread.
 *
 * Channels are plain Float32Arrays of samples; nothing here touches Web Audio or the DOM, so it runs
 * in a worker and under the unit tests.
 */
(() => {
  'use strict';
  const FP = (globalThis.FP = globalThis.FP || {});

  /** A biquad over x, into `y` — a new array, or x itself (in place: it only reads a sample before writing it). */
  function biquad(x, [b0, b1, b2, a1, a2], y = new Float32Array(x.length)) {
    let z1 = 0, z2 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = x[i], o = b0 * v + z1;
      z1 = b1 * v - a1 * o + z2;
      z2 = b2 * v - a2 * o;
      y[i] = o;
    }
    return y;
  }
  /** RBJ biquads as [b0, b1, b2, a1, a2]: peaking EQ, band-pass (0 dB at its centre), low-pass, high-pass. */
  function rbj(type, f, rate, Q = 0.707, gainDb = 0) {
    const w = (2 * Math.PI * Math.min(f, rate * 0.45)) / rate, cw = Math.cos(w), al = Math.sin(w) / (2 * Q), A = 10 ** (gainDb / 40);
    const [b0, b1, b2, a0, a1, a2] = type === 'peak' ? [1 + al * A, -2 * cw, 1 - al * A, 1 + al / A, -2 * cw, 1 - al / A]
      : type === 'band' ? [al, 0, -al, 1 + al, -2 * cw, 1 - al]
        : type === 'low' ? [(1 - cw) / 2, 1 - cw, (1 - cw) / 2, 1 + al, -2 * cw, 1 - al]
          : [(1 + cw) / 2, -(1 + cw), (1 + cw) / 2, 1 + al, -2 * cw, 1 - al];
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }
  /** An in-place radix-2 FFT for size n (a power of 2), with its tables made once: fft(re, im, inverse). */
  function makeFft(n) {
    const rev = new Uint32Array(n), cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      rev[i] = j;
    }
    for (let k = 0; k < n / 2; k++) { cos[k] = Math.cos((2 * Math.PI * k) / n); sin[k] = -Math.sin((2 * Math.PI * k) / n); }
    return (re, im, inverse) => {
      for (let i = 1; i < n; i++) { const j = rev[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      const sg = inverse ? -1 : 1;
      for (let len = 2; len <= n; len <<= 1) {
        const half = len >> 1, step = n / len;
        for (let i = 0; i < n; i += len) {
          for (let k = 0, t = 0; k < half; k++, t += step) {
            const cr = cos[t], ci = sg * sin[t], a = i + k, b = a + half;
            const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
            re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          }
        }
      }
      if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
    };
  }

  /**
   * A job in a worker, so the screen stays smooth: an imported beat's 'timing' (tempo, bar 1) or
   * 'drums' (js/structure.js), or its 'scan' / 'drumsHQ' (js/beatscan.js). It runs here instead
   * where workers can't start. Arrays passed in are handed over, not copied: don't use them afterwards.
   */
  function offThread(op, args) {
    const run = () => (op === 'timing' ? FP.structure.tempo(args.chans, args.rate, { bpm: args.bpm })
      : op === 'scan' ? FP.beatscan.scan(args) : op === 'drumsHQ' ? FP.beatscan.drumsHQ(args) : FP.structure.drums(args));
    return new Promise((resolve, reject) => {
      let w;
      try { w = new Worker('js/mix-worker.js'); } catch (e) { try { resolve(run()); } catch (x) { reject(x); } return; }
      w.onmessage = (e) => { w.terminate(); if (e.data.error) reject(new Error(e.data.error)); else resolve(e.data); };
      w.onerror = (e) => { w.terminate(); e.preventDefault(); reject(new Error(e.message || 'mix worker failed')); };
      const arrays = (args.chans || []).filter(Boolean);
      w.postMessage({ op, args }, arrays.map((c) => c.buffer).filter((b, i, a) => a.indexOf(b) === i));
    });
  }

  FP.mix = { makeFft, rbj, biquad, offThread };
})();
