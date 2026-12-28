/* FlowPad — Web Audio drum synth + look-ahead transport (beats, flow playback, metronome). */
(() => {
  'use strict';
  /** @type {any} */
  const FP = (window.FP = window.FP || {});
  let ctx = null, out = null, noise = null;

  /**
   * iPhone: a web page's sound is muted by the silent switch unless it says it's playing music
   * (like the Music app). Safari 16.4+; elsewhere there's no switch to worry about.
   */
  function session(type) {
    try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch (e) { /* not allowed here */ }
  }
  function ensure() {
    if (!ctx) {
      session('playback');
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 4;
      out = ctx.createGain();
      out.gain.value = 0.85;
      out.connect(comp);
      comp.connect(ctx.destination);
      noise = makeNoise(ctx);
      voices = makeVoices(ctx, out, noise);
    }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }

  function env(param, t, peak, attack, decay) {
    param.setValueAtTime(0.0001, t);
    param.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  /** White noise for the snare, clap and hats, made once per audio context. */
  function makeNoise(c) {
    const n = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = n.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return n;
  }

  /** The drum kit, playing into `dest` on audio context `c` (live, or offline for an export). */
  /** The notes FlowPad's own sounds use: A minor pentatonic, so clicks, blips and UI sounds sit together. */
  const KEY = { E4: 329.63, A4: 440, A5: 880, C6: 1046.5, D6: 1174.66, E6: 1318.51, G6: 1567.98, A6: 1760 };
  /** UI sounds: the notes of each, as [note, delay s]. */
  const UI = {
    land: [['A6', 0]],
    slot: [['E6', 0], ['A6', 0.06]],
    bar: [['A5', 0], ['C6', 0.07], ['E6', 0.14]],
    save: [['D6', 0], ['G6', 0.08]],
    undo: [['E6', 0], ['C6', 0.06]],
    remove: [['A4', 0], ['E4', 0.07]],
  };
  function makeVoices(c, dest, noiseBuf) {
    function noiseSrc(t, dur) {
      const s = c.createBufferSource();
      s.buffer = noiseBuf;
      s.start(t, Math.random() * 0.5);
      s.stop(t + dur);
      return s;
    }
    function filter(type, freq, q = 0.7) {
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      return f;
    }
    return {
      kick(t, v = 1) {
        const o = c.createOscillator(), g = c.createGain();
        o.frequency.setValueAtTime(160, t);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
        env(g.gain, t, 1.0 * v, 0.003, 0.42);
        o.connect(g).connect(dest);
        o.start(t); o.stop(t + 0.5);
      },
      snare(t, v = 1) {
        const n = noiseSrc(t, 0.25), g = c.createGain();
        env(g.gain, t, 0.55 * v, 0.002, 0.17);
        n.connect(filter('highpass', 1400)).connect(g).connect(dest);
        const o = c.createOscillator(), g2 = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(220, t);
        o.frequency.exponentialRampToValueAtTime(160, t + 0.08);
        env(g2.gain, t, 0.45 * v, 0.002, 0.09);
        o.connect(g2).connect(dest);
        o.start(t); o.stop(t + 0.15);
      },
      clap(t, v = 1) {
        const n = noiseSrc(t, 0.3), g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        for (let k = 0; k < 3; k++) {
          const s = t + k * 0.011;
          g.gain.setValueAtTime(0.6 * v, s);
          g.gain.exponentialRampToValueAtTime(0.05, s + 0.009);
        }
        g.gain.setValueAtTime(0.5 * v, t + 0.035);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
        n.connect(filter('bandpass', 1300, 1.2)).connect(g).connect(dest);
      },
      hat(t, v = 1) {
        const n = noiseSrc(t, 0.08), g = c.createGain();
        env(g.gain, t, 0.28 * v, 0.001, 0.045);
        n.connect(filter('highpass', 7500)).connect(g).connect(dest);
      },
      open(t, v = 1) {
        const n = noiseSrc(t, 0.4), g = c.createGain();
        env(g.gain, t, 0.24 * v, 0.002, 0.3);
        n.connect(filter('highpass', 6500)).connect(g).connect(dest);
      },
      /** A soft tick for a word landing on a step. */
      tick(t) { this.note(t, KEY.A6, 0.05, 0.035); },
      /** One soft sine note of the UI's sounds (all in one key, so they never clash with each other). */
      note(t, freq, peak = 0.06, decay = 0.09) {
        const o = c.createOscillator(), g = c.createGain();
        o.frequency.value = freq;
        env(g.gain, t, peak, 0.002, decay);
        o.connect(g).connect(dest);
        o.start(t); o.stop(t + decay + 0.05);
      },
      /** A word's syllable, heard as a short blip: higher and louder when stressed. */
      blip(t, strong) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'triangle';
        o.frequency.value = strong ? KEY.E6 : KEY.A5;
        env(g.gain, t, strong ? 0.32 : 0.16, 0.002, 0.06);
        o.connect(g).connect(dest);
        o.start(t); o.stop(t + 0.09);
      },
      click(t, accent) {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'square';
        o.frequency.value = accent ? KEY.A6 : KEY.D6;
        env(g.gain, t, accent ? 0.35 : 0.2, 0.001, 0.04);
        o.connect(filter('lowpass', 5000)).connect(g).connect(dest);
        o.start(t); o.stop(t + 0.06);
      },
    };
  }
  let voices = null; // the live kit, made with the audio context

  // ---------- transport ----------
  // queue: scheduled steps waiting to be shown — handed to onStep on the display's own frames
  const tr = { cfg: null, bar: 0, step: 0, next: 0, timer: null, ending: false, log: [], bpm: 90, queue: [], raf: 0 };
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn(state()));
  const state = () => ({ playing: !!tr.cfg, kind: tr.cfg ? tr.cfg.kind : null });

  function scheduleStep(c, bar, step, t) {
    if (c.onStep) tr.queue.push({ t, bar, step });
    if (bar < (c.startBar || 0)) {
      // count-in bars (the ones before where it starts): clicks on the beats only
      if (step % c.stepsPerBeat === 0) voices.click(t, step === 0);
      return;
    }
    tr.log.push({ t, bar, step });
    if (tr.log.length > 4000) tr.log.splice(0, 1000);
    if (c.beat) c.beat(bar, step, t); // an imported beat starts its loops on bar lines
    if (c.words && step === 0) c.words(bar, t, (c.stepsPerBar * 60) / c.bpm / c.stepsPerBeat); // the bar's syllables, timed within it
    const pat = c.getBar ? c.getBar(bar) : null;
    if (pat) {
      for (const k of ['kick', 'snare', 'clap', 'hat', 'open']) {
        const v = pat[k] && pat[k][step];
        if (v) voices[k](t, v > 1 ? 1.25 : 1);
      }
    }
    const spb = c.stepsPerBeat;
    if (c.click && step % spb === 0) voices.click(t, c.accent !== false && step === 0);
  }

  /**
   * Show each step when it's heard: on every display frame, hand onStep the steps whose time has
   * come (allowing for the speaker's delay). Smoother than a timer per step on a busy phone.
   */
  function frame() {
    const c = tr.cfg;
    if (!c) return;
    const now = ctx.currentTime - latency();
    if (tr.queue.length > 64) tr.queue.splice(0, tr.queue.length - 16); // back from a background tab
    while (tr.queue.length && tr.queue[0].t <= now) {
      const s = tr.queue.shift();
      if (c.onStep) c.onStep(s.bar, s.step);
    }
    tr.raf = requestAnimationFrame(frame);
  }

  function tick() {
    const c = tr.cfg;
    if (!c || tr.ending) return;
    while (tr.next < ctx.currentTime + 0.12) {
      scheduleStep(c, tr.bar, tr.step, tr.next);
      const base = 60 / c.bpm / c.stepsPerBeat;
      const sw = c.stepsPerBeat === 4 ? c.swing || 0 : 0;
      tr.next += sw ? (tr.step % 2 === 0 ? base * (1 + sw) : base * (1 - sw)) : base;
      tr.step++;
      if (tr.step >= c.stepsPerBar) {
        tr.step = 0;
        tr.bar++;
        if (c.bars != null && tr.bar >= c.bars) {
          if (c.loop) tr.bar = c.loopFrom || 0; // back to the loop's start
          else {
            tr.ending = true;
            const wait = (tr.next - ctx.currentTime) * 1000;
            setTimeout(() => { if (tr.cfg === c) stop(); }, wait);
            return;
          }
        }
      }
    }
  }

  /**
   * cfg: { kind, bpm, swing, stepsPerBeat, stepsPerBar, startBar, countIn, bars (null = endless; the
   *        bar to stop or loop at), loop, loopFrom (the bar a loop goes back to),
   *        click, accent, getBar(barIndex) -> steps|null, onStep(bar, step), onStop() }
   */
  function play(cfg) {
    ensure();
    stop();
    tr.cfg = Object.assign({ stepsPerBeat: 4, stepsPerBar: 16, bars: null, swing: 0 }, cfg);
    // from bar `startBar` (0 by default), with `countIn` bars of clicks before it
    tr.bar = (cfg.startBar || 0) - (cfg.countIn || 0); tr.step = 0; tr.ending = false;
    tr.log = []; tr.bpm = tr.cfg.bpm;
    tr.next = cfg.startAt && cfg.startAt > ctx.currentTime ? cfg.startAt : ctx.currentTime + 0.08;
    tr.queue = [];
    tr.timer = setInterval(tick, 25);
    tick();
    tr.raf = requestAnimationFrame(frame);
    emit();
  }

  function stop() {
    if (!tr.cfg) return;
    const c = tr.cfg;
    clearInterval(tr.timer);
    cancelAnimationFrame(tr.raf);
    tr.queue = [];
    tr.cfg = null;
    stopLoops();
    if (c.onStop) c.onStop();
    emit();
  }

  function latency() {
    return ctx ? (ctx.outputLatency || 0) + (ctx.baseLatency || 0) : 0;
  }

  /**
   * Hear where bar 1 of an imported beat falls: `bars` bars of it from `offset`, with a click on
   * every beat on top (or without, `click: false`, for just a listen). Returns a stop function.
   */
  function previewBeat({ buffer, offset, bpm, bars = 2, click = true }) {
    ensure();
    stop();
    const t0 = ctx.currentTime + 0.1, beat = 60 / bpm, srcs = [];
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffer;
    g.gain.value = 0.9;
    src.connect(g).connect(ctx.destination);
    src.start(t0, Math.max(0, offset));
    src.stop(t0 + bars * 4 * beat);
    srcs.push(src);
    if (click) for (let i = 0; i < bars * 4; i++) voices.click(t0 + i * beat, i % 4 === 0);
    return () => srcs.forEach((x) => { try { x.stop(); } catch (e) { /* done */ } });
  }

  // ---------- imported beats: an audio loop started on bar lines ----------
  const loops = new Set();
  /**
   * Play `bars` bars of a loop from time t. opts: { buffer, offset (s into the file where bar 1
   * starts), bars, bpm (song tempo), rate (song bpm / beat bpm), gain }.
   */
  function loopAt(t, o) {
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = o.buffer;
    src.playbackRate.value = o.rate || 1;
    g.gain.value = o.gain ?? 0.9;
    src.connect(g).connect(ctx.destination); // a finished mix: skip the drum bus compressor
    src.start(t, Math.max(0, o.offset || 0));
    src.stop(t + (o.bars * 240) / o.bpm + 0.01);
    loops.add(src);
    src.onended = () => loops.delete(src);
  }
  function stopLoops() { loops.forEach((s) => { try { s.stop(); } catch (e) { /* already done */ } }); loops.clear(); }

  /** Decode an audio file (Blob) on the shared context. */
  /** The loudest sample in a buffer (0–1), checking every 4th sample — enough to tell sound from silence. */
  const peakOf = (buf) => {
    let p = 0;
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i += 4) { const v = d[i] < 0 ? -d[i] : d[i]; if (v > p) p = v; } }
    return p;
  };
  async function decode(blob) {
    ensure();
    const data = await blob.arrayBuffer();
    return new Promise((res, rej) => ctx.decodeAudioData(data, res, rej));
  }

  const chansOf = (buffer) => Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, c) => buffer.getChannelData(c));
  /** The beat's tempo and where its bar 1 starts ({ bpm, offset }); with `bpm` known, just bar 1. */
  const guessTiming = (buffer, bpm = null) => FP.structure.tempo(chansOf(buffer), buffer.sampleRate, { bpm });
  const guessBpm = (buffer) => guessTiming(buffer).bpm;

  FP.audio = {
    ensure,
    play,
    stop,
    state,
    hit(track) { ensure(); voices[track](ctx.currentTime + 0.01); },
    tick() { ensure(); voices.tick(ctx.currentTime + 0.005); },
    /** A UI sound by name: land, slot, bar, save, undo, remove. */
    ui(name) {
      ensure();
      const t = ctx.currentTime + 0.005;
      (UI[name] || UI.land).forEach(([n, d], i, all) => voices.note(t + d, KEY[n], i === all.length - 1 ? 0.06 : 0.045, n.endsWith('4') ? 0.14 : 0.1));
    },
    update(patch) { if (tr.cfg) Object.assign(tr.cfg, patch); if (patch.bpm) tr.bpm = patch.bpm; },
    /** When each step of the last run sounded (kept after stop), plus its tempo. */
    timeline: () => ({ log: tr.log.slice(), bpm: tr.bpm }),
    loopAt: (t, o) => { ensure(); loopAt(t, o); },
    decode,
    peakOf,
    guessBpm,
    guessTiming,
    now: () => (ctx ? ctx.currentTime : 0),
    /** Seconds between a sound being scheduled and heard. */
    latency,
    clickAt(t, accent) { ensure(); voices.click(t, accent); },
    blipAt(t, strong) { ensure(); voices.blip(t, strong); },
    /** Hear a cadence: a bar of clicks, then the cadence's hits as blips over clicks. */
    previewRhythm({ steps, n = 16, bpm, strong = null, bars = 1 }) {
      ensure();
      stop();
      const beat = 60 / bpm, bar = 4 * beat, t0 = ctx.currentTime + 0.1;
      for (let i = 0; i < 4 * (1 + bars); i++) voices.click(t0 + i * beat, i % 4 === 0);
      steps.forEach((k) => voices.blip(t0 + bar + (k / n) * bar, strong ? strong.includes(k) : k % (n / 4) === 0));
    },
    previewBeat,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
})();
