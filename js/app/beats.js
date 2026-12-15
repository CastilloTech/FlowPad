/* LosSoulx FlowPad — the beat library: every imported beat in one place, read closely (tempo and how
 * sure, bar 1, key, swing, drums and their feel, where it changes), checked by ear, filtered, and
 * one tap from a song, a demo or a freewrite. What you correct is kept, to score the analysis by. */
'use strict';

// Raised when the analysis gets better: beats read by an older one are read again in the background
// (their tempo and bar 1 are never changed by that — only what's derived from them).
const ANALYSIS_V = 2;
const BEAT_FEELS = ['Boom bap', 'Trap', 'Drill', 'Half-time', 'Bounce', 'Lo-fi', 'Four on the floor', 'Uptempo', 'Swing', 'Other'];
const BEAT_MOODS = ['Dark', 'Chill', 'Hype', 'Sad', 'Bouncy', 'Soulful', 'Aggressive', 'Melodic'];
const AUDIO_FILE = /\.(mp3|m4a|aac|wav|aif|aiff|flac|ogg|oga|opus|mp4|m4v|mov)$/i;
const isAudioFile = (fl) => /^(audio|video)\//.test(fl.type || '') || AUDIO_FILE.test(fl.name || '');
const nearTempo = (a, b) => !!a && !!b && Math.abs(a - b) / b <= 0.015;
/** The tempo wants a listen: not checked by ear, and the guess wasn't sure or doesn't match what's set. */
const tempoCheck = (b) => !b.verified && !!b.guess && (b.guess.conf < 0.12 || !nearTempo(b.guess.bpm, b.bpm));
/** One channel of a decoded beat, a fresh copy (each worker job takes its arrays). */
function beatMono(buf) {
  const a = buf.getChannelData(0), m = new Float32Array(a.length);
  if (buf.numberOfChannels > 1) { const c = buf.getChannelData(1); for (let i = 0; i < m.length; i++) m[i] = (a[i] + c[i]) / 2; } else m.set(a);
  return [m];
}
// the whole beat in bars — to where its sound ends (a silent last bar or two isn't part of the loop)
const autoBarsOf = (b) => Math.max(1, Math.round((((b.soundEnd || b.duration) - b.offset) * b.bpm) / 240));
/** Where a beat's sound ends: the last moment within 50 dB of its loudest, in seconds. */
function soundEndOf(buf) {
  const x = buf.getChannelData(0), peak = audio.peakOf(buf), floor = peak * 0.003;
  let i = x.length - 1;
  while (i > 0 && Math.abs(x[i]) < floor) i -= 64;
  return Math.min(buf.duration, (i + 64) / buf.sampleRate);
}

// =====================================================================
// WHAT YOU CORRECTED — kept per beat, to score the analysis (Settings → Beat analysis) and to learn
// how far off its suggested cuts usually are
// =====================================================================
let beatLogP = null, beatBias = 0;
const getBeatLog = () => (beatLogP ||= db.get('kv', 'beatlog').then((x) => { const l = { id: 'beatlog', tempo: {}, offset: {}, cuts: {}, drums: {}, bias: 0, ...(x || {}) }; beatBias = l.bias || 0; return l; }));
async function logBeat(kind, key, entry) {
  const log = await getBeatLog();
  log[kind][key] = { ...entry, at: Date.now() };
  if (kind === 'cuts') {
    // every suggested cut a bar early or late, over and over: shift them by that from now on
    const offs = Object.values(log.cuts).flatMap((c) => c.offs || []);
    const mean = offs.length ? offs.reduce((a, x) => a + x, 0) / offs.length : 0;
    log.bias = offs.length >= 5 && Math.abs(mean) >= 0.6 ? Math.round(mean) : 0;
    beatBias = log.bias;
  }
  await db.put('kv', log);
}
/** The tempo and bar 1 you settled on, against the guess. */
function logTiming(b) {
  if (!b.guess) return;
  logBeat('tempo', b.id, { g: b.guess.bpm, f: b.bpm, conf: b.guess.conf });
  if (nearTempo(b.guess.bpm, b.bpm)) logBeat('offset', b.id, { ms: Math.round(Math.abs((b.guess.offset || 0) - b.offset) * 1000) });
}

// =====================================================================
// READING A BEAT — in the worker, one beat at a time
// =====================================================================
/** The tempo guess (and how sure); for a new beat, its tempo and bar 1 too (a BPM in its name wins). */
async function beatTiming(rec, buf, fresh) {
  const t = await FP.mix.offThread('timing', { chans: beatMono(buf), rate: buf.sampleRate, bpm: null });
  rec.guess = { bpm: t.bpm, offset: t.offset, conf: t.conf, alts: t.alts || [] };
  if (!fresh || rec.verified) return;
  rec.soundEnd = soundEndOf(buf);
  if (rec.fileBpm) {
    const t2 = nearTempo(t.bpm, rec.fileBpm) ? t : await FP.mix.offThread('timing', { chans: beatMono(buf), rate: buf.sampleRate, bpm: rec.fileBpm });
    rec.bpm = rec.fileBpm;
    rec.offset = t2.offset;
    if (nearTempo(t.bpm, rec.fileBpm)) rec.guess.conf = Math.max(rec.guess.conf, 0.5); // the name and the ear agree
    else rec.guess = { ...rec.guess, offset: t2.offset };
  } else { rec.bpm = clamp(t.bpm, 50, 220); rec.offset = t.offset; }
  rec.bars = autoBarsOf(rec);
}
/**
 * Read a beat: its drums (separated first, with High-accuracy drums on), then key, swing, open hats,
 * rolls, 808s, per-bar colour, the feel and the suggested cuts. `redo`: its tempo or bar 1 changed,
 * so everything after them is read again.
 */
