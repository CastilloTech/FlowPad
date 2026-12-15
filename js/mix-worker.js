/* LosSoulx FlowPad — heavy listening off the main thread: a take's noise reduction and the mix
 * (js/mix.js), an imported beat's tempo, bar 1 and drums (js/structure.js), and its key, swing,
 * per-bar colour and separated drums (js/beatscan.js). */
importScripts('mix.js', 'structure.js', 'beatscan.js');

const JOBS = {
  denoise: (a) => FP.mix.denoise(a),
  finish: (a) => FP.mix.finish(a),
  timing: (a) => FP.structure.tempo(a.chans, a.rate, { bpm: a.bpm }),
  drums: (a) => FP.structure.drums(a),
  drumsHQ: (a) => FP.beatscan.drumsHQ(a),
  scan: (a) => FP.beatscan.scan(a),
};

self.onmessage = (e) => {
  try {
    const { op, args } = e.data;
    const r = JOBS[op](args);
    self.postMessage(r, (r.chans || [r.chan]).filter(Boolean).map((c) => c.buffer));
  } catch (err) {
    self.postMessage({ error: String(err && err.message ? err.message : err) });
  }
};