async function analyseBeat(rec, buf, { fresh = false, redo = false } = {}) {
  buf = buf || await audio.decode(rec.blob);
  if (fresh || !rec.guess) await beatTiming(rec, buf, fresh);
  const hq = !!S.settings.beatHQ;
  if (fresh || redo || !rec.hits || !rec.wave || !!rec.hq !== hq) {
    const d = await FP.mix.offThread(hq ? 'drumsHQ' : 'drums', { chans: beatMono(buf), rate: buf.sampleRate, bpm: rec.bpm, offset: rec.offset, bars: rec.bars });
    rec.hits = d.hits;
    rec.wave = d.wave;
    rec.hq = hq;
  }
  const sc = await FP.mix.offThread('scan', { chans: beatMono(buf), rate: buf.sampleRate, bpm: rec.bpm, offset: rec.offset, bars: rec.bars, hits: rec.hits });
  Object.assign(rec, { keyGuess: sc.key, keyConf: sc.keyConf, swing: sc.swing, open: sc.open, rolls: sc.rolls, has808: sc.has808, feat: sc.feat });
  rec.feelGuess = FP.beatscan.feel({ hits: rec.hits, bpm: rec.bpm, swing: sc.swing, has808: sc.has808 });
  rec.cuts = FP.beatscan.cuts({ feat: rec.feat, hits: rec.hits }).map((c) => c.bar); // as found (the learnt shift goes on when shown)
  rec.av = ANALYSIS_V;
  await db.put('beats', rec);
  beatLite(rec);
  return rec;
}
const beatKey = (b) => b.key || b.fileKey || b.keyGuess || null;
const beatFeel = (b) => b.feel || b.feelGuess || null;
/** The suggested cuts as shown: as found, shifted by what your corrections taught (the log is read at start-up). */
const shownCutsNow = (b) => (b.cuts || []).map((x) => clamp(x + beatBias, 1, b.bars - 1)).filter((x, i, a) => x < b.bars && a.indexOf(x) === i);

// The beat's usual pattern, over its bars with drums: for each drum, the steps it hits in at least
// a third of them — for the Pocket drill and a song's "fits your bars"
function typicalOf(hits, a = 0, z = hits ? hits.length : 0) {
  if (!hits || !hits.length) return null;
  const out = {}, n = Math.max(1, z - a);
  for (const k of ['kick', 'snare', 'hat']) {
    const counts = range(16).map((s) => { let c = 0; for (let b = a; b < z; b++) if ((hits[b] || {})[k]?.[s] === '1') c++; return c; });
    const most = Math.max(...counts);
    out[k] = counts.map((c) => (c > 0 && c * 2 >= most && c >= 0.15 * n ? 1 : 0));
  }
  return out;
}
/** A light list of the library for what can't wait on the database (the Pocket drill's setup). */
function beatLite(b) {
  S.beatsLite = (S.beatsLite || []).filter((x) => x.id !== b.id);
  const t = b.drumFix && b.drumFix.all ? b.drumFix.all : typicalOf(b.hits);
  if (t && t.kick.some(Boolean) && t.snare.some(Boolean)) S.beatsLite.push({ id: b.id, name: b.name, bpm: b.bpm, offset: b.offset, bars: b.bars, wave: b.wave, steps: { ...t, clap: new Array(16).fill(0), open: new Array(16).fill(0) } });
}

// ---------- the queue: imports and reading, one at a time, with a progress line ----------
const BQ = { jobs: [], running: false, done: 0, total: 0, cur: '', failed: [] };
function beatJob(name, run) {
  BQ.jobs.push({ name, run });
  BQ.total++;
  if (!BQ.running) runBeatJobs();
  beatsChanged();
}
async function runBeatJobs() {
  BQ.running = true;
  while (BQ.jobs.length) {
    const j = BQ.jobs.shift();
    BQ.cur = j.name;
    beatsChanged();
    try { await j.run(); } catch (e) { console.error(e); BQ.failed.push(j.name); }
    BQ.done++;
    beatsChanged();
  }
  BQ.running = false;
  const failed = BQ.failed.splice(0);
  if (BQ.total > 1 || failed.length) toast(failed.length ? `${plural(BQ.done - failed.length, 'beat')} ready · couldn’t read ${failed.length === 1 ? `“${failed[0]}”` : plural(failed.length, 'file')}` : `${plural(BQ.done, 'beat')} ready`);
  BQ.done = 0; BQ.total = 0; BQ.cur = '';
  beatsChanged();
}
const beatsChanged = () => { if (S.beatsDraw) S.beatsDraw(); };

let beatsCache = null;
async function loadBeats() {
  if (!beatsCache) beatsCache = await db.all('beats');
  return beatsCache;
}
const beatReading = new Set(); // ids of beats waiting to be read again
/** Beats read by an older analysis (or never): read again, in the background. */
function catchUpBeats() {
  for (const b of beatsCache || []) {
    if ((b.av || 0) >= ANALYSIS_V || beatReading.has(b.id)) continue;
    beatReading.add(b.id);
    beatJob(b.name, async () => { try { await analyseBeat(b); } finally { beatReading.delete(b.id); } });
  }
}

/** Beats from files (picked, or dropped — folders too): each read, then into the library. */
function importBeatFiles(files) {
  const ok = [...files].filter(isAudioFile);
  if (!ok.length) { toast('No audio files there'); return; }
  for (const fl of ok) beatJob(fl.name, () => importOneBeat(fl));
}
async function importOneBeat(fl) {
  const all = await loadBeats();
  if (all.some((b) => b.file === fl.name && b.blob && b.blob.size === fl.size)) return; // already here
  const buf = await audio.decode(fl);
  if (audio.peakOf(buf) < 0.001) throw new Error('silent');
  const p = FP.beatscan.parseName(fl.name);
  const rec = { id: FP.uid(), name: p.title || fl.name.replace(/\.[^.]+$/, '') || 'Beat', file: fl.name, producer: p.producer, fileBpm: p.bpm, fileKey: p.key, blob: fl, mime: fl.type, bpm: p.bpm || 90, offset: 0, bars: 4, duration: buf.duration, created: Date.now(), tags: [] };
  await analyseBeat(rec, buf, { fresh: true });
  all.push(rec);
  S.beatN = all.length;
}
/** Files and folders dropped on the page. */
async function filesFromDrop(dt) {
  const entries = [...(dt.items || [])].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  if (!entries.length) return [...(dt.files || [])];
  const out = [];
  const walk = async (e) => {
    if (e.isFile) out.push(await new Promise((r, j) => e.file(r, j)));
    else if (e.isDirectory) {
      const rd = e.createReader();
      for (let batch = await new Promise((r, j) => rd.readEntries(r, j)); batch.length; batch = await new Promise((r, j) => rd.readEntries(r, j))) for (const x of batch) await walk(x);
    }
  };
  for (const e of entries) await walk(e);
  return out;
}

// =====================================================================
// TEMPO, BAR 1 AND LOOP — and checking them by ear
// =====================================================================
/**
 * Tempo, where bar 1 starts, and loop length — resolves true when saved. With the decoded beat,
 * "Line it up" plays it from bar 1 with a click on every beat to nudge the start by ear. `verify`:
 * the same, put as a question — does the click sit on the kick? — with the guess's runners-up
 * to try, and "Locked in" marks it checked.
 */
function beatSettings(b, isNew, buf, { verify = false } = {}) {
  return new Promise((resolve) => {
    let taps = [], barsTouched = !isNew;
    if (isNew) b.bars = autoBarsOf(b);
    const g = b.guess || {}, tries = [...new Set([...(g.alts || []), g.bpm].filter((t) => t && !nearTempo(t, b.bpm)).map((t) => Math.round(t * 10) / 10))];
    const sh = sheet({
      title: verify ? 'Check the tempo' : isNew ? 'Your beat' : b.name,
      html: `<form class="beatform">
          ${verify ? `<p class="msg">Press play: 4 bars from bar 1 with a click on every beat. Locked in when the click sits on the kicks all the way through — if it drifts, try another tempo; if it’s early or late from the start, nudge bar 1.</p>` : ''}
          <div class="set-row"><div><div class="lbl">Tempo</div><div class="sub">${isNew ? 'Guessed — check it, or tap along' : 'The beat’s own BPM'} · a bar is <span id="bbar"></span></div></div><span class="mrow"><input class="field num" name="bpm" type="number" inputmode="decimal" min="50" max="220" step="0.1" value="${b.bpm}" aria-label="Tempo in BPM"><button type="button" class="btn" data-a="btap">Tap</button></span></div>
          <div class="set-row tfix"><div class="sub">Sounds twice too fast or slow? Verses usually run 16 bars.</div><span class="mrow">${tries.map((t) => `<button type="button" class="btn" data-a="btry" data-v="${t}" title="Another tempo that fits">${t}</button>`).join('')}<button type="button" class="btn" data-a="bhalf" aria-label="Half the tempo">÷2</button><button type="button" class="btn" data-a="bdouble" aria-label="Double the tempo">×2</button></span></div>
          <label class="set-row"><div><div class="lbl">Bar 1 starts at</div><div class="sub">Seconds into the file — skip an intro or silence</div></div><input class="field num" name="offset" type="number" inputmode="decimal" min="0" step="0.01" value="${b.offset}"></label>
          ${buf ? `<div class="set-row lineup"><div><div class="lbl">Line it up</div><div class="sub">Plays bar 1 on with a click on each beat — nudge until the click sits on the kick</div></div>
            <span class="nudge"><button type="button" class="btn" data-a="bprev" aria-label="Play from bar 1 with clicks">${icon('play', 'sm')}</button><button type="button" class="btn" data-a="bn" data-d="-0.05">−50</button><button type="button" class="btn" data-a="bn" data-d="-0.01">−10</button><button type="button" class="btn" data-a="bn" data-d="0.01">+10</button><button type="button" class="btn" data-a="bn" data-d="0.05">+50</button></span></div>` : ''}
          <label class="set-row"><div><div class="lbl">Loop length</div><div class="sub">Bars before it starts over (whole file = <span id="bauto"></span>)</div></div><input class="field num" name="bars" type="number" inputmode="numeric" min="1" max="256" step="1" value="${b.bars}"></label>
          <div class="sheet-actions"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">${verify ? `${icon('check', 'sm')}Locked in` : isNew ? 'Use this beat' : 'Save'}</button></div></form>`,
      actions: {
        // play from bar 1 with clicks on top; nudging while it plays restarts it from the new spot
        bprev: () => { sync0(); if (stopPrev) { stopPrev(); stopPrev = null; return; } preview(); },
        bn: (el) => {
          const v = Math.max(0, Math.min(b.duration - 0.5, Math.round(((+form.elements.offset.value || 0) + +el.dataset.d) * 1000) / 1000));
          form.elements.offset.value = v;
          sync0();
          if (stopPrev) preview();
        },
        btry: (el) => { form.elements.bpm.value = el.dataset.v; sync0(); if (stopPrev) preview(); },
        bhalf: () => { form.elements.bpm.value = Math.round((b.bpm / 2) * 10) / 10; sync0(); if (stopPrev) preview(); },
        bdouble: () => { form.elements.bpm.value = Math.round(b.bpm * 2 * 10) / 10; sync0(); if (stopPrev) preview(); },
        btap: () => {
          const now = performance.now();
          if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
          taps.push(now);
          taps = taps.slice(-8);
          if (taps.length >= 3) { form.elements.bpm.value = Math.round(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1))); sync0(); }
        },
      },
    });
    const form = sh.el.querySelector('form');
    let done = false, stopPrev = null, prevT = 0;
    const bars = verify ? 4 : 2;
    const preview = () => {
      if (stopPrev) stopPrev();
      clearTimeout(prevT);
      stopPrev = audio.previewBeat({ buffer: buf, offset: b.offset, bpm: b.bpm, bars });
      prevT = setTimeout(() => { stopPrev = null; }, ((bars * 240) / b.bpm) * 1000 + 200);
    };
    const sync0 = () => {
      b.bpm = clamp(+form.elements.bpm.value || b.bpm, 50, 220);
      $('#bbar', sh.el).textContent = `${(240 / b.bpm).toFixed(2)} s`;
      b.offset = Math.max(0, Math.min(b.duration - 0.5, +form.elements.offset.value || 0));
      $('#bauto', sh.el).textContent = autoBarsOf(b);
      if (!barsTouched) form.elements.bars.value = autoBarsOf(b);
    };
    form.elements.bpm.addEventListener('input', sync0);
    sync0();
    form.elements.offset.addEventListener('input', sync0);
    form.elements.bars.addEventListener('input', () => { barsTouched = true; });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      sync0();
      b.bars = clamp(Math.round(+form.elements.bars.value || autoBarsOf(b)), 1, 256);
      done = true;
      sh.close();
      resolve(true);
    });
    sh.onclose = () => { if (stopPrev) stopPrev(); clearTimeout(prevT); if (!done) resolve(false); };
  });
}
/**
 * Check a beat's tempo by ear (or set it): saved, logged against the guess, and — when its tempo,
 * bar 1 or loop moved — read again from there. Resolves true when something changed.
 */
async function checkBeat(rec, buf, { verify = true } = {}) {
  buf = buf || await audio.decode(rec.blob);
  const b = { ...rec };
  if (!(await beatSettings(b, false, buf, { verify }))) return false;
  const moved = b.bpm !== rec.bpm || b.offset !== rec.offset || b.bars !== rec.bars;
  Object.assign(rec, { bpm: b.bpm, offset: b.offset, bars: b.bars });
  if (verify) rec.verified = Date.now();
  if (verify || moved) logTiming(rec);
  if (moved) { delete rec.hits; delete rec.wave; await analyseBeat(rec, buf, { redo: true }); } else await db.put('beats', rec);
  toast(verify ? 'Tempo checked ✓' : 'Saved');
  return true;
}

// =====================================================================
// THE LIBRARY PAGE
// =====================================================================
/** Songs on a beat, the last time one changed, and the demos on it that are done. */
function beatUse(id) {
  const songs = S.files.filter((f) => f.track && f.track.id === id);
  return { songs, last: songs.reduce((m, f) => Math.max(m, f.updated || 0), 0), done: songs.filter((f) => f.demo && statusOf(f) === 'done').length };
}
/**
 * How well a beat suits the bars in your bank: their usual syllables a bar at this tempo, against an
 * easy 4–5 syllables a second. 0–1, or null with nothing in the bank.
 */
function beatFit(b) {
  const ns = S.bars.map((x) => syl.count(x.text)).filter((n) => n > 2);
  if (ns.length < 3) return null;
  const s = ns.reduce((a, n) => a + n, 0) / ns.length, rate = s / (240 / b.bpm);
  return Math.exp(-(((rate - 4.5) / 1.4) ** 2));
}
/** A beat to write on: unused ones three times as likely. */
function randomBeat(list) {
  if (!list.length) return null;
  const w = list.map((b) => (beatUse(b.id).songs.length ? 1 / (1 + beatUse(b.id).songs.length) : 3));
  let r = Math.random() * w.reduce((a, x) => a + x, 0);
  for (let i = 0; i < list.length; i++) { r -= w[i]; if (r <= 0) return list[i]; }
  return list[list.length - 1];
}
/** The loudest 8 bars: where a preview starts (the hook, usually — not the intro). */
function loudestBar(b, n = 8) {
  const w = b.wave;
  if (!w || w.length < 4 * n) return 0;
  let best = -1, at = 0;
  for (let s = 0; s + n <= b.bars; s += 4) { let t = 0; for (let i = s * 4; i < (s + n) * 4 && i < w.length; i++) t += w[i]; if (t > best) { best = t; at = s; } }
  return at;
}
let beatPrev = null; // { id, stop }
async function previewLibraryBeat(b) {
  if (beatPrev) { const was = beatPrev.id; beatPrev.stop(); beatPrev = null; beatsChanged(); if (was === b.id) return; }
  let buf;
  try { buf = await audio.decode(b.blob); } catch (e) { toast('Couldn’t play that beat'); return; }
  const from = loudestBar(b), stop = audio.previewBeat({ buffer: buf, offset: b.offset + (from * 240) / b.bpm, bpm: b.bpm, bars: Math.min(8, b.bars - from), click: false });
  const t = setTimeout(() => { if (beatPrev && beatPrev.id === b.id) { beatPrev = null; beatsChanged(); } }, ((Math.min(8, b.bars - from) * 240) / b.bpm) * 1000 + 300);
  beatPrev = { id: b.id, stop: () => { clearTimeout(t); stop(); } };
  beatsChanged();
}

/** A beat's outline and drums, small: its level as bars, and a strip — kick and snare, hats only, nothing. */
function beatMini(b) {
  const w = b.wave || [], cols = 48, out = [];
  for (let c = 0; c < cols && w.length; c++) {
    const a = Math.floor((c * w.length) / cols), z = Math.max(a + 1, Math.floor(((c + 1) * w.length) / cols));
    out.push(Math.max(...w.slice(a, z)));
  }
  const strip = (b.hits || []).map((h) => (/1/.test(h.kick) || /1/.test(h.snare) ? 'd' : /1/.test(h.hat) ? 'h' : ''));
  return `<div class="bt-mini" aria-hidden="true"><div class="bt-w">${out.map((v) => `<i style="height:${Math.round(15 + v * 85)}%"></i>`).join('')}</div>${strip.length ? `<div class="bt-d">${strip.map((k) => `<i class="${k}"></i>`).join('')}</div>` : ''}</div>`;
}
function beatSub(b) {
  const key = beatKey(b), feel = beatFeel(b);
  return [`${b.bpm} BPM${b.verified ? ' ✓' : ''}`, key, feel, plural(b.bars, 'bar'), b.producer && `prod. ${b.producer}`].filter(Boolean).join(' · ');
}
function beatRow(b) {
  const u = beatUse(b.id), playing = beatPrev && beatPrev.id === b.id, reading = beatReading.has(b.id);
  const tags = [
    tempoCheck(b) ? `<button class="tg warn" data-a="btcheck" data-id="${b.id}">Check tempo</button>` : '',
    b.swing && b.swing >= 54 ? `<span class="tg">Swing ${b.swing}%</span>` : '',
    b.has808 ? '<span class="tg">808</span>' : '',
    b.rolls && b.rolls.some((n) => n >= 2) ? '<span class="tg">Hat rolls</span>' : '',
    u.songs.length ? `<span class="tg on">${plural(u.songs.length, 'song')}</span>` : '<span class="tg">Unused</span>',
    ...(b.tags || []).map((t) => `<span class="tg">${esc(t)}</span>`),
  ].join('');
  return `<li class="bt${playing ? ' playing' : ''}" data-id="${b.id}">
    <button class="play bt-play${playing ? ' on' : ''}" data-a="btplay" data-id="${b.id}" aria-label="${playing ? 'Stop' : `Play ${esc(b.name)}`}">${icon(playing ? 'stop' : 'play')}</button>
    <div class="bt-main" data-a="btmore" data-id="${b.id}"><div class="bt-t">${b.fav ? '★ ' : ''}${esc(b.name)}</div><div class="bt-s">${esc(beatSub(b))}${reading ? ' · reading…' : ''}</div>${beatMini(b)}<div class="bt-tags">${tags}</div></div>
    <button class="icon-btn muted" data-a="btmore" data-id="${b.id}" aria-label="Options for ${esc(b.name)}">${icon('more')}</button></li>`;
}

const BEAT_SORTS = [['new', 'Newest'], ['bpm', 'Tempo'], ['used', 'Most used'], ['last', 'Last used'], ['name', 'Name']];
const BPM_RANGES = [['slow', '< 80', 0, 80], ['mid', '80–100', 80, 100], ['up', '100–130', 100, 130], ['fast', '130+', 130, 999]];
function beatsShown(all, v) {
  const q = (v.q || '').trim().toLowerCase(), r = BPM_RANGES.find((x) => x[0] === v.bpm);
  const list = all.filter((b) => (
    (!q || [b.name, b.producer, beatKey(b), beatFeel(b), ...(b.tags || [])].filter(Boolean).join(' ').toLowerCase().includes(q))
    && (v.f !== 'fav' || b.fav) && (v.f !== 'unused' || !beatUse(b.id).songs.length) && (v.f !== 'check' || tempoCheck(b))
    && (!v.feel || beatFeel(b) === v.feel) && (!r || (b.bpm >= r[2] && b.bpm < r[3]))
  ));
  const by = {
    new: (a, b) => (b.created || 0) - (a.created || 0), bpm: (a, b) => a.bpm - b.bpm, name: (a, b) => a.name.localeCompare(b.name),
    used: (a, b) => beatUse(b.id).songs.length - beatUse(a.id).songs.length, last: (a, b) => beatUse(b.id).last - beatUse(a.id).last,
  }[v.sort] || ((a, b) => (b.created || 0) - (a.created || 0));
  return list.sort(by);
}

function Beats() {
  const v = (S.beatView ||= { q: '', f: 'all', feel: null, bpm: null, sort: 'new' });
  const folders = 'webkitdirectory' in document.createElement('input');
  setTop({ back: '#/', title: 'Beats', sub: 'Your beat library', right: `<button class="icon-btn" data-a="btadd" aria-label="Add beats">${icon('plus')}</button>` });
  view.innerHTML = `<div class="page btp">
    <div class="bt-add"><button class="btn" data-a="btadd">${icon('upload', 'sm')}Add beats</button>${folders ? `<button class="btn" data-a="btdir">${icon('folder', 'sm')}Add a folder</button>` : ''}<span class="src">or drop files here</span></div>
    <input type="file" id="btfile" accept="${BEAT_TYPES}" multiple hidden>${folders ? '<input type="file" id="btdirf" webkitdirectory multiple hidden>' : ''}
    <div class="bt-q" id="btq" hidden><div class="mbar"><i id="btqb"></i></div><span id="btqt"></span></div>
    <label class="search sm">${icon('search')}<input id="btsq" type="search" placeholder="Search name, producer, key, feel, tag" autocomplete="off" aria-label="Search your beats" value="${esc(v.q)}"></label>
    <div class="chips bkv scroll" id="btf"></div>
    <div class="chips bkv scroll" id="btf2"></div>
    <ul class="list bt-list" id="btl"></ul>
  </div>`;
  const page = $('.btp'), list = $('#btl');
  let all = [];
  const chips = () => {
    const feels = [...new Set(all.map(beatFeel).filter(Boolean))].sort();
    const n = (f) => all.filter((b) => (f === 'fav' ? b.fav : f === 'unused' ? !beatUse(b.id).songs.length : f === 'check' ? tempoCheck(b) : true)).length;
    $('#btf').innerHTML = [['all', 'All'], ['fav', '★ Favourites'], ['unused', 'Unused'], ['check', 'Check tempo']].filter(([k]) => k === 'all' || n(k))
      .map(([k, l]) => `<button class="chip sm${v.f === k ? ' on' : ''}" data-bf="${k}" aria-pressed="${v.f === k}">${l}${k === 'all' ? '' : ` <small>${n(k)}</small>`}</button>`).join('')
      + `<span class="grow"></span><button class="chip sm" id="btsort">${icon('flow', 'sm')}<span>${BEAT_SORTS.find((s) => s[0] === v.sort)[1]}</span></button>`;
    $('#btf2').innerHTML = BPM_RANGES.map(([k, l]) => `<button class="chip sm${v.bpm === k ? ' on' : ''}" data-bb="${k}" aria-pressed="${v.bpm === k}">${l}</button>`).join('')
      + feels.map((f) => `<button class="chip sm${v.feel === f ? ' on' : ''}" data-bfl="${esc(f)}" aria-pressed="${v.feel === f}">${esc(f)}</button>`).join('');
  };
  const draw = () => {
    if (!list.isConnected) return;
    all = beatsCache || [];
    chips();
    const shown = beatsShown(all, v);
    list.innerHTML = shown.length ? shown.map(beatRow).join('')
      : `<li>${all.length ? empty('search', 'No beats match', 'Try another filter.') : empty('drum', 'No beats yet', 'Add your beats — MP3, WAV, M4A, even a folder of them. Each one is read for its tempo, key, drums and where it changes.')}</li>`;
    const q = $('#btq');
    q.hidden = !BQ.running;
    if (BQ.running) {
      $('#btqb').style.width = `${Math.round((BQ.done / Math.max(1, BQ.total)) * 100)}%`;
      $('#btqt').textContent = `Reading ${Math.min(BQ.done + 1, BQ.total)} of ${BQ.total} · ${BQ.cur}`;
    }
  };
  S.beatsDraw = draw;
  onLeave(() => { S.beatsDraw = null; if (beatPrev) { beatPrev.stop(); beatPrev = null; } });
  loadBeats().then(() => { S.beatN = beatsCache.length; draw(); catchUpBeats(); });
  draw();

  $('#btsq').addEventListener('input', (e) => { v.q = e.target.value; draw(); });
  page.addEventListener('click', (e) => {
    const f = e.target.closest('[data-bf]'), bb = e.target.closest('[data-bb]'), fl = e.target.closest('[data-bfl]');
    if (f) v.f = f.dataset.bf;
    else if (bb) v.bpm = v.bpm === bb.dataset.bb ? null : bb.dataset.bb;
    else if (fl) v.feel = v.feel === fl.dataset.bfl ? null : fl.dataset.bfl;
    else if (e.target.closest('#btsort')) { const i = BEAT_SORTS.findIndex((s) => s[0] === v.sort); v.sort = BEAT_SORTS[(i + 1) % BEAT_SORTS.length][0]; }
    else return;
    buzz(6);
    draw();
  });
  $('#btfile').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) importBeatFiles(fs); });
  if (folders) $('#btdirf').addEventListener('change', (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) importBeatFiles(fs); });
  // drop files or whole folders anywhere on the page
  page.addEventListener('dragover', (e) => { e.preventDefault(); page.classList.add('drop'); });
  page.addEventListener('dragleave', (e) => { if (e.target === page) page.classList.remove('drop'); });
  page.addEventListener('drop', async (e) => { e.preventDefault(); page.classList.remove('drop'); importBeatFiles(await filesFromDrop(e.dataTransfer)); });

  VA.btadd = () => $('#btfile').click();
  VA.btdir = () => $('#btdirf').click();
  VA.btplay = (el) => { const b = beatsCache.find((x) => x.id === el.dataset.id); if (b) previewLibraryBeat(b); };
  VA.btcheck = async (el) => { const b = beatsCache.find((x) => x.id === el.dataset.id); if (b && (await checkBeat(b))) draw(); };
  VA.btmore = (el) => { const b = beatsCache.find((x) => x.id === el.dataset.id); if (b) beatMenu(b, draw); };
}

/** Everything for one beat: write on it, check it, describe it, see where it's used. */
function beatMenu(b, after) {
  const u = beatUse(b.id), g = b.guess || {};
  sheet({
    title: b.name,
    items: [
      { label: 'New song on this beat', icon: 'file', hint: 'At its tempo', onClick: () => songOnBeat(b) },
      { label: 'Demo song on this beat', icon: 'flow', hint: 'Its sections laid out, filled from your bank', onClick: () => demoSetup({ track: b.id }) },
      { label: 'Freewrite on this beat', icon: 'pen', onClick: () => newFreewrite({ track: b.id, bpm: b.bpm }) },
      { label: b.verified ? 'Tempo checked ✓' : 'Check the tempo', icon: 'metro', hint: b.verified ? `${b.bpm} BPM, by ear — check again` : g.bpm ? `Heard ${g.bpm} BPM${g.conf != null ? `, ${g.conf < 0.12 ? 'not sure' : g.conf < 0.3 ? 'fairly sure' : 'sure'}` : ''} · 4 bars with a click` : '4 bars with a click', onClick: async () => { if (await checkBeat(b)) after(); } },
      { label: 'Tempo, start and loop', icon: 'edit', onClick: async () => { if (await checkBeat(b, null, { verify: false })) after(); } },
      { label: `Feel: ${beatFeel(b) || 'not sure'}`, icon: 'drum', hint: b.feel ? 'Set by you' : 'From where the drums land — change it', onClick: () => feelSheet(b, after) },
      { label: 'Tags & mood…', icon: 'sparkle', hint: (b.tags || []).join(', ') || 'Dark, chill, hype…', onClick: () => beatTagSheet(b, after) },
      { label: b.fav ? 'Unfavourite' : 'Favourite', icon: 'check', onClick: async () => { b.fav = !b.fav; await db.put('beats', b); after(); } },
      { label: 'Rename', icon: 'edit', onClick: async () => { const nm = await ask({ title: 'Rename beat', value: b.name }); if (nm) { b.name = nm; await db.put('beats', b); beatLite(b); after(); } } },
      { label: u.songs.length ? `On ${plural(u.songs.length, 'song')}` : 'Not on a song yet', icon: 'project', hint: u.songs.length ? `${u.done ? `${plural(u.done, 'demo')} done · ` : ''}takes and songs` : 'Write one on it', onClick: () => beatStats(b) },
      { label: 'Read it again', icon: 'loop', hint: S.settings.beatHQ ? 'With high-accuracy drums' : 'Tempo kept; drums, key and the rest again', onClick: () => beatJob(b.name, async () => { await analyseBeat(b, null, { redo: true }); }) },
      { label: 'Delete beat', icon: 'trash', danger: true, hint: u.songs.length ? `${plural(u.songs.length, 'song')} go back to drum patterns` : '', onClick: () => deleteBeat(b, after) },
    ],
  });
}
async function songOnBeat(b) {
  const p = await scratchProject(), now = Date.now();
  const f = normFile({ id: FP.uid(), projectId: p.id, folderId: null, title: 'Untitled', created: now, updated: now, bpm: b.bpm, beat: { def: patternsSorted()[0]?.id || 'p-boombap', bars: {} } });
  f.track = { id: b.id, drums: false };
  S.files.push(f);
  await db.put('files', f);
  go(`#/e/${f.id}`);
}
function feelSheet(b, after) {
  sheet({
    title: 'Feel',
    items: [
      { label: `Auto: ${b.feelGuess || 'not sure'}`, icon: 'sparkle', on: !b.feel, onClick: async () => { delete b.feel; await db.put('beats', b); after(); } },
      ...BEAT_FEELS.map((x) => ({ label: x, icon: 'drum', on: b.feel === x, onClick: async () => { b.feel = x; await db.put('beats', b); after(); } })),
    ],
  });
}
function beatTagSheet(b, after) {
  b.tags = b.tags || [];
  const used = () => [...new Set([...BEAT_MOODS, ...(beatsCache || []).flatMap((x) => x.tags || [])])];
  const sh = sheet({
    title: 'Tags & mood',
    html: `<div class="chips" id="btgs"></div><div class="sheet-actions"><button class="btn" data-a="btgnew">${icon('plus', 'sm')}New tag</button><button class="btn primary" data-close>Done</button></div>`,
    actions: {
      btgnew: async () => {
        const t = (await ask({ title: 'New tag', placeholder: 'Summer, battle, for the EP…', ok: 'Add' }) || '').trim();
        if (t && !b.tags.includes(t)) { b.tags.push(t); await db.put('beats', b); draw(); }
      },
    },
  });
  const draw = () => { $('#btgs', sh.el).innerHTML = used().map((t) => `<button class="chip${b.tags.includes(t) ? ' on' : ''}" data-t="${esc(t)}" aria-pressed="${b.tags.includes(t)}">${esc(t)}</button>`).join(''); };
  $('#btgs', sh.el).addEventListener('click', async (e) => {
    const c = e.target.closest('[data-t]');
    if (!c) return;
    const t = c.dataset.t;
    b.tags = b.tags.includes(t) ? b.tags.filter((x) => x !== t) : [...b.tags, t];
    await db.put('beats', b);
    draw();
  });
  sh.onclose = after;
  draw();
}
/** Where a beat's been used: its songs (open one), how many takes, how many demos done. */
async function beatStats(b) {
  const u = beatUse(b.id);
  if (!u.songs.length) { songOnBeat(b); return; }
  const takes = (await Promise.all(u.songs.map((f) => db.byIndex('recordings', 'fileId', f.id)))).map((r) => r.length);
  sheet({
    title: `On ${plural(u.songs.length, 'song')}`,
    items: u.songs.sort(byUpd).map((f, i) => ({ label: f.title, icon: isFreewrite(f) ? 'pen' : 'file', hint: [statusOf(f) === 'done' ? 'Done' : f.demo ? 'Demo' : '', takes[u.songs.indexOf(f)] ? plural(takes[u.songs.indexOf(f)], 'take') : '', `${ago(f.updated)}`].filter(Boolean).join(' · '), onClick: () => go(`#/e/${f.id}`) })),
  });
}
async function deleteBeat(b, after) {
  const u = beatUse(b.id);
  if (!(await confirmBox({ title: 'Delete beat?', message: `“${b.name}” will be deleted${u.songs.length ? `, and ${plural(u.songs.length, 'song')} on it go back to drum patterns` : ''}. Their lyrics stay.`, ok: 'Delete', danger: true }))) return;
  for (const f of u.songs) { delete f.track; await saveNow('files', f); }
  await db.del('beats', b.id);
  beatsCache = (beatsCache || []).filter((x) => x !== b);
  S.beatsLite = (S.beatsLite || []).filter((x) => x.id !== b.id);
  S.beatN = beatsCache.length;
  toast('Beat deleted');
  after();
}
GA.beats = () => go('#/beats');

// =====================================================================
// HOW GOOD THE ANALYSIS IS — Settings → Beat analysis
// =====================================================================
async function beatReport() {
  const log = await getBeatLog();
  const pct = (a, n) => (n ? `${Math.round((a / n) * 100)}%` : '—');
  const t = Object.values(log.tempo), v = t.map((x) => FP.beatscan.tempoVerdict(x.g, x.f));
  const exact = v.filter((x) => x === 'exact').length, octave = v.filter((x) => x === 'double' || x === 'half').length;
  const off = Object.values(log.offset).map((x) => x.ms).sort((a, b) => a - b), medOff = off.length ? off[Math.floor(off.length / 2)] : null;
  const c = Object.values(log.cuts), kept = c.reduce((a, x) => a + x.kept, 0), found = c.reduce((a, x) => a + x.found, 0);
  const d = Object.values(log.drums), tp = d.reduce((a, x) => a + x.tp, 0), fp = d.reduce((a, x) => a + x.fp, 0), fn = d.reduce((a, x) => a + x.fn, 0);
  const f1 = tp ? (2 * tp) / (2 * tp + fp + fn) : null;
  const sh = sheet({
    title: 'Beat analysis',
    html: `<p class="msg">How often the beat reading got it right, scored against what you checked and corrected. Nothing leaves this device.</p>
      <div class="tiles">
        <div><b>${pct(exact, t.length)}</b><span>tempo spot on${t.length ? ` · ${t.length} checked` : ''}</span></div>
        <div><b>${medOff == null ? '—' : `${medOff} ms`}</b><span>bar 1, usually off by</span></div>
        <div><b>${pct(found, kept)}</b><span>of your section changes suggested${kept ? ` · ${kept}` : ''}</span></div>
        <div><b>${f1 == null ? '—' : `${Math.round(f1 * 100)}%`}</b><span>drum hits right${d.length ? ` · ${d.length} fix${d.length === 1 ? '' : 'es'}` : ''}</span></div>
      </div>
      ${t.length ? `<p class="src">Tempo: ${exact} spot on, ${octave} at half or double speed, ${t.length - exact - octave} other.${log.bias ? ` Suggested cuts now land ${Math.abs(log.bias)} bar${Math.abs(log.bias) === 1 ? '' : 's'} ${log.bias > 0 ? 'later' : 'earlier'} — learnt from where you put yours.` : ''}</p>` : '<p class="src">Check a beat’s tempo in Beats, mark its sections, or fix a drum in its Beat panel — each one counts here.</p>'}
      <label class="set-row"><div><div class="lbl">High-accuracy drums</div><div class="sub">Separates the drums from the rest before reading them. Slower — seconds a beat — and done once.</div></div><input type="checkbox" class="switch" id="bhq" ${S.settings.beatHQ ? 'checked' : ''}></label>
      <div class="sheet-actions"><button class="btn" data-a="brall">${icon('loop', 'sm')}Read every beat again</button></div>`,
    actions: {
      brall: async () => {
        sh.close();
        const all = await loadBeats();
        all.forEach((b) => beatJob(b.name, () => analyseBeat(b, null, { redo: true })));
        go('#/beats');
      },
    },
  });
  $('#bhq', sh.el).addEventListener('change', (e) => { S.settings.beatHQ = e.target.checked; saveSettings(); toast(e.target.checked ? 'New beats get high-accuracy drums — Read every beat again for the rest' : 'Back to the quick drum reading'); });
}
