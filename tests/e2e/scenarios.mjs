// End-to-end scenarios. `run` executes in the page (window.E2E has the helpers); `check` runs in Node.
// Scenarios marked `audio` need a running audio clock and are skipped where there isn't one.

export default [
  {
    name: 'editing: push across bars, shift preview, pause to replace, undo, cancel, print',
    async run() {
      const { sleep, bars, steps, cell, type, drag, menu } = E2E;
      const out = {};
      await E2E.openSong(); await sleep(100);
      // a full bar at the end of the song
      document.querySelector('[data-a="add-bar"]').click(); await sleep(150);
      await type('a b c d e f g h i j k l m n o p');
      const n = bars().length;
      out.full = steps(bars()[n - 1]);
      // a 2-syllable word over "c" pushes everything along; "p" carries into a new bar
      cell(bars()[n - 1], 2).click(); await sleep(100);
      await type('yellow ');
      out.afterType = [steps(bars()[n - 1]), steps(bars()[n])];
      // drag "a" onto "b": the words slide along as a preview, and dropping shifts them
      await drag(cell(bars()[n - 1], 0), cell(bars()[n - 1], 1), {
        during: async () => { await sleep(80); out.preview = { badge: document.querySelector('.drag-ghost .gb')?.textContent, sliding: document.querySelectorAll('.cell.fly').length }; },
      });
      out.noQuestion = !document.querySelector('.sheet-wrap');
      out.afterShift = [steps(bars()[n - 1]), steps(bars()[n])];
      // drag "yel-" onto "n" and pause there: replace
      const L = bars()[n - 1], ks = [...L.querySelectorAll('.ct')].map((c) => c.textContent);
      await drag(cell(L, ks.indexOf('yel-')), cell(L, ks.indexOf('n')), {
        during: async () => { await sleep(800); out.pausedBadge = document.querySelector('.drag-ghost .gb')?.textContent; },
      });
      out.afterReplace = steps(bars()[n - 1]);
      out.toast = document.querySelector('#toast').textContent;
      // the message's Undo puts it back; Ctrl+Shift+Z redoes it
      E2E.toastAct().click(); await sleep(250);
      out.undone = steps(bars()[n - 1]);
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })); await sleep(250);
      out.redone = steps(bars()[n - 1]);
      // dropping off the grid cancels
      await drag(cell(bars()[n - 1], 1), document.querySelector('#stat'));
      out.afterCancel = steps(bars()[n - 1]);
      // print sheet
      window.print = () => { window.__printed = true; };
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      menu(/Share & export/).click(); await sleep(350);
      menu(/Print/).click(); await sleep(200);
      out.print = { called: !!window.__printed, title: document.querySelector('#print h1')?.textContent, bold: document.querySelector('#print p b')?.textContent };
      return out;
    },
    check(r, assert) {
      assert.equal(r.full, 'a b c d e f g h i j k l m n o p');
      assert.deepEqual(r.afterType, ['a b yel- low d e f g h i j k l m n o', 'p · · · · · · · · · · · · · · ·']);
      assert.deepEqual(r.preview, { badge: 'Shift', sliding: 15 });
      assert.ok(r.noQuestion, 'a drop no longer asks');
      assert.deepEqual(r.afterShift, ['· a b yel- low d e f g h i j k l m n', 'o p · · · · · · · · · · · · · ·']);
      assert.equal(r.pausedBadge, 'Replace');
      assert.equal(r.afterReplace, '· a b · low d e f g h i j k l m yel-');
      assert.match(r.toast, /^Replaced “n”Undo$/);
      assert.equal(r.undone, '· a b yel- low d e f g h i j k l m n');
      assert.equal(r.redone, r.afterReplace);
      assert.equal(r.afterCancel, r.afterReplace);
      assert.deepEqual(r.print, { called: true, title: 'Late Night', bold: 'LATE' });
    },
  },

  {
    name: 'record: count-in, words onto the steps, playback in time, write again, export with the beat',
    audio: true,
    async run() {
      const { sleep, bars, steps } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      await E2E.openSong(); await sleep(100);
      const ctx = FP.audio.ensure();
      const PHRASE = 'late night pen tight city lights glow', STEPS = [0, 2, 4, 6, 8, 10, 12, 14];
      let t0 = 0;
      // the mic: a take with a voice-like burst on bar 1 steps 1, 3, 5 … of the real beat clock
      FP.rec.supported = () => true;
      FP.rec.start = async () => { t0 = ctx.currentTime; };
      FP.rec.stop = async () => {
        const log = FP.audio.timeline().log.filter((e) => e.bar === 0);
        const rate = 22050, dur = ctx.currentTime - t0;
        const off = new OfflineAudioContext(1, Math.ceil(dur * rate), rate);
        for (const k of STEPS) {
          const at = log.find((e) => e.step === k).t - t0 + FP.audio.latency() + 0.02;
          const o = off.createOscillator(), g = off.createGain();
          o.type = 'sawtooth'; o.frequency.value = 180;
          g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.5, at + 0.02); g.gain.setValueAtTime(0.5, at + 0.12); g.gain.linearRampToValueAtTime(0, at + 0.16);
          o.connect(g).connect(off.destination); o.start(at); o.stop(at + 0.2);
        }
        return { blob: E2E.wav((await off.startRendering()).getChannelData(0), rate), duration: dur, mime: 'audio/wav', t0 };
      };
      // speech recognition hears the phrase
      FP.voice.supported = () => true;
      FP.voice.start = () => true;
      FP.voice.stop = async () => ({ phrases: [{ text: PHRASE, tFirst: t0 + 3.5, tLast: t0 + 5.6 }], error: null });

      const out = { barsBefore: bars().length };
      document.querySelector('#drec').click(); await sleep(250);
      out.countLabel = document.querySelector('#rlabel').textContent;
      await sleep(6300); // the count-in bar, then bar 1
      document.querySelector('#drec').click();
      await E2E.until(() => /written into/.test(document.querySelector('#toast').textContent)); await sleep(200);
      out.barsAfter = bars().length;
      out.written = steps(bars()[bars().length - 1]);
      out.toast = document.querySelector('#toast').textContent;
      // play the take back: the beat comes back and the grid follows the words
      E2E.dock(/Takes/).click(); await sleep(400);
      document.querySelector('.take [data-a="tplay"]').click(); await sleep(4000);
      out.playing = FP.audio.state();
      const now = document.querySelector('.cell.now');
      out.followed = now ? steps(now.closest('.blk')) : null;
      document.querySelector('.take [data-a="tplay"]').click(); await sleep(200);
      out.stopped = !FP.audio.state().playing && !document.querySelector('.cell.now');
      // write its words again
      document.querySelector('.take [data-a="tmore"]').click(); await sleep(300);
      const toastBefore = document.querySelector('#toast').textContent;
      E2E.menu(/Write its words/).click();
      await E2E.until(() => { const t = document.querySelector('#toast').textContent; return t !== toastBefore && /written into/.test(t); }); await sleep(200);
      out.again = steps(bars()[bars().length - 1]);
      out.barsFinal = bars().length;
      // export it with the beat: the mix must hold the drums, lined up with how they were heard
      let saved = null;
      window.download = (name, blob) => { saved = { name, blob }; };
      document.querySelector('.take [data-a="tmore"]').click(); await sleep(300);
      E2E.menu(/Export with the beat/).click(); await sleep(350);
      out.mixOpts = { vocal: document.querySelector('#mvoc .on').textContent, choices: [...document.querySelectorAll('#mvoc button')].map((b) => b.textContent), target: document.querySelector('#mtgt .on').textContent };
      document.querySelector('.sheet [data-a="mgo"]').click();
      for (let i = 0; i < 100 && !document.querySelector('.sheet [data-a="msave"]'); i++) await sleep(100);
      out.mixLevel = document.querySelector('.sheet .mlev')?.textContent;
      out.mixSaid = [...document.querySelectorAll('.sheet .mrep li')].map((li) => li.textContent);
      // mixed against original, at the same loudness
      document.querySelector('.sheet [data-a="abplay"]').click(); await sleep(300);
      document.querySelector('#absel [data-v="raw"]').click(); await sleep(150);
      out.ab = { playing: document.querySelector('.sheet [data-a="abplay"]').classList.contains('on'), picked: document.querySelector('#absel .on').textContent };
      document.querySelector('.sheet [data-a="abplay"]').click(); await sleep(100);
      out.ab.stopped = !document.querySelector('.sheet [data-a="abplay"]').classList.contains('on');
      document.querySelector('.sheet [data-a="msave"]').click(); await sleep(200);
      out.mixName = saved && saved.name;
      const ctxA = FP.audio.ensure();
      // read at the file's own rate (44.1 kHz): resampling to the device's rate would add its own overshoot
      const at44 = new OfflineAudioContext(2, 1, 44100);
      const mix = await new Promise((r, j) => saved.blob.arrayBuffer().then((d) => at44.decodeAudioData(d, r, j)));
      const take = await (await new Promise((r) => { const q = indexedDB.open('flowpad'); q.onsuccess = () => { const g = q.result.transaction('recordings').objectStore('recordings').getAll(); g.onsuccess = () => r(g.result[0]); }; })).blob.arrayBuffer().then((d) => new Promise((r, j) => ctxA.decodeAudioData(d, r, j)));
      const tl = (await new Promise((r) => { const q = indexedDB.open('flowpad'); q.onsuccess = () => { const g = q.result.transaction('recordings').objectStore('recordings').getAll(); g.onsuccess = () => r(g.result[0].timing); }; }));
      // Boom Bap kicks on steps 1, 8, 11 of each bar — step 8 (index 7) is odd, where the voice is silent
      const kick = tl.log.find((e) => e.bar === 0 && e.step === 7).t + (tl.lat || 0) + 0.02;
      const rms = (buf, a, b) => { const x = buf.getChannelData(0), r = buf.sampleRate; let s2 = 0, n = 0; for (let i = Math.floor(a * r); i < Math.floor(b * r); i++) { s2 += x[i] * x[i]; n++; } return Math.sqrt(s2 / Math.max(1, n)); };
      // where the voice is silent, the first sound in the mix is the kick: when does it start?
      let onset = null;
      for (let a = kick - 0.004; a < kick + 0.08; a += 0.005) if (rms(mix, a, a + 0.005) > 0.05) { onset = a; break; }
      out.mix = {
        seconds: +mix.duration.toFixed(1), takeSeconds: +take.duration.toFixed(1), channels: mix.numberOfChannels,
        kickOffMs: onset == null ? null : Math.round((onset - kick) * 1000),
        kickNotInTake: rms(take, kick, kick + 0.06) < 0.01,
        // mastered: at the loudness target, peaks under −1 dB
        lufs: +FP.mix.loudness([mix.getChannelData(0), mix.getChannelData(1)], mix.sampleRate).toFixed(1),
        peakDb: +FP.mix.toDb(Math.max(...[0, 1].map((c) => mix.getChannelData(c).reduce((m, x) => Math.max(m, Math.abs(x)), 0)))).toFixed(2),
      };
      return out;
    },
    check(r, assert) {
      const WORDS = 'late · night · pen · tight · ci- · ty · lights · glow ·';
      assert.equal(r.countLabel, '4');
      assert.equal(r.barsAfter, r.barsBefore + 1);
      assert.equal(r.written, WORDS);
      assert.match(r.toast, /7 words written into 1 bar/);
      assert.deepEqual(r.playing, { playing: true, kind: 'take' });
      assert.equal(r.followed, WORDS);
      assert.ok(r.stopped);
      assert.equal(r.again, WORDS);
      assert.equal(r.barsFinal, r.barsAfter + 1);
      assert.match(r.mixName, /\(with beat\)\.wav$/);
      assert.equal(r.mix.channels, 2);
      assert.ok(Math.abs(r.mix.seconds - r.mix.takeSeconds) <= 0.5, `mix ${r.mix.seconds}s vs take ${r.mix.takeSeconds}s`);
      assert.ok(r.mix.kickNotInTake, 'the voice-only take is silent where the kick lands');
      assert.ok(r.mix.kickOffMs != null && Math.abs(r.mix.kickOffMs) <= 20, `the kick should start where it was heard (off by ${r.mix.kickOffMs} ms)`);
      assert.deepEqual(r.mixOpts, { vocal: 'Clean', choices: ['Raw', 'Clean', 'Radio', 'Lo-fi'], target: 'Streaming' });
      assert.deepEqual(r.ab, { playing: true, picked: 'Original', stopped: true });
      // the test take is very spiky (tone bursts over a drum pattern): where reaching −14 would take
      // crushing it, the mix stops short — and must say so
      assert.match(r.mixLevel, /^-1[345]\.\d LUFS · peak -1\.\d dB$/);
      assert.ok(Math.abs(r.mix.lufs - -14) <= 0.6 || r.mixSaid.some((x) => /^Kept a little under the target/.test(x)), `mix at ${r.mix.lufs} LUFS, said ${JSON.stringify(r.mixSaid)}`);
      assert.ok(r.mix.peakDb <= -0.9, `mix peaks at ${r.mix.peakDb} dB`);
      assert.ok(r.mixSaid.some((x) => /^The beat dips 3 dB/.test(x)), JSON.stringify(r.mixSaid));
    },
  },

  {
    name: 'beat on iPhone: MP3s and videos in the picker, a silent video refused, sound past the silent switch',
    async run() {
      const { sleep } = E2E;
      // Safari's audio session, stood in for: the app asks to play like a music app
      Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' }, configurable: true });
      await E2E.openSong(); await sleep(100);
      E2E.dock(/Beat/).click(); await sleep(300);
      const out = { accept: document.querySelector('#tfile').accept.split(',') };
      FP.audio.ensure();
      out.session = navigator.audioSession.type;
      // a "movie" whose sound decodes to silence: a message, and no beat
      const silent = E2E.wav(new Float32Array(22050 * 3), 22050);
      E2E.choose(document.querySelector('#tfile'), new File([silent], 'clip.mp4', { type: 'video/mp4' })); await sleep(1200);
      out.toast = document.querySelector('#toast').textContent;
      out.noForm = !document.querySelector('.beatform');
      out.noBeat = !document.querySelector('.trackbox') && !!document.querySelector('[data-a="timport"]');
      return out;
    },
    check(r, assert) {
      for (const t of ['.mp3', 'audio/mpeg', '.m4a', '.wav', 'video/mp4', '.mov']) assert.ok(r.accept.includes(t), `the picker offers ${t}`);
      assert.equal(r.session, 'playback');
      assert.match(r.toast, /No sound found in that video/);
      assert.ok(r.noForm && r.noBeat);
    },
  },

  {
    name: 'beat: import, tempo guess, line up bar 1, drums layer, remove',
    audio: true,
    async run() {
      const { sleep } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      await E2E.openSong(); await sleep(100);
      // 4 bars at 90 BPM, a kick on every beat
      const rate = 22050, dur = (4 * 240) / 90, off = new OfflineAudioContext(1, Math.ceil(dur * rate), rate);
      for (let b = 0; b < 16; b++) {
        const t = (b * 60) / 90, o = off.createOscillator(), g = off.createGain();
        o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
        g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        o.connect(g).connect(off.destination); o.start(t); o.stop(t + 0.32);
      }
      const wav = E2E.wav((await off.startRendering()).getChannelData(0), rate);
      E2E.dock(/Beat/).click(); await sleep(300);
      const out = { dotsBefore: document.querySelectorAll('.cell .dr i').length };
      E2E.choose(document.querySelector('#tfile'), new File([wav], 'loop.wav', { type: 'audio/wav' })); await E2E.until(() => document.querySelector('.beatform')); await sleep(100);
      out.guessed = document.querySelector('.beatform [name=bpm]')?.value;
      document.querySelector('.sheet [data-close]').click(); await sleep(300);
      E2E.choose(document.querySelector('#tfile'), new File([wav], 'Night Drive 90bpm.wav', { type: 'audio/wav' })); await E2E.until(() => document.querySelector('.beatform')); await sleep(100);
      const form = document.querySelector('.beatform');
      out.form = { bpm: form.elements.bpm.value, bars: form.elements.bars.value };
      // line it up: two nudges of +10 ms, and a listen
      [...form.querySelectorAll('[data-a="bn"]')].find((b) => b.dataset.d === '0.01').click();
      [...form.querySelectorAll('[data-a="bn"]')].find((b) => b.dataset.d === '0.01').click();
      form.querySelector('[data-a="bprev"]').click(); await sleep(300);
      out.nudged = form.elements.offset.value;
      form.querySelector('[data-a="bprev"]').click(); // stop
      form.requestSubmit(); await sleep(600);
      out.trackbox = document.querySelector('.trackbox .tsub')?.textContent;
      // the beat's own drums under the bars, once they've been heard (in the background)
      for (let i = 0; i < 60 && !document.querySelector('.cell .dr .k'); i++) await sleep(100);
      out.beatKicks = [...E2E.bars()[0].querySelectorAll('.cell')].map((c, k) => (c.querySelector('.dr .k') ? k : -1)).filter((k) => k >= 0);
      out.beatOther = document.querySelectorAll('.cell .dr .s, .cell .dr .h').length;
      document.querySelector('#dplay').click(); await sleep(1200);
      out.playing = FP.audio.state().playing;
      document.querySelector('#dplay').click(); await sleep(200);
      document.querySelector('#tdrums').click(); await sleep(200);
      out.dotsWithDrums = document.querySelectorAll('.cell .dr i').length;
      document.querySelector('[data-a="tmenu"]').click(); await sleep(300);
      E2E.menu(/Remove beat/).click(); await sleep(400);
      out.removed = !document.querySelector('.trackbox') && !!document.querySelector('[data-a="timport"]');
      return out;
    },
    check(r, assert) {
      assert.ok(r.dotsBefore > 0);
      assert.equal(r.guessed, '90');
      assert.deepEqual(r.form, { bpm: '90', bars: '4' });
      assert.equal(r.nudged, '0.02');
      assert.match(r.trackbox, /^90 BPM · (.+ · )?4-bar loop$/, r.trackbox);
      assert.deepEqual(r.beatKicks, [0, 4, 8, 12], 'a kick on every beat, heard in the beat');
      assert.equal(r.beatOther, 0, 'and nothing else: the beat is only kicks');
      assert.equal(r.playing, true);
      assert.equal(r.dotsWithDrums, r.dotsBefore);
      assert.ok(r.removed);
    },
  },

  {
    name: 'sections: marked by hand — drag and name, Mark at a tapped bar and while playing, join, lay the song out',
    audio: true,
    async run() {
      const { sleep } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      await E2E.openSong(); await sleep(100);
      const parts = [['pad', 4], ['verse', 8], ['hook', 8], ['verse', 8], ['hook', 8], ['pad', 4]];
      const bar = 240 / 90, beat = 60 / 90, rate = 22050;
      const off = new OfflineAudioContext(1, Math.ceil(40 * bar * rate), rate);
      const note = (type, freq, t, len, gain, f2) => {
        const o = off.createOscillator(), g = off.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + 0.15);
        g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + len);
        o.connect(g).connect(off.destination); o.start(t); o.stop(t + len + 0.02);
      };
      let b0 = 0;
      for (const [kind, n] of parts) {
        for (let b = b0; b < b0 + n; b++) {
          const t = b * bar;
          if (kind === 'pad') { note('sine', 220, t, bar * 0.95, 0.05); continue; }
          for (let q = 0; q < 4; q++) note('sine', 110, t + q * beat, 0.3, 0.8, 45);
          for (const q of [1, 3]) note('triangle', 200, t + q * beat, 0.15, 0.4);
          if (kind === 'hook') {
            for (const fq of [261, 329, 392]) note('sawtooth', fq, t, bar * 0.9, 0.12);
            for (let e = 0; e < 8; e++) note('square', 6000, t + (e * beat) / 2, 0.04, 0.06);
          }
        }
        b0 += n;
      }
      const wav = E2E.wav((await off.startRendering()).getChannelData(0), rate);
      E2E.dock(/Beat/).click(); await sleep(300);
      const out = { barsBefore: E2E.bars().length };
      E2E.choose(document.querySelector('#tfile'), new File([wav], 'Test Beat 90bpm.wav', { type: 'audio/wav' })); await E2E.until(() => document.querySelector('.beatform')); await sleep(100);
      document.querySelector('.beatform').requestSubmit(); await sleep(400);
      out.toast = document.querySelector('#toast').textContent;
      out.noOffer = !document.querySelector('.sheet [data-a="go"]'); // nothing guesses the sections any more
      for (let i = 0; i < 80 && !document.querySelector('#tlw i'); i++) await sleep(100);
      out.tip = !!document.querySelector('.tl-tip');
      out.lanes = document.querySelectorAll('.tl-lane').length;
      const w = () => document.querySelector('#tlw');
      const at = (b) => { const r = w().getBoundingClientRect(); return { x: r.left + ((b + 0.5) / 40) * r.width, y: r.top + 10 }; };
      const ev = (type, b) => { const p = at(b); w().dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: p.x, clientY: p.y, pointerId: 1 })); };
      const tap = async (b) => { ev('pointerdown', b); ev('pointerup', b); await sleep(150); };
      const marked = () => [...document.querySelectorAll('#struct .sseg')].map((x) => `${x.querySelector('b').textContent} ${x.querySelector('span').textContent}`).join(' | ');
      // naming a part offers to name the parts that sound like it the same: noted, and said no to here
      const offers = [];
      const name = async (n) => {
        [...document.querySelectorAll('[data-a="tlname"]')].find((b) => b.dataset.n === n).click(); await sleep(250);
        const yes = document.querySelector('.sheet [data-a="lkyes"]');
        if (yes) { offers.push(`${n}: ${yes.closest('.sheet').querySelector('.msg').textContent}`); yes.closest('.sheet').querySelector('[data-close]').click(); await sleep(300); }
      };
      // drag across bars 1–4, name them
      ev('pointerdown', 0); ev('pointermove', 1.5); ev('pointermove', 3); ev('pointerup', 3); await sleep(150);
      await name('Intro');
      out.introOffer = offers[0];
      out.afterIntro = marked();
      // tap bar 13 and Mark: a cut there
      await tap(12);
      document.querySelector('[data-a="tlmark"]').click(); await sleep(250);
      out.afterMark = marked();
      // play from bar 21 and Mark while it plays: a cut at the bar that's playing
      await tap(20);
      document.querySelector('[data-a="tlplay"]').click(); await sleep(900);
      document.querySelector('[data-a="tlmark"]').click(); await sleep(250);
      document.querySelector('[data-a="tlplay"]').click(); await sleep(200);
      out.afterLiveMark = marked();
      // name the pieces by tapping them
      document.querySelectorAll('#struct .sseg')[1].click(); await sleep(150); await name('Verse');
      document.querySelectorAll('#struct .sseg')[2].click(); await sleep(150); await name('Hook');
      out.named = marked();
      // join the hook to the verse, then undo it
      document.querySelectorAll('#struct .sseg')[2].click(); await sleep(150);
      document.querySelector('[data-a="tlmerge"]').click(); await sleep(250);
      out.joined = marked();
      E2E.toastAct().click(); await sleep(300);
      out.unjoined = marked();
      // lay the song out to the marks
      document.querySelector('[data-a="slayout"]').click(); await sleep(300);
      out.offer = document.querySelector('.sheet .msg')?.textContent;
      document.querySelector('.sheet [data-a="go"]').click(); await sleep(600);
      out.labels = [...document.querySelectorAll('.blk.label')].map((l) => l.textContent).join(' | ');
      // the song's bars (a run of empty ones shows folded, as one row)
      const songBars = () => S.cur.sheet.filter((x) => x.type === 'bar').length;
      out.bars = songBars();
      out.firstLyric = E2E.bars()[0].querySelector('.bline').textContent.replace(/·/g, '').slice(0, 15); // without the rest dots
      document.querySelector('#bundo').click(); await sleep(300);
      out.undoBars = songBars();
      return out;
    },
    check(r, assert) {
      assert.match(r.toast, /mark its sections/);
      assert.ok(r.noOffer && r.tip);
      assert.equal(r.lanes, 3, 'kick, snare and hat lanes');
      assert.equal(r.introOffer, 'Intro: Bars 37–40 — name it Intro too?', 'the pad at the end sounds like the intro');
      assert.equal(r.afterIntro, 'Intro 4 | — 36');
      assert.equal(r.afterMark, 'Intro 4 | — 8 | — 28');
      assert.equal(r.afterLiveMark, 'Intro 4 | — 8 | — 8 | — 20');
      assert.equal(r.named, 'Intro 4 | Verse 8 | Hook 8 | — 20');
      assert.equal(r.joined, 'Intro 4 | Verse 16 | — 20');
      assert.equal(r.unjoined, r.named);
      assert.equal(r.offer, 'Intro 4 · Verse 8 · Hook 8 · Part 20');
      assert.equal(r.labels, 'Intro | Verse | Hook | Part');
      assert.equal(r.bars, 40);
      assert.equal(r.firstLyric, 'Late night, pen');
      assert.equal(r.undoBars, r.barsBefore);
    },
  },

  {
    name: 'timeline: the beat in parts, pick one or drag across bars, loop it; its drums saved as a pattern',
    audio: true,
    async run() {
      const { sleep } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      await E2E.openSong(); await sleep(100);
      // 24 bars at 120: 8 of kick + hats, 8 with a snare added, 8 like the first
      const bar = 240 / 120, rate = 22050, off = new OfflineAudioContext(1, Math.ceil(24 * bar * rate), rate);
      const hit = (type, freq, t, len, gain, f2) => { const o = off.createOscillator(), g = off.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + 0.12); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + len); o.connect(g).connect(off.destination); o.start(t); o.stop(t + len + 0.02); };
      for (let b = 0; b < 24; b++) {
        const t = b * bar;
        for (const q of [0, 2]) hit('sine', 110, t + q * bar / 4, 0.3, 0.8, 45);
        for (let e = 0; e < 8; e++) hit('square', 7000, t + (e * bar) / 8, 0.03, 0.05);
        if (b >= 8 && b < 16) for (const q of [1, 3]) { hit('triangle', 210, t + (q * bar) / 4, 0.15, 0.35); hit('sawtooth', 1800, t + (q * bar) / 4, 0.1, 0.25); }
      }
      const wav = E2E.wav((await off.startRendering()).getChannelData(0), rate);
      E2E.dock(/Beat/).click(); await sleep(300);
      E2E.choose(document.querySelector('#tfile'), new File([wav], 'Parts 120bpm.wav', { type: 'audio/wav' })); await E2E.until(() => document.querySelector('.beatform')); await sleep(100);
      document.querySelector('.beatform').requestSubmit(); await sleep(400);
      for (let i = 0; i < 80 && !document.querySelector('#panel .tl-wave i'); i++) await sleep(100);
      // mark the middle part: drag across bars 9–16 and name it
      { const w = document.querySelector('#tlw'), r = w.getBoundingClientRect(), x = (b) => r.left + ((b + 0.5) / 24) * r.width;
        const ev = (type, b) => w.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x(b), clientY: r.top + 10, pointerId: 1 }));
        ev('pointerdown', 8); ev('pointermove', 10); ev('pointermove', 15); ev('pointerup', 15); await sleep(150);
        [...document.querySelectorAll('[data-a="tlname"]')].find((b) => b.dataset.n === 'Verse').click(); await sleep(300); }
      const out = { bars: document.querySelectorAll('#tlw i').length / 4, parts: [...document.querySelectorAll('#struct .sseg b')].map((b) => b.textContent) };
      // pick the middle part
      document.querySelectorAll('#struct .sseg')[1]?.click(); await sleep(200);
      out.picked = document.querySelector('#tlcap').textContent;
      // drag across bars 13–14 instead, loop them, play: it goes round those two bars
      const w = document.querySelector('#tlw'), r = w.getBoundingClientRect(), x = (b) => r.left + ((b + 0.5) / 24) * r.width;
      const ev = (type, b) => w.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x(b), clientY: r.top + 10, pointerId: 1 }));
      ev('pointerdown', 12); ev('pointermove', 12.6); ev('pointermove', 13); ev('pointerup', 13); await sleep(150);
      out.dragged = document.querySelector('#tlcap').textContent;
      document.querySelector('[data-a="tlloop"]').click(); await sleep(100);
      out.dock = document.querySelector('#dplay .dk-l').textContent;
      document.querySelector('[data-a="tlplay"]').click(); await sleep(5600);
      const bars = [...new Set(FP.audio.timeline().log.filter((e) => e.bar >= 0 && e.step === 0).map((e) => e.bar))];
      out.played = bars;
      out.head = !document.querySelector('#tlhead').hidden;
      document.querySelector('[data-a="tlplay"]').click(); await sleep(200);
      // the drums heard in the middle part, kept as a pattern
      const before = S.patterns.length;
      [...document.querySelectorAll('#xdsec .chip')][2]?.click(); await sleep(200);
      out.snareRow = [...document.querySelectorAll('.xd-row')][1].querySelectorAll('.xd-s.on').length;
      document.querySelector('[data-a="xdsave"]').click(); await sleep(300);
      document.querySelector('.sheet form').requestSubmit(); await sleep(400);
      out.saved = S.patterns.length - before;
      const p = S.patterns[S.patterns.length - 1];
      out.pattern = { kick: p.steps.kick.join(''), snare: p.steps.snare.join('') };
      return out;
    },
    check(r, assert) {
      assert.equal(r.bars, 24);
      assert.equal(r.parts.length, 3, JSON.stringify(r.parts));
      assert.match(r.picked, /bars 9–16$/);
      assert.equal(r.dragged, 'bars 13–14');
      assert.equal(r.dock, 'Loop');
      assert.deepEqual(r.played, [12, 13], `it should go round bars 13–14, played ${r.played}`);
      assert.ok(r.head);
      assert.ok(r.snareRow >= 2, 'the middle part has a snare on 2 and 4');
      assert.equal(r.saved, 1);
      assert.equal(r.pattern.kick, '1000000010000000');
      assert.equal(r.pattern.snare, '0000100000001000');
    },
  },

  {
    name: 'beat zoom and drum rhythms: rests dotted in the line, zoom the timeline, words onto the beat’s kicks',
    audio: true,
    async run() {
      const { sleep, bars, steps, type, menu } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      await E2E.openSong(); await sleep(100);
      const out = {};
      // rests: a dot for each empty step in the line above the grid
      document.querySelector('[data-a="add-bar"]').click(); await sleep(150);
      await type('one');
      const last = bars()[bars().length - 1];
      E2E.cell(last, 2).click(); await sleep(100);
      await type('two');
      document.querySelector('#cin').blur(); await sleep(400);
      out.grid = steps(last);
      out.line = last.querySelector('.bline').textContent;
      // a 24-bar beat at 120: kicks on 1 and 3, hats on the 8ths, a snare in bars 9–16
      const bar = 2, rate = 22050, off = new OfflineAudioContext(1, Math.ceil(24 * bar * rate), rate);
      const hit = (type, freq, t, len, gain, f2) => { const o = off.createOscillator(), g = off.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + 0.12); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + len); o.connect(g).connect(off.destination); o.start(t); o.stop(t + len + 0.02); };
      for (let b = 0; b < 24; b++) {
        const t = b * bar;
        for (const q of [0, 2]) hit('sine', 110, t + q * bar / 4, 0.3, 0.8, 45);
        for (let e = 0; e < 8; e++) hit('square', 7000, t + (e * bar) / 8, 0.03, 0.05);
        if (b >= 8 && b < 16) for (const q of [1, 3]) { hit('triangle', 210, t + (q * bar) / 4, 0.15, 0.35); hit('sawtooth', 1800, t + (q * bar) / 4, 0.1, 0.25); }
      }
      const wav = E2E.wav((await off.startRendering()).getChannelData(0), rate);
      E2E.dock(/Beat/).click(); await sleep(300);
      E2E.choose(document.querySelector('#tfile'), new File([wav], 'Zoom 120bpm.wav', { type: 'audio/wav' })); await E2E.until(() => document.querySelector('.beatform')); await sleep(100);
      document.querySelector('.beatform').requestSubmit(); await sleep(400);
      for (let i = 0; i < 80 && !document.querySelector('#panel .tl-wave i'); i++) await sleep(100);
      const sc = () => document.querySelector('#tlsc'), inn = () => document.querySelector('#tlin');
      const ratio = () => Math.round(inn().offsetWidth / sc().clientWidth * 10) / 10;
      out.z1 = { ratio: ratio(), label: document.querySelector('#tlzv').textContent, outOff: document.querySelector('#tlzout').disabled };
      // the + button: twice as wide, half the beat in view
      document.querySelector('#tlzin').click(); await sleep(150);
      out.z2 = { ratio: ratio(), label: document.querySelector('#tlzv').textContent, ticks: document.querySelectorAll('#tlticks span').length };
      // drag across bars 9–10 while zoomed
      { const w = document.querySelector('#tlw'), r = w.getBoundingClientRect(), x = (b) => r.left + ((b + 0.5) / 24) * r.width;
        const ev = (type, b) => w.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x(b), clientY: r.top + 10, pointerId: 1 }));
        ev('pointerdown', 8); ev('pointermove', 8.6); ev('pointermove', 9); ev('pointerup', 9); await sleep(150); }
      out.zoomedSel = document.querySelector('#tlcap').textContent;
      // pinch out with two fingers
      { const r = sc().getBoundingClientRect(), y = r.top + 60, m = r.left + r.width / 2;
        const pe = (type, id, x) => document.querySelector('#tlw').dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: id, pointerType: 'touch' }));
        pe('pointerdown', 11, m - 40); pe('pointerdown', 12, m + 40);
        pe('pointermove', 11, m - 80); pe('pointermove', 12, m + 80);
        pe('pointerup', 11, m - 80); pe('pointerup', 12, m + 80); await sleep(150); }
      out.pinched = ratio();
      out.selAfterPinch = document.querySelector('#tlcap').textContent;
      // all the way in: 4 bars across, + off; Ctrl+wheel back out to the whole beat
      for (let i = 0; i < 4; i++) { document.querySelector('#tlzin').click(); await sleep(60); }
      out.max = { ratio: ratio(), inOff: document.querySelector('#tlzin').disabled };
      for (let i = 0; i < 6; i++) { sc().dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 100, clientX: sc().getBoundingClientRect().left + 20 })); await sleep(30); }
      out.back = ratio();
      // the zoom stays when the panel redraws
      document.querySelector('#tlzin').click(); await sleep(100);
      document.querySelector('[data-a="tlmark"]').click(); await sleep(300);
      out.kept = ratio();
      document.querySelector('[data-a="pclose"]').click(); await sleep(300);
      // bar 1's Rhythm: rhythms from the beat's drums in that bar
      bars()[0].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      menu(/Rhythm/).click(); await sleep(300);
      out.heads = [...document.querySelectorAll('.sheet .sec-h')].map((h) => h.textContent);
      out.beatFlows = [...document.querySelectorAll('.sheet .flow-i .menu-i span')].map((x) => x.textContent).filter((t) => /^On the|^Kicks and/.test(t));
      [...document.querySelectorAll('.sheet .flow-i .menu-i')].find((b) => /On the kicks/.test(b.textContent)).click(); await sleep(400);
      out.onKicks = [...bars()[0].querySelectorAll('.ct')].map((c, k) => (c.textContent.trim() ? k : -1)).filter((k) => k >= 0);
      return out;
    },
    check(r, assert) {
      assert.equal(r.grid, 'one · two · · · · · · · · · · · · ·');
      assert.equal(r.line, 'one ·two·············', 'a dot per rest: one before “two”, 13 after it');
      assert.deepEqual(r.z1, { ratio: 1, label: 'Whole beat · pinch to zoom', outOff: true });
      assert.equal(r.z2.ratio, 2);
      assert.equal(r.z2.label, 'Bars 7–18 of 24', 'zoomed in on the middle');
      assert.ok(r.z2.ticks >= 12, `bar numbers more often zoomed in: ${r.z2.ticks}`);
      assert.match(r.zoomedSel, /bars 9–10$/);
      assert.ok(r.pinched > 3 && r.pinched < 4.5, `pinching out to twice the spread zooms ×2: ${r.pinched}`);
      assert.equal(r.selAfterPinch, r.zoomedSel, 'a pinch doesn’t choose bars');
      assert.deepEqual(r.max, { ratio: 6, inOff: true });
      assert.equal(r.back, 1);
      assert.equal(r.kept, 2);
      assert.deepEqual(r.heads, ['From your beat’s drums', 'Cadences']);
      assert.ok(r.beatFlows.includes('On the kicks'), r.beatFlows.join());
      assert.deepEqual(r.onKicks, [0, 8], 'the words land on the beat’s kicks');
    },
  },

  {
    name: 'flow mode: write over the beat without stopping — lines become bars, earlier lines locked, rhymes on a pause, no messages',
    audio: true,
    async run() {
      const { sleep, bars, menu } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      await E2E.openSong(); await sleep(100);
      const out = { barsBefore: bars().length };
      document.querySelector('[data-a="flow"]').click(); await sleep(400);
      const inp = () => document.querySelector('#fmin');
      out.open = !!document.querySelector('.flowm') && document.activeElement === inp();
      out.playing = FP.audio.state().playing && T.drums;
      const enter = () => inp().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      const write = (v) => { inp().value = v; inp().dispatchEvent(new Event('input', { bubbles: true })); };
      write('late night thoughts in the city'); enter(); await sleep(100);
      write(''); enter(); await sleep(100); // an empty line isn't a bar
      // pasted lines: each one a bar, the last one still being written
      write('pen to the paper\nnever gonna taper\nthis one'); await sleep(100);
      out.locked = [...document.querySelectorAll('.fm-l .fm-t')].map((p) => p.textContent);
      out.numbers = [...document.querySelectorAll('.fm-l .fm-n')].map((p) => p.textContent);
      out.current = inp().value;
      out.counter = document.querySelector('#fmbar').textContent;
      out.box = { n: document.querySelector('#fmcur .fm-n').textContent, placeholder: inp().placeholder, inBox: !!inp().closest('#fmcur') };
      // the beat's pulse moves
      await sleep(1500);
      out.pulse = document.querySelectorAll('#fmbeat i.on').length === 1;
      // messages wait
      toast('should not show');
      out.toastHidden = getComputedStyle(document.querySelector('#toast')).display === 'none';
      // a pause: rhymes for the last word fade in; tapping one adds it to the line
      write('this one is the paper'); await sleep(3200);
      out.rhymes = [...document.querySelectorAll('#fmrhy.show [data-w]')].length;
      const rw = document.querySelector('#fmrhy [data-w]');
      if (rw) { rw.click(); await sleep(100); out.added = inp().value.trim().endsWith(rw.dataset.w); }
      // the goal: 16 bars to start, a quarter full after 4; tap to switch it
      out.goal = { text: document.querySelector('#fmgoal').textContent, fill: document.querySelector('#fmprog i').style.width };
      document.querySelector('#fmgoal').click(); await sleep(50);
      out.goal2 = document.querySelector('#fmgoal').textContent;
      document.querySelector('#fmgoal').click(); await sleep(50);
      out.goalTime = document.querySelector('#fmgoal').textContent;
      document.querySelector('#fmgoal').click(); await sleep(50);
      out.goalToday = document.querySelector('#fmgoal').textContent;
      document.querySelector('#fmgoal').click(); await sleep(50);
      out.noGoal = { text: document.querySelector('#fmgoal').textContent, hidden: document.querySelector('#fmprog').hidden };
      document.querySelector('#fmgoal').click(); await sleep(50); // back to 16 bars
      // Done: the line you were on counts, the beat stops, the bars are on the sheet under a label — and the harvest opens
      document.querySelector('#fmdone').click(); await sleep(600);
      out.closed = !document.querySelector('.flowm') && !document.body.classList.contains('flowing');
      out.stopped = !T.drums;
      out.harvest = { title: document.querySelector('.sheet h2')?.textContent, lines: document.querySelectorAll('.hv-l').length, msg: document.querySelector('.harvest .msg')?.textContent };
      // pick two lines, copy them into a new section
      document.querySelectorAll('.hv-l')[1].click(); document.querySelectorAll('.hv-l')[2].click(); await sleep(100);
      out.pickBtn = document.querySelector('#hvn').textContent;
      document.querySelector('[data-a="hvhere"]').click(); await sleep(300);
      document.querySelector('.sheet form').requestSubmit(); await sleep(500);
      out.toast = document.querySelector('#toast').textContent;
      const labels = [...document.querySelectorAll('.blk.label')].map((l) => l.textContent);
      out.sectionLines = bars().slice(-2).map((b) => b.querySelector('.bline').textContent.replace(/·/g, '').toLowerCase());
      // and from a section's menu: the same lines into a new song
      [...document.querySelectorAll('.blk.label')].find((l) => l.textContent === 'Flow 1').click(); await sleep(300);
      menu(/^More…/).click(); await sleep(300); // the rarer section actions
      menu(/^Harvest lines/).click(); await sleep(300);
      document.querySelectorAll('.hv-l')[0].click(); await sleep(50);
      document.querySelector('[data-a="hvnew"]').click(); await sleep(300);
      document.querySelector('.sheet form').requestSubmit(); await sleep(600);
      const nf = S.files.find((x) => x.title === 'Late Night (harvest)');
      out.newSong = nf && { bars: nf.sheet.filter((r) => r.type === 'bar').length, text: nf.text.toLowerCase() };
      E2E.toastAct()?.click(); await sleep(700); // Open
      out.opened = location.hash === `#/e/${nf && nf.id}`;
      history.back(); await sleep(700);
      out.label = labels.slice(-2).join(' | ');
      out.barsAfter = bars().length;
      out.lastLines = bars().slice(-6, -2).map((b) => b.querySelector('.bline').textContent.replace(/·/g, '').toLowerCase());
      // Freewrite from home: a new song, straight into Flow mode, its bars from the top
      location.hash = '#/'; await sleep(400);
      document.querySelector('.fab').click(); await sleep(300);
      menu(/Freewrite/).click(); await sleep(400);
      document.querySelector('[data-a="fwstart"]').click(); await sleep(900); // the setup sheet: Start
      out.freeOpen = !!document.querySelector('.flowm');
      write('first thing on my mind'); enter(); await sleep(100);
      document.querySelector('#fmdone').click(); await sleep(400);
      out.freeSheet = { bars: bars().length, labels: document.querySelectorAll('.blk.label').length, line: bars()[0].querySelector('.bline').textContent.replace(/·/g, '').toLowerCase() };
      // it's in the Freewrites folder, named by when it was written, with its bars and time
      const fw = S.files.find((x) => x.id === location.hash.split('/')[2]);
      out.freeIn = { project: proj(fw.projectId).name, kind: proj(fw.projectId).kind, title: /^Freewrite · /.test(fw.title), bars: fw.fw && fw.fw.bars };
      return out;
    },
    check(r, assert) {
      assert.ok(r.open, 'opens with the line ready to type');
      assert.ok(r.playing, 'the beat plays underneath');
      assert.deepEqual(r.locked, ['late night thoughts in the city', 'pen to the paper', 'never gonna taper']);
      assert.deepEqual(r.numbers, ['1', '2', '3'], 'each written bar numbered');
      assert.equal(r.current, 'this one');
      assert.equal(r.counter, 'Bar 4');
      assert.deepEqual(r.box, { n: '4', placeholder: 'Type bar 4 here', inBox: true }, 'the typing box says which bar');
      assert.ok(r.pulse);
      assert.ok(r.toastHidden, 'no messages while flowing');
      assert.ok(r.rhymes > 0, 'rhymes on a pause');
      assert.ok(r.added);
      assert.deepEqual(r.goal, { text: '3/16 bars', fill: '18.75%' });
      assert.equal(r.goal2, '3/32 bars');
      assert.match(r.goalTime, /^(10:00|9:5\d) left$/, 'a time goal counts down');
      assert.equal(r.goalToday, '3/100 today', 'the rule of 100: bars written today');
      assert.deepEqual(r.noGoal, { text: 'No goal', hidden: true });
      assert.ok(r.closed && r.stopped);
      assert.equal(r.harvest.title, '4 bars written');
      assert.equal(r.harvest.lines, 4);
      assert.match(r.harvest.msg, /with rhymes/, 'paper / taper rhyme');
      assert.equal(r.pickBtn, '2 lines picked — copy to:');
      assert.equal(r.toast, '2 lines copied to “Verse”, fitted to the beatUndo');
      assert.equal(r.label, 'Flow 1 | Verse');
      assert.deepEqual(r.sectionLines, ['pen to the paper', 'never gonna taper']);
      assert.deepEqual(r.newSong, { bars: 1, text: 'late night thoughts in the city' });
      assert.ok(r.opened, 'Open goes to the new song');
      assert.equal(r.barsAfter, r.barsBefore + 6);
      assert.deepEqual(r.lastLines.slice(0, 3), ['late night thoughts in the city', 'pen to the paper', 'never gonna taper']);
      assert.match(r.lastLines[3], /^this one is the paper \w+$/);
      assert.ok(r.freeOpen);
      assert.deepEqual(r.freeSheet, { bars: 1, labels: 0, line: 'first thing on my mind' });
      assert.deepEqual(r.freeIn, { project: 'Freewrites', kind: 'freewrites', title: true, bars: 1 });
    },
  },

  {
    name: 'flow mode, say it: rap over the beat — a line per bar as you go, then the words on the steps you said them on, the take kept',
    audio: true,
    async run() {
      const { sleep, bars, steps } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      await E2E.openSong(); await sleep(100);
      const ctx = FP.audio.ensure(), lat = () => FP.audio.latency() + 0.02;
      // six syllables a bar, with a breath at the end of each (as a phrase ends)
      const A_WORDS = 'late night pen tight city', B_WORDS = 'city lights glow late night', EVEN = [0, 2, 4, 6, 8, 10];
      let t0 = 0, A = -1, snap = [];
      // the mic: voice-like bursts on the even steps of two bars of the real beat clock
      FP.rec.supported = () => true;
      FP.rec.start = async () => { t0 = ctx.currentTime; };
      FP.rec.stop = async () => {
        const log = snap, rate = 22050, dur = ctx.currentTime - t0; // the step times of bars A and A+1, kept before they roll out of the log
        const off = new OfflineAudioContext(1, Math.ceil(dur * rate), rate);
        for (const bar of [A, A + 1]) for (const k of EVEN) {
          const at = log.find((e) => e.bar === bar && e.step === k).t - t0 + lat();
          const o = off.createOscillator(), g = off.createGain();
          o.type = 'sawtooth'; o.frequency.value = 180;
          g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.5, at + 0.02); g.gain.setValueAtTime(0.5, at + 0.12); g.gain.linearRampToValueAtTime(0, at + 0.16);
          o.connect(g).connect(off.destination); o.start(at); o.stop(at + 0.2);
        }
        return { blob: E2E.wav((await off.startRendering()).getChannelData(0), rate), duration: dur, mime: 'audio/wav', t0 };
      };
      // speech recognition: hears what we say it heard, when we say it was said
      let hear = null;
      const said = [];
      FP.voice.supported = () => true;
      FP.voice.start = (now, text) => { hear = text; return true; };
      FP.voice.stop = async () => ({ phrases: said, error: null });
      S.settings.flowSayOk = true;

      const before = bars().length;
      document.querySelector('[data-a="flow"]').click(); await sleep(400);
      const out = {};
      document.querySelector('#fmsay').click(); await sleep(150);
      out.listening = document.querySelector('#fmsay').classList.contains('on') && document.querySelector('.flowm').classList.contains('saying');
      out.note = document.querySelector('#fmnote').textContent;
      // two whole bars after the recording starts
      const startOf = (bar) => { const e = snap.find((x) => x.bar === bar && x.step === 0) || FP.audio.timeline().log.find((x) => x.bar === bar && x.step === 0); return e && e.t; };
      for (let i = 0; i < 100 && A < 0; i++) { await sleep(50); const e = FP.audio.timeline().log.find((x) => x.step === 0 && x.t > t0 + 0.05); if (e) A = e.bar; }
      // keep the step times of bars A and A+1 as they come (the log only holds the last few)
      const keep = new Map(), collect = () => FP.audio.timeline().log.forEach((e) => { if (e.bar === A || e.bar === A + 1) keep.set(`${e.bar}:${e.step}`, e); });
      while (!keep.has(`${A + 1}:15`) || ctx.currentTime < keep.get(`${A + 1}:0`).t + 3.1) { collect(); await sleep(40); }
      snap = [...keep.values()];
      // each phrase: its first words come in ~0.7 s after they're said, and it's finished ~0.6 s after its last syllable
      const phrase = (text, bar) => ({ text, tFirst: startOf(bar) + lat() + 0.7, tLast: startOf(bar) + lat() + 1.83 + 0.6, final: true });
      said.push(phrase(A_WORDS, A));
      hear('', said); await sleep(50);
      out.live = document.querySelector('#fmin').value;
      said.push(phrase(B_WORDS, A + 1));
      hear('', said); await sleep(50);
      out.preview = [...document.querySelectorAll('.fm-l .fm-t')].map((p) => p.textContent);
      // stop: the take is saved and its words go onto the steps
      document.querySelector('#fmsay').click();
      for (let i = 0; i < 100 && document.querySelector('#fmin').readOnly; i++) await sleep(100);
      await sleep(300);
      out.shown = [...document.querySelectorAll('.fm-l .fm-t')].map((p) => p.textContent);
      out.typing = !document.querySelector('#fmin').readOnly;
      out.after = document.querySelector('#fmnote').textContent;
      document.querySelector('#fmdone').click(); await sleep(600);
      out.harvest = document.querySelector('.sheet h2')?.textContent;
      document.querySelector('.sheet [data-close]')?.click(); await sleep(300);
      out.added = bars().length - before;
      out.steps = bars().slice(-2).map((b) => steps(b));
      const takes = await FP.db.byIndex('recordings', 'fileId', S.cur.id);
      out.take = takes.map((t) => t.name);
      return out;
    },
    check(r, assert) {
      assert.ok(r.listening);
      assert.match(r.note, /Listening and recording/);
      assert.equal(r.live, 'late night pen tight city', 'the bar being said shows where you would type');
      assert.deepEqual(r.preview, ['late night pen tight city'], 'bar A is a line once bar B starts');
      assert.deepEqual(r.shown, ['late night pen tight city', 'city lights glow late night']);
      assert.ok(r.typing, 'back to typing after');
      assert.equal(r.harvest, '2 bars written', JSON.stringify(r.steps));
      assert.equal(r.added, 2, 'two bars, after a Flow label');
      assert.deepEqual(r.steps, ['late · night · pen · tight · ci- · ty · · · · ·', 'ci- · ty · lights · glow · late · night · · · · ·'], 'on the steps they were said on');
      assert.deepEqual(r.take, ['Flow take 1']);
    },
  },

  {
    name: 'backup: Everything is a .zip with the beats and takes — wiped and restored, the audio comes back byte for byte',
    async run() {
      const { sleep, menu } = E2E;
      const song = S.files[0];
      // a beat and a take on this device
      const beatBytes = new Uint8Array(40000).map((_, i) => (i * 7) & 255), takeBytes = new Uint8Array(12000).map((_, i) => (i * 13) & 255);
      await FP.db.put('beats', { id: 'b-test', name: 'Test beat', blob: new Blob([beatBytes], { type: 'audio/mpeg' }), bpm: 92, offset: 0.1, bars: 8, sections: [{ name: 'Intro', bars: 4 }], hits: null, wave: [0.1, 0.5] });
      await FP.db.put('recordings', { id: 't-test', fileId: song.id, name: 'Take 1', blob: new Blob([takeBytes], { type: 'audio/webm' }), mime: 'audio/webm', duration: 3.2, created: Date.now() });
      let saved = null;
      window.download = (name, blob) => { saved = { name, blob }; };
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      document.querySelector('#exp').click(); await sleep(400);
      const top = () => [...document.querySelectorAll('.sheet')].pop();
      const out = { choices: [...top().querySelectorAll('.menu-i span')].map((x) => x.textContent), hint: top().querySelector('.menu-i small')?.textContent };
      menu(/Everything/).click();
      for (let i = 0; i < 50 && !saved; i++) await sleep(100);
      out.name = saved && saved.name;
      const files = await FP.zip.read(saved.blob);
      out.inZip = [...files.keys()].sort();
      // a new phone: the song, the beat and the take are gone
      await FP.db.del('beats', 'b-test'); await FP.db.del('recordings', 't-test'); await FP.db.del('files', song.id);
      location.hash = '#/'; await sleep(300);
      // restore the .zip
      closeAllSheets(); await sleep(300);
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      E2E.choose(document.querySelector('#impf'), new File([saved.blob], saved.name, { type: 'application/zip' })); await sleep(500);
      out.confirm = top().querySelector('.msg')?.textContent;
      top().querySelector('[data-a="yes"]').click(); await sleep(800);
      const beat = await FP.db.get('beats', 'b-test'), take = await FP.db.get('recordings', 't-test');
      const same = async (blob, bytes) => !!blob && blob.size === bytes.length && (await blob.arrayBuffer()).byteLength === bytes.length && new Uint8Array(await blob.arrayBuffer()).every((v, i) => v === bytes[i]);
      out.beat = beat && { name: beat.name, bpm: beat.bpm, sections: beat.sections, type: beat.blob.type, same: await same(beat.blob, beatBytes) };
      out.take = take && { fileId: take.fileId === song.id, type: take.blob.type, same: await same(take.blob, takeBytes) };
      out.song = !!S.files.find((x) => x.id === song.id);
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.choices, ['Everything', 'Lyrics only']);
      assert.match(r.hint, /1 beat and 1 take · \.zip/);
      assert.match(r.name, /^flowpad-backup-\d{4}-\d\d-\d\d\.zip$/);
      assert.deepEqual(r.inZip, ['backup.json', 'beats/b-test.mp3', 'takes/t-test.webm']);
      assert.match(r.confirm, /and 2 beats and takes will be added/);
      assert.deepEqual(r.beat, { name: 'Test beat', bpm: 92, sections: [{ name: 'Intro', bars: 4 }], type: 'audio/mpeg', same: true });
      assert.deepEqual(r.take, { fileId: true, type: 'audio/webm', same: true });
      assert.ok(r.song);
    },
  },

  {
    name: 'fit to the beat: a line’s stressed syllables onto the bar’s kicks and snares, words in order',
    async run() {
      const { sleep, bars, menu, type } = E2E;
      await E2E.openSong(); await sleep(100);
      document.querySelector('[data-a="add-bar"]').click(); await sleep(150);
      await type('never gonna stop until I make it to the top');
      document.querySelector('#cin').blur(); await sleep(300);
      const B = () => bars()[bars().length - 1];
      const before = [...B().querySelectorAll('.ct')].map((c) => c.textContent).filter(Boolean).join(' ');
      B().querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      menu(/Rhythm/).click(); await sleep(300);
      [...document.querySelectorAll('.sheet .flow-i .menu-i')].find((b) => /Fit to the beat/.test(b.textContent)).click(); await sleep(400);
      const cells = [...B().querySelectorAll('.cell')];
      const stressed = cells.map((c, k) => (c.querySelector('.ct.s1') && c.querySelector('.ct').textContent ? k : -1)).filter((k) => k >= 0);
      // the bar's own drums: the song beat's kicks and snares
      const r = +B().dataset.r, st = barSteps(S.cur, r);
      const drums = [...Array(16).keys()].filter((k) => st.kick[k] || st.snare[k] || (st.clap && st.clap[k]));
      return {
        toast: document.querySelector('#toast').textContent,
        same: [...B().querySelectorAll('.ct')].map((c) => c.textContent).filter(Boolean).join(' ') === before,
        stressed, drums,
      };
    },
    check(r, assert) {
      assert.match(r.toast, /“Fit to the beat” applied/);
      assert.ok(r.same, 'the same syllables, in the same order');
      assert.ok(r.stressed.length >= 4, `stresses: ${r.stressed}`);
      assert.ok(r.stressed.every((k) => r.drums.includes(k) || k % 2 === 0), `every stress on a drum or an 8th: ${r.stressed} vs ${r.drums}`);
      assert.ok(r.stressed.filter((k) => r.drums.includes(k)).length >= 3, `most stresses on the drums: ${r.stressed} vs ${r.drums}`);
    },
  },

  {
    name: 'crash: an error shows the card, lyrics are saved, noise is ignored',
    allowErrors: true,
    async run() {
      const { sleep, bars, cell, type } = E2E;
      await E2E.openSong(); await sleep(100);
      cell(bars()[0], 1).click(); await sleep(80);
      await type('saved');
      // browser noise and a refused permission don't count
      window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' }));
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      await sleep(200);
      const quietBefore = !document.querySelector('.crash');
      setTimeout(() => { throw new TypeError("Cannot read properties of undefined (reading 'x')"); });
      await sleep(400);
      const card = document.querySelector('.crash');
      const out = { quietBefore, card: card && card.querySelector('b').textContent, report: card && card.querySelector('a').href };
      // the lyric was written to storage before the card appeared
      out.stored = await new Promise((r) => { const q = indexedDB.open('flowpad'); q.onsuccess = () => { const g = q.result.transaction('files').objectStore('files').getAll(); g.onsuccess = () => r(g.result.some((f) => /saved/.test(f.text))); }; });
      card.querySelector('[data-dismiss]').click(); await sleep(100);
      out.dismissed = !document.querySelector('.crash');
      return out;
    },
    check(r, assert) {
      assert.ok(r.quietBefore, 'noise should not show the crash card');
      assert.equal(r.card, 'Something went wrong');
      assert.match(r.report, /github\.com\/CastilloTech\/FlowPad\/issues\/new\?title=Crash/);
      assert.ok(r.stored, 'lyrics should be saved');
      assert.ok(r.dismissed);
    },
  },

  {
    name: 'home: install offer from the second visit, privacy and feedback links',
    async run() {
      const { sleep } = E2E;
      const out = { firstVisit: !document.querySelector('.notice') };
      // a second visit, then the browser offers installing
      await new Promise((r) => { const q = indexedDB.open('flowpad'); q.onsuccess = () => { const s = q.result.transaction('kv', 'readwrite').objectStore('kv'); const g = s.get('settings'); g.onsuccess = () => { s.put({ ...g.result, opens: 2 }); r(); }; }; });
      location.reload();
      return out;
    },
    async after() {
      const { sleep } = E2E;
      let prompted = false;
      const ev = new Event('beforeinstallprompt', { cancelable: true });
      ev.prompt = () => { prompted = true; };
      ev.userChoice = Promise.resolve({ outcome: 'accepted' });
      window.dispatchEvent(ev);
      await sleep(300);
      const card = document.querySelector('.notice');
      const out = { card: card && card.querySelector('b').textContent };
      document.querySelector('[data-a="install"]').click(); await sleep(300);
      out.prompted = prompted;
      window.dispatchEvent(new Event('appinstalled')); await sleep(300);
      out.goneAfterInstall = !document.querySelector('.notice');
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      out.links = [...document.querySelectorAll('.sheet a.menu-i')].map((a) => `${a.querySelector('span').textContent} → ${a.getAttribute('href')}`);
      out.privacy = await (await fetch('privacy.html')).text().then((t) => /<h1>Privacy<\/h1>/.test(t));
      return out;
    },
    check(r, assert) {
      assert.ok(r.firstVisit, 'no offer on the first visit');
      assert.equal(r.card, 'Install FlowPad');
      assert.ok(r.prompted, 'Install shows the browser prompt');
      assert.ok(r.goneAfterInstall);
      assert.deepEqual(r.links, ['Privacy → privacy.html', 'Send feedback → https://github.com/CastilloTech/FlowPad/issues/new']);
      assert.ok(r.privacy);
    },
  },

  {
    name: 'rhymes: underlined across bars, selected word lights its rhymes, a tapped rhyme swaps in place',
    async run() {
      const { sleep, bars, steps, cell, type } = E2E;
      await E2E.openSong(); await sleep(100);
      // a new section, so the sample song's words don't join in
      document.querySelector('[data-a="add-sec"]').click(); await sleep(300);
      const f = document.querySelector('.sheet input'); f.value = 'Verse 3'; f.form.requestSubmit(); await sleep(300);
      await type('I take the money then I run every day');
      document.querySelector('#cin').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await sleep(150);
      await type('watch it bake in the sun with the crew');
      await sleep(400);
      const n = bars().length, A = bars()[n - 2], B = bars()[n - 1];
      const marked = (bar) => [...bar.querySelectorAll('.bline .w[data-r]')].map((w) => w.textContent.toLowerCase());
      const out = { underA: marked(A), underB: marked(B) };
      // select "take": its rhymes light up, in the other bar too
      const k = [...A.querySelectorAll('.ct')].findIndex((c) => /^take$/i.test(c.textContent));
      cell(A, k).click(); await sleep(300);
      out.lit = [...document.querySelectorAll('.bline .w.rf')].map((w) => w.textContent.toLowerCase());
      // tapping a rhyme swaps it in for "take"; the next bar is left alone
      const beforeB = steps(B);
      document.querySelector('#cin').blur();
      // tap a rhyme the way the strip's chips do
      const chip = document.createElement('button'); chip.dataset.a = 'ins'; chip.dataset.w = 'make'; document.querySelector('#strip').appendChild(chip); chip.click(); await sleep(300);
      out.afterA = steps(bars()[n - 2]);
      out.bUntouched = steps(bars()[n - 1]) === beforeB;
      out.toast = document.querySelector('#toast').textContent;
      E2E.toastAct().click(); await sleep(250);
      out.undone = steps(bars()[n - 2]).startsWith('I take');
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.underA.filter((w) => ['take', 'run'].includes(w)).sort(), ['run', 'take']);
      assert.deepEqual(r.underB.filter((w) => ['bake', 'sun'].includes(w)).sort(), ['bake', 'sun']);
      assert.ok(r.lit.includes('take') && r.lit.includes('bake'), `lit: ${r.lit}`); // song-wide: the sample hook's take / make light up too
      assert.ok(!r.lit.includes('money') && !r.lit.includes('run'), 'only rhymes of take');
      assert.ok(r.afterA.startsWith('I make the'), r.afterA);
      assert.ok(r.bUntouched, 'the next bar is left alone');
      assert.equal(r.toast, 'Swapped “take” for “make”Undo');
      assert.ok(r.undone);
    },
  },

  {
    name: 'rhymes: drag one from the strip onto a step, shifting or replacing; hold one in the panel to pin it',
    async run() {
      const { sleep, bars, steps, cell, type, drag } = E2E;
      await E2E.openSong(); await sleep(100);
      document.querySelector('[data-a="add-bar"]').click(); await sleep(150);
      await type('I take the money');
      document.querySelector('#cin').blur(); await sleep(200);
      const n = bars().length - 1, B = () => bars()[n];
      const chip = (w) => { const c = document.createElement('button'); c.className = 'chip sm'; c.dataset.a = 'ins'; c.dataset.w = w; c.textContent = w; document.querySelector('#strip').appendChild(c); return c; };
      const out = { before: steps(B()) };
      // onto a rest: it lands there
      cell(B(), 0).scrollIntoView({ block: 'center' }); await sleep(100);
      await drag(chip('bake'), cell(B(), 12));
      out.rest = steps(B());
      // onto words: they shift along
      await sleep(500); // the strip redraws after a drop
      await drag(chip('make'), cell(B(), 1), { during: async () => { await sleep(80); out.badge = document.querySelector('.drag-ghost .gb')?.textContent; } });
      out.shift = steps(B());
      // pause on a word: it's replaced
      await sleep(500);
      await drag(chip('shake'), cell(B(), 1), { pause: 900 });
      out.replace = steps(B());
      out.toast = document.querySelector('#toast').textContent;
      // let go off the sheet: nothing changes
      await sleep(500);
      await drag(chip('lake'), document.querySelector('#stat'));
      out.cancel = steps(B());
      // the Rhymes panel: hold a word until it lifts, let go there — pinned to the bank
      document.querySelector('[data-a="rhymes-open"]')?.click(); await sleep(300);
      if (!document.querySelector('#rres')) { E2E.dock(/Rhymes/).click(); await sleep(300); }
      const rq = document.querySelector('#rq'); rq.value = 'take'; rq.dispatchEvent(new Event('input', { bubbles: true })); await sleep(400);
      for (let i = 0; i < 60 && !document.querySelector('#rres [data-w]'); i++) await sleep(100);
      const c = document.querySelector('#rres [data-w]'), p = E2E.mid(c);
      out.word = c.dataset.w;
      E2E.pointer('pointerdown', c, p, 'touch'); await sleep(400);
      out.lifted = !!document.querySelector('.drag-ghost');
      E2E.pointer('pointerup', c, p, 'touch'); c.click(); await sleep(300);
      out.pinned = !!document.querySelector(`#rres [data-w="${out.word}"].pinned`);
      out.notInserted = steps(B()) === out.cancel;
      return out;
    },
    check(r, assert) {
      assert.equal(r.before, 'I take the mo- ney · · · · · · · · · · ·');
      assert.equal(r.rest, 'I take the mo- ney · · · · · · · bake · · ·');
      assert.equal(r.badge, 'Shift');
      assert.equal(r.shift, 'I make take the mo- ney · · · · · · bake · · ·');
      assert.equal(r.replace, 'I shake take the mo- ney · · · · · · bake · · ·');
      assert.equal(r.toast, 'Swapped “make” for “shake”Undo');
      assert.equal(r.cancel, r.replace);
      assert.ok(r.lifted, `${r.word} lifts when held`);
      assert.ok(r.pinned && r.notInserted, 'held and let go: pinned, not dropped in');
    },
  },

  {
    name: 'gestures: swipe a bar to delete / duplicate, swipe sheets and panels closed',
    async run() {
      const { sleep, bars, steps, swipe } = E2E;
      await E2E.openSong(); await sleep(100);
      const out = { bars: bars().length };
      const second = steps(bars()[1]);
      // swipe bar 2 left: deleted, with Undo in the message
      await swipe(bars()[1].querySelector('.bline'), -260, 0, 8, () => { out.widthMidSwipe = document.documentElement.scrollWidth; });
      out.afterDelete = bars().length;
      out.deleteToast = document.querySelector('#toast').textContent;
      E2E.toastAct().click(); await sleep(300);
      out.restored = steps(bars()[1]) === second && bars().length === out.bars;
      // swipe it right: duplicated
      await swipe(bars()[1].querySelector('.bline'), 260, 0);
      out.afterDup = bars().length;
      out.dupSame = steps(bars()[2]) === second;
      // a short swipe springs back
      await swipe(bars()[1].querySelector('.bline'), -40, 0);
      out.afterShort = bars().length;
      // a sheet swiped down by its title closes
      document.querySelector('[data-a="fmenu"]').click(); await sleep(350);
      await swipe(document.querySelector('.sheet-h'), 0, 220);
      out.sheetClosed = !document.querySelector('.sheet-wrap.open');
      // a panel swiped down by its header closes
      E2E.dock(/Words/).click(); await sleep(350);
      await swipe(document.querySelector('#panel .ph'), 0, 200);
      await sleep(250);
      out.panelClosed = document.querySelector('#panel').hidden;
      return out;
    },
    check(r, assert) {
      assert.equal(r.widthMidSwipe, 390, 'a bar mid-swipe must not widen the page');
      assert.equal(r.afterDelete, r.bars - 1);
      assert.equal(r.deleteToast, 'Bar deletedUndo');
      assert.ok(r.restored, 'Undo brings the bar back');
      assert.equal(r.afterDup, r.bars + 1);
      assert.ok(r.dupSame);
      assert.equal(r.afterShort, r.afterDup);
      assert.ok(r.sheetClosed);
      assert.ok(r.panelClosed);
    },
  },

  {
    name: 'headphone delay: tapping 150 ms after the clicks measures about 150 ms, and it\'s used',
    audio: true,
    async run() {
      const { sleep } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      document.querySelector('#cal').click(); await sleep(300);
      const tap = document.querySelector('#ctap');
      document.querySelector('#cgo').click();
      const t0 = FP.audio.now() + 0.8;
      // tap 150 ms after every click (the clicks are 0.6 s apart)
      for (let i = 0; i < 16; i++) {
        const due = t0 + i * 0.6 + 0.15;
        while (FP.audio.now() < due) await sleep(4);
        tap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
      }
      await sleep(1200);
      return { result: document.querySelector('#cres').textContent, used: Math.round(FP.audio.latency() * 1000), shown: document.querySelector('#calv').textContent };
    },
    check(r, assert) {
      const ms = +(r.result.match(/Measured (\d+) ms/) || [])[1];
      assert.ok(Math.abs(ms - 150) <= 25, r.result);
      assert.equal(r.used, ms);
      assert.equal(r.shown, `${ms} ms · measured`);
    },
  },

  {
    name: 'writing help: syllable target marks bars, stats, flows applied and saved',
    async run() {
      const { sleep, bars, steps } = E2E;
      await E2E.openSong(); await sleep(100);
      const out = {};
      // stats + a target of 10: the sample's 13- and 14-syllable bars are marked over, the 8s under
      document.querySelector('#stat').click(); await sleep(300);
      out.tiles = [...document.querySelectorAll('.tiles b')].map((b) => b.textContent);
      out.sections = [...document.querySelectorAll('.st-t td:first-child')].map((td) => td.textContent);
      const up = document.querySelector('[data-a="tup"]'), dn = document.querySelector('[data-a="tdn"]');
      dn.click(); await sleep(50); // from the average (12) down to 11
      dn.click(); await sleep(150);
      out.target = document.querySelector('#tgv').textContent;
      document.querySelector('.sheet [data-close]').click(); await sleep(300);
      out.marks = [...document.querySelectorAll('.bh .cnt')].map((c) => c.textContent.replace(/\s+/g, ' ').trim());
      // apply "On the beat" to bar 1: its 8 syllables go on steps 1, 5, 9, 13 (the rest share 13)
      bars()[0].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      out.barMenu = [...document.querySelectorAll('.menu-i span')].map((x) => x.textContent);
      E2E.menu(/Rhythm/).click(); await sleep(300);
      [...document.querySelectorAll('.flow-i .menu-i')].find((b) => /On the beat/.test(b.textContent)).click(); await sleep(300);
      out.applied = steps(bars()[0]);
      out.toast = document.querySelector('#toast').textContent;
      E2E.toastAct().click(); await sleep(250);
      out.undone = steps(bars()[0]);
      // save bar 2's rhythm and find it in the list
      bars()[1].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      E2E.menu(/Rhythm/).click(); await sleep(300);
      document.querySelector('.sheet [data-a="fsave"]').click(); await sleep(400);
      const f = document.querySelector('.sheet input'); f.value = 'My flow'; f.form.requestSubmit(); await sleep(300);
      bars()[0].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      E2E.menu(/Rhythm/).click(); await sleep(300);
      out.flows = [...document.querySelectorAll('.flow-i .menu-i > span:not(.fdots)')].map((s) => s.textContent);
      return out;
    },
    check(r, assert) {
      assert.equal(r.tiles[0], '6');
      assert.deepEqual(r.sections, ['Verse 1', 'Hook']);
      assert.equal(r.target, '10');
      assert.deepEqual(r.marks.slice(0, 3), ['8 syl −2', '13 syl +3', '10 syl']);
      assert.equal(r.applied, 'Late · · · night, · · · pen · · · tight, city lights glow · · ·');
      assert.match(r.toast, /“On the beat” appliedUndo/);
      assert.ok(r.undone.startsWith('Late'), r.undone);
      assert.deepEqual(r.barMenu, ['Rhythm…', 'Learn this bar’s cadence', 'Punch in from here…', 'Insert bar above', 'Insert bar below', 'Clear bar', 'Move to bar bank', 'Delete bar']);
      assert.deepEqual(r.flows.slice(0, 4), ['Spread evenly', 'One syllable per step', 'Fit to the beat', 'My flow']);
      assert.ok(r.flows.includes('Straight 8ths'));
    },
  },

  {
    name: 'versions: saved on leaving and before big changes, named, restored, copied',
    async run() {
      const { sleep, bars, steps, cell, type, menu } = E2E;
      const out = {};
      const versions = () => new Promise((r) => { const q = indexedDB.open('flowpad'); q.onsuccess = () => { const g = q.result.transaction('versions').objectStore('versions').getAll(); g.onsuccess = () => r(g.result.sort((a, b) => b.created - a.created)); }; });
      const open = async () => { location.hash = '#/'; await sleep(500); await E2E.openSong(); await sleep(200); };
      // an editing session leaves a version behind
      await open();
      const original = steps(bars()[0]);
      cell(bars()[0], 1).click(); await sleep(80); await type('yo'); await sleep(200);
      location.hash = '#/'; await sleep(600);
      out.afterSession = (await versions()).map((v) => v.reason);
      // name one
      await open();
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      menu(/^More…/).click(); await sleep(300); menu(/^Versions/).click(); await sleep(400);
      document.querySelector('.sheet [data-a="vsave"]').click(); await sleep(350);
      const f = document.querySelector('.sheet input'); f.value = 'Draft 1'; f.form.requestSubmit(); await sleep(400);
      const named = steps(bars()[0]);
      // change it again, then restore the named one
      cell(bars()[0], 3).click(); await sleep(80); await type('zz'); await sleep(200);
      out.changed = steps(bars()[0]) !== named;
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      menu(/^More…/).click(); await sleep(300); menu(/^Versions/).click(); await sleep(400);
      out.list = [...document.querySelectorAll('.vlist .row-t')].map((x) => x.textContent);
      [...document.querySelectorAll('.vlist .row')].find((x) => /Draft 1/.test(x.textContent)).click(); await sleep(400);
      out.preview = !!document.querySelector('.vtext p');
      document.querySelector('.sheet [data-a="vrestore"]').click(); await sleep(900);
      out.restored = steps(bars()[0]) === named;
      out.afterRestore = (await versions()).map((v) => v.name || v.reason);
      // copy a version as a new song
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      menu(/^More…/).click(); await sleep(300); menu(/^Versions/).click(); await sleep(400);
      [...document.querySelectorAll('.vlist .row')].find((x) => /Draft 1/.test(x.textContent)).click(); await sleep(400);
      document.querySelector('.sheet [data-a="vcopy"]').click(); await sleep(900);
      out.copyTitle = document.querySelector('.tb-t')?.textContent;
      // a flow over a whole section keeps a version first
      bars()[0].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      menu(/Rhythm/).click(); await sleep(300);
      document.querySelector('#fwhole').checked = true;
      [...document.querySelectorAll('.flow-i .menu-i')].find((b) => /Straight 8ths/.test(b.textContent)).click(); await sleep(500);
      out.beforeFlow = (await versions()).some((v) => v.reason === 'Before a flow over a section');
      out.original = original;
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.afterSession, ['Edited']);
      assert.ok(r.changed);
      assert.deepEqual(r.list, ['Draft 1', 'Edited'], 'newest first');
      assert.ok(r.preview);
      assert.ok(r.restored, 'restoring brings the named version back');
      assert.ok(r.afterRestore.includes('Before restoring') && r.afterRestore.includes('Draft 1'), `${r.afterRestore}`);
      assert.match(r.copyTitle, /^Late Night \(today /);
      assert.ok(r.beforeFlow);
    },
  },

  {
    name: 'simple UI: New song first, beat chip opens the Beat panel, takes first with options behind ⚙',
    async run() {
      const { sleep, menu } = E2E;
      const out = {};
      document.querySelector('[data-a="add"]').click(); await sleep(300);
      out.create = [...document.querySelectorAll('.sheet .menu-i span')].map((x) => x.textContent);
      document.querySelector('.sheet [data-close]').click(); await sleep(300);
      out.rowSub = [...document.querySelectorAll('.list .row-s')].map((x) => x.textContent).find((x) => /folder/.test(x));
      await E2E.openSong(); await sleep(200);
      document.querySelector('[data-a="fdef"]').click(); await sleep(400);
      out.beatPanel = document.querySelector('.dk-p.on')?.textContent.trim();
      E2E.dock(/Takes/).click(); await sleep(400);
      out.takesEmpty = document.querySelector('.takes-empty b')?.textContent;
      out.noSwitchesInPanel = !document.querySelector('#panel .switch');
      document.querySelector('[data-a="ropts"]').click(); await sleep(350);
      out.options = [...document.querySelectorAll('.sheet .lbl')].map((x) => x.textContent);
      document.querySelector('.sheet [data-close]').click(); await sleep(300);
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      out.songMenu = [...document.querySelectorAll('.sheet .menu-i span')].map((x) => x.textContent);
      document.querySelector('.sheet [data-close]').click(); await sleep(300);
      location.hash = '#/'; await sleep(500);
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      out.sections = [...document.querySelectorAll('.sheet .set-sec')].map((x) => x.textContent);
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.create, ['New song', 'Demo song', 'Freewrite', 'New project']);
      assert.match(r.rowSub || '', /1 song/);
      assert.equal(r.beatPanel, 'Beat');
      assert.equal(r.takesEmpty, 'No takes yet');
      assert.ok(r.noSwitchesInPanel);
      assert.deepEqual(r.options.slice(0, 2), ['Start the beat when I record', 'Count in']);
      assert.deepEqual(r.songMenu, ['Finish checklist', 'Song brief', 'Rehearse the song', 'Share & export…', 'Move to…', 'More…', 'Delete song']);
      assert.deepEqual(r.sections, ['General', 'Writing', 'Sound & timing', 'Your data', 'About']);
    },
  },

  {
    name: 'cadence: triplet grids, library cadences, pocket check, repeated cadences in stats',
    async run() {
      const { sleep, bars, steps, menu } = E2E;
      const out = {};
      await E2E.openSong(); await sleep(200);
      const rhythm = async (i) => { bars()[i].querySelector('[data-a="bar-menu"]').click(); await sleep(300); menu(/Rhythm/).click(); await sleep(300); };
      const words = (b) => steps(b).split(' ').filter((x) => x !== '·').join(' ');
      // bar 1 to triplets: same words, same order, on a 12-step grid
      const before = words(bars()[0]);
      await rhythm(0);
      [...document.querySelectorAll('#fgrid button')].find((b) => b.textContent === 'Triplets').click(); await sleep(400);
      out.trip = { n: bars()[0].querySelector('.bgrid').dataset.n, cells: bars()[0].querySelectorAll('.cell').length, tag: bars()[0].querySelector('.gtag')?.textContent, same: words(bars()[0]) === before, first: steps(bars()[0]).split(' ')[0] };
      E2E.toastAct().click(); await sleep(300);
      out.undone = bars()[0].querySelectorAll('.cell').length;
      // a triplet cadence from the library puts bar 2 on triplets
      await rhythm(1);
      out.library = [...document.querySelectorAll('.flow-i .menu-i > span:not(.fdots)')].map((x) => x.textContent);
      document.querySelector('[data-fplay]').click(); await sleep(150); // ▶ preview
      [...document.querySelectorAll('.flow-i .menu-i')].find((b) => /^Triplet$/.test(b.querySelector('span:not(.fdots)').textContent)).click(); await sleep(400);
      out.bar2 = { cells: bars()[1].querySelectorAll('.cell').length, filled: [...bars()[1].querySelectorAll('.ct')].filter((c) => c.textContent).length };
      // pocket check
      document.querySelector('#stat').click(); await sleep(300); document.querySelector('.sheet [data-a="pocket"]').click(); await sleep(300); document.querySelector('.sheet [data-close]').click(); await sleep(300); // the switch is in Song stats
      out.pocket = [...document.querySelectorAll('.bh .pk')].map((x) => x.textContent);
      out.offp = document.querySelectorAll('.cell.offp').length;
      // the same cadence over the whole verse: repeat badges, and the stats say where to switch up
      await rhythm(0);
      document.querySelector('#fwhole').checked = true;
      [...document.querySelectorAll('.flow-i .menu-i')].find((b) => /Straight 8ths/.test(b.textContent)).click(); await sleep(400);
      out.repeats = [...document.querySelectorAll('.bh .rp')].map((x) => x.textContent);
      document.querySelector('#stat').click(); await sleep(300);
      out.variety = document.querySelector('.cadv')?.textContent;
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.trip, { n: '12', cells: 12, tag: 'triplets', same: true, first: 'Late' });
      assert.equal(r.undone, 16);
      assert.ok(r.library.includes('Triplet') && r.library.includes('Boom bap bounce'), `${r.library}`);
      assert.equal(r.bar2.cells, 12);
      assert.ok(r.bar2.filled >= 10, 'a 13-syllable bar on 12 triplets fills them');
      // only bars with stresses off the pocket say so, and those stresses are marked
      assert.ok(r.pocket.length >= 3 && r.pocket.every((x) => /^(\d+)\/(\d+)$/.test(x) && +x.split('/')[0] < +x.split('/')[1]), `${r.pocket}`);
      assert.ok(r.offp >= r.pocket.length);
      assert.deepEqual(r.repeats, ['≡3', '≡4']);
      assert.match(r.variety, /Bars 1–4 share one cadence/);
    },
  },

  {
    name: 'cadence: tap one in over the beat, write into it as a guide, hear a bar',
    audio: true,
    async run() {
      const { sleep, bars, steps, menu, type } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      await E2E.openSong(); await sleep(200);
      const out = {};
      // a fresh bar at the end, tapped on the four beats
      document.querySelector('[data-a="add-bar"]').click(); await sleep(200);
      document.querySelector('#cin').blur();
      const at = bars().length - 1, B = () => bars()[at];
      B().querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      menu(/Rhythm/).click(); await sleep(300);
      document.querySelector('.sheet [data-a="ftap"]').click(); await sleep(400);
      document.querySelector('#tgo').click();
      // wait for bar 1 to be scheduled, then tap on its beats (as heard: plus the speaker delay)
      let bar0 = null;
      for (let i = 0; i < 100 && !bar0; i++) { await sleep(30); bar0 = FP.audio.timeline().log.find((e) => e.bar === 0 && e.step === 0); }
      const beat = 60 / 90, tap = document.querySelector('#ttap');
      for (let i = 0; i < 4; i++) {
        const due = bar0.t + i * beat + FP.audio.latency() + 0.01;
        while (FP.audio.now() < due) await sleep(3);
        tap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
      }
      for (let i = 0; i < 80 && document.querySelector('#tuse').hidden; i++) await sleep(50);
      out.result = document.querySelector('#tres').textContent;
      out.dots = [...document.querySelectorAll('#tdots i')].map((d, k) => (d.classList.contains('on') ? k : -1)).filter((k) => k >= 0);
      document.querySelector('.sheet [data-a="tguide"]').click(); await sleep(400);
      out.slots = [...B().querySelectorAll('.cell.slot')].map((c) => +c.dataset.k);
      // typing fills the slots in order
      await type('one '); await type('two '); await type('three '); await type('four ');
      out.written = steps(B());
      out.movedOn = document.querySelector('.cell.act')?.closest('.blk').dataset.r === String(+B().dataset.r + 1);
      // hear the bar: its own playback, the playhead on it
      B().querySelector('.bar-n').click(); // the bar number plays it
      // the bar pulses on the beats (it may be redrawn in between, so watch for a while)
      out.pulse = false;
      for (let i = 0; i < 12; i++) { await sleep(100); out.pulse = out.pulse || B().classList.contains('pa') || B().classList.contains('pb'); }
      out.playing = FP.audio.state();
      out.playheadOnBar = !!B().querySelector('.cell.now');
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.dots, [0, 4, 8, 12], r.result);
      assert.deepEqual(r.slots, [0, 4, 8, 12]);
      assert.equal(r.written, 'one · · · two · · · three · · · four · · ·');
      assert.ok(r.movedOn, 'a filled guide moves on to the next bar');
      assert.deepEqual(r.playing, { playing: true, kind: 'bar' });
      assert.ok(r.playheadOnBar);
      assert.ok(r.pulse);
    },
  },

  {
    name: 'feel: no popup on opening a song, the header chip explains itself, the typing bar, a new song opens on its bars, themes and step size',
    async run() {
      const { sleep, bars, menu, type } = E2E;
      const out = {};
      await E2E.openSong(); await sleep(1000);
      out.noCoach = !document.querySelector('.coach'); // nothing pops up when a song opens
      // pocket check on: bars with stresses off the pocket get one chip, and it explains itself
      document.querySelector('#stat').click(); await sleep(300); document.querySelector('.sheet [data-a="pocket"]').click(); await sleep(300); document.querySelector('.sheet [data-close]').click(); await sleep(300); // the switch is in Song stats
      const bx = document.querySelector('.bh .bx');
      out.chip = bx && { text: bx.textContent, warn: bx.classList.contains('warn') };
      bx.click(); await sleep(300);
      out.info = [...document.querySelectorAll('.sheet .bi-t')].map((x) => x.textContent);
      out.infoBtn = document.querySelector('.sheet .bi .btn')?.textContent;
      document.querySelector('.sheet [data-close]').click(); await sleep(300);
      // the typing bar: the line you're writing, the step you're on marked
      bars()[0].querySelectorAll('.cell')[2].click(); await sleep(200);
      out.docked = document.querySelector('#cin').classList.contains('docked') && !document.querySelector('#typebar').hidden;
      out.on = document.querySelector('#tbl .tp.on')?.textContent;
      await type('neon '); await sleep(100);
      out.line = document.querySelector('#tbl .tps').textContent;
      // a new song opens straight onto its bars, no card in the way
      location.hash = '#/'; await sleep(400);
      document.querySelector('.fab').click(); await sleep(300);
      menu(/New song/).click(); await sleep(700);
      out.noCard = !document.querySelector('.ws-empty') && !!document.querySelector('.blk.bar');
      // accent, high contrast and step size from Settings
      location.hash = '#/'; await sleep(400);
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      document.querySelector('#acc [data-c="teal"]').click();
      document.querySelector('#hc').click();
      [...document.querySelectorAll('#zm button')].find((b) => b.textContent === 'L').click();
      const d = document.documentElement;
      out.theme = { accent: d.dataset.accent, contrast: d.dataset.contrast, color: getComputedStyle(d).getPropertyValue('--accent').trim() };
      document.querySelector('.sheet [data-close]').click(); await sleep(300);
      await E2E.openSong(); await sleep(200);
      out.cellH = Math.round(document.querySelector('#lines .cell').getBoundingClientRect().height);
      return out;
    },
    check(r, assert) {
      assert.ok(r.noCoach);
      assert.ok(r.chip && /^\d+\/\d+$/.test(r.chip.text) && r.chip.warn, JSON.stringify(r.chip));
      assert.equal(r.info.length, 1);
      assert.match(r.info[0], /of \d+ in the pocket/);
      assert.equal(r.infoBtn, 'Hear this bar');
      assert.ok(r.docked);
      assert.ok(r.on);
      assert.match(r.line, /NEON|neon/);
      assert.ok(r.noCard);
      assert.deepEqual(r.theme, { accent: 'teal', contrast: 'high', color: '#2fd4c0' });
      assert.equal(r.cellH, Math.round(38 * 1.3));
    },
  },

  {
    name: 'speed: typing in a 70-bar song; the step box stays on its step while scrolling',
    async run() {
      const { sleep } = E2E;
      S.settings.typeBar = false; // the step box floating on its step (phones type in the typing bar)
      await E2E.openSong(); await sleep(100);
      const inp = () => document.querySelector('#cin');
      const type = (v) => { const t0 = performance.now(); inp().value = v; inp().dispatchEvent(new Event('input', { bubbles: true })); return performance.now() - t0; };
      const lines = ['Late night pen tight city lights glow', 'Every single syllable is counted in the flow', 'Kick on the one and the snare on the two', 'Every word I write is a window into you'];
      document.querySelector('[data-a="add-bar"]').click(); await sleep(100);
      for (let i = 0; i < 64; i++) { type(`${lines[i % 4]} `); inp().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); }
      await sleep(300);
      const b = E2E.bars();
      b[b.length - 3].querySelectorAll('.cell')[3].click(); await sleep(50);
      const t = [];
      for (const v of ['m', 'mo', 'mon', 'mone', 'money']) { t.push(type(v)); await sleep(30); }
      // bars above only take their real height once drawn: scroll up through them and back —
      // the step box must still sit on its step
      const bar = () => { const all = E2E.bars(); return all[all.length - 3]; }; // looked up fresh: typing redraws the bar
      const box = () => inp().getBoundingClientRect(), step = () => bar().querySelectorAll('.cell')[3].getBoundingClientRect();
      for (let y = 0; y < 3; y++) { window.scrollTo(0, (document.body.scrollHeight * y) / 3); await sleep(120); }
      window.scrollTo(0, 0); await sleep(200);
      bar().scrollIntoView({ block: 'center' }); await sleep(300);
      const drift = Math.round(Math.abs(box().top - step().top) + Math.abs(box().left - step().left));
      return { bars: b.length, keystrokeMs: Math.round(t.reduce((a, x) => a + x, 0) / t.length), drift };
    },
    check(r, assert) {
      assert.ok(r.bars >= 70);
      // generous for slow CI machines; a full repaint used to take 70–90 ms on a fast desktop
      assert.ok(r.keystrokeMs < 60, `a keystroke took ${r.keystrokeMs} ms`);
      assert.ok(r.drift <= 2, `the step box drifted ${r.drift}px off its step`);
    },
  },
  {
    name: 'writing every day: rule of 100 counts new bars only, bar bank in and out, search by words and rhymes, freewrites folder, goal heads-up',
    audio: true,
    async run() {
      const { sleep, bars, menu } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      const out = {};
      const card = () => document.querySelector('.reps');
      out.card0 = card() && card().querySelector('.reps-n').textContent;
      out.order = [...document.querySelectorAll('.sec-h')].map((h) => h.firstChild.textContent.trim());
      out.grid = document.querySelectorAll('.reps-grid i').length;
      // the welcome song's bars were already there: they don't count. Two new ones do.
      await E2E.openSong(); await sleep(100);
      const inp = () => document.querySelector('#cin');
      const type = (v) => { inp().value = v; inp().dispatchEvent(new Event('input', { bubbles: true })); };
      const enter = () => inp().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      out.today0 = barsToday();
      document.querySelector('[data-a="add-bar"]').click(); await sleep(100);
      type('money on my mind '); enter(); await sleep(100);
      type('chasing all the time '); enter(); await sleep(300);
      out.today1 = barsToday();
      // move bar 1 to the bank: out of the song, into the bank; Undo puts it back and takes it out of the bank
      const first = () => bars()[0].querySelector('.bline').textContent.replace(/·/g, '').toLowerCase();
      out.first = first();
      bars()[0].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      out.menuHas = !!menu(/Move to bar bank/) && !menu(/Insert from bar bank/);
      menu(/Move to bar bank/).click(); await sleep(400);
      out.moved = { bank: S.bars.length, text: S.bars[0] && S.bars[0].text.toLowerCase(), bars: bars().length, toast: document.querySelector('#toast').textContent };
      E2E.toastAct().click(); await sleep(400);
      out.undone = { bank: S.bars.length, bars: bars().length, first: first() };
      bars()[0].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      menu(/Move to bar bank/).click(); await sleep(400);
      // and back in, below the last bar: still in the bank, and not counted again
      const nb = bars().length;
      bars()[nb - 1].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      menu(/Insert from bar bank/).click(); await sleep(300);
      document.querySelector('[data-pick]').click(); await sleep(400);
      out.inserted = { bars: bars().length - nb, last: bars()[bars().length - 1].querySelector('.bline').textContent.replace(/·/g, '').toLowerCase(), bank: S.bars.length };
      out.today2 = barsToday();
      // home: today's count, the bank's count
      location.hash = '#/'; await sleep(400);
      out.card1 = card().querySelector('.reps-n').textContent;
      out.bankRow = [...document.querySelectorAll('.row')].find((r) => /Bar bank/.test(r.textContent)).querySelector('.row-s').textContent;
      // search by words: songs and the bank, in their own sections
      const q = document.querySelector('#q');
      q.value = 'pen tight'; q.dispatchEvent(new Event('input', { bubbles: true })); await sleep(300);
      out.words = { secs: [...document.querySelectorAll('#results .sec-h')].map((h) => h.firstChild.textContent.trim()), modes: !document.querySelector('#qmode').hidden, homeHidden: document.querySelector('#home-main').hidden };
      // by rhyme: lines that end on a rhyme for "snow" (…city lights glow)
      document.querySelector('[data-m="rhyme"]').click(); await sleep(50);
      q.value = 'snow'; q.dispatchEvent(new Event('input', { bubbles: true })); await sleep(300);
      const findHit = () => [...document.querySelectorAll('#results [data-a="hit"]')].find((r) => /glow/.test(r.textContent));
      for (let i = 0; i < 30 && !findHit(); i++) await sleep(100); // the dictionary can answer mid-search, and it's redone
      const hit = findHit();
      out.rhyme = { head: document.querySelector('#results .sec-h')?.firstChild.textContent.trim(), mark: hit && hit.querySelector('mark').textContent, tag: hit && hit.querySelector('.row-s').textContent };
      // tapping it opens the song at that line, lit
      hit.click(); await sleep(400);
      out.jump = { song: location.hash.startsWith('#/e/'), found: !!document.querySelector('.blk.found'), line: document.querySelector('.blk.found .bline')?.textContent.replace(/·/g, '').toLowerCase() };
      // the bank page: a bar into a new song (Select → Verse)
      location.hash = '#/b'; await sleep(400);
      out.bankPage = { title: document.querySelector('.tb-t').textContent, rows: document.querySelectorAll('#bl .row').length };
      document.querySelector('#bksel').click(); await sleep(200);
      document.querySelector('#bl [data-pk]').click(); await sleep(200);
      document.querySelector('[data-a="bksverse"]').click(); await sleep(300);
      menu(/^New song/).click(); await sleep(300);
      document.querySelector('.sheet form').requestSubmit(); await sleep(900);
      out.newSong = { lines: bars().map((b) => b.querySelector('.bline').textContent.replace(/·/g, '').trim().toLowerCase()).filter(Boolean) };
      out.today3 = barsToday();
      // the rule of 100: a smaller target, hidden and shown again
      location.hash = '#/'; await sleep(400);
      card().click(); await sleep(300);
      document.querySelector('#rt [data-v="25"]').click(); await sleep(300);
      out.target = document.querySelector('.reps .reps-n').textContent;
      document.querySelector('#rshow').click(); await sleep(300);
      out.hidden = !document.querySelector('.reps');
      document.querySelector('#rshow').click(); await sleep(300);
      closeAllSheets(); await sleep(300);
      out.backup = { bars: backupData().bars.length, reps: !!backupData().reps.days };
      // freewrites: their own folder; a goal reached is a heads-up
      [...document.querySelectorAll('.row')].find((r) => /Freewrites/.test(r.textContent)).click(); await sleep(500);
      out.fwPage = { title: document.querySelector('.tb-t').textContent, empty: !!document.querySelector('.empty') };
      document.querySelector('[data-a="fwnew"]').click(); await sleep(400);
      document.querySelector('[data-a="fwstart"]').click(); await sleep(900);
      const fin = () => document.querySelector('#fmin');
      const write = (v) => { fin().value = v; fin().dispatchEvent(new Event('input', { bubbles: true })); };
      write(`${Array.from({ length: 12 }, (_, i) => `line number ${i + 1} on the beat`).join('\n')}\n`); await sleep(200);
      out.near = { goal: document.querySelector('#fmgoal').className, text: document.querySelector('#fmgoal').textContent, hit: document.querySelector('#fmhit').classList.contains('show') };
      write(`${Array.from({ length: 4 }, (_, i) => `line number ${i + 13} on the beat`).join('\n')}\n`); await sleep(200);
      out.met = { text: document.querySelector('#fmgoal').textContent, hit: document.querySelector('#fmhit').classList.contains('show'), msg: document.querySelector('#fmhit').textContent };
      await sleep(5300);
      out.faded = !document.querySelector('#fmhit').classList.contains('show');
      document.querySelector('#fmdone').click(); await sleep(600);
      closeAllSheets(); await sleep(300);
      out.today4 = barsToday();
      history.back(); await sleep(500);
      out.fwList = [...document.querySelectorAll('.row')].map((r) => r.querySelector('.row-s').textContent)[0];
      location.hash = '#/'; await sleep(400);
      out.projects = [...document.querySelectorAll('.row-t')].map((t) => t.textContent);
      return out;
    },
    check(r, assert) {
      assert.equal(r.card0, '0 / 100 bars today');
      assert.deepEqual(r.order, ['Recent', 'Your writing', 'Projects']);
      assert.equal(r.grid, 100);
      assert.equal(r.today0, 0, 'bars already there don’t count');
      assert.equal(r.today1, 2, 'two new bars, two reps');
      assert.ok(r.menuHas, 'Move to bar bank; nothing to insert from an empty bank');
      assert.deepEqual(r.moved, { bank: 1, text: r.first, bars: r.moved.bars, toast: 'Moved to the bar bankUndo' });
      assert.deepEqual(r.undone, { bank: 0, bars: r.moved.bars + 1, first: r.first });
      assert.deepEqual(r.inserted, { bars: 0, last: r.first, bank: 1 }, 'the empty last bar takes it; it stays in the bank');
      assert.equal(r.today2, 2, 'bars moved and put back don’t count again');
      assert.equal(r.card1, '2 / 100 bars today');
      assert.equal(r.bankRow, '1 bar saved');
      assert.deepEqual(r.words, { secs: ['Songs', 'Bar bank'], modes: true, homeHidden: true });
      assert.deepEqual(r.rhyme, { head: 'Lines ending on “snow”', mark: 'glow', tag: 'Late Night · rhyme' });
      assert.ok(r.jump.song && r.jump.found, 'opens at the line');
      assert.match(r.jump.line, /glow$/);
      assert.deepEqual(r.bankPage, { title: 'Bar bank', rows: 1 });
      assert.deepEqual(r.newSong, { lines: [r.first] });
      assert.equal(r.today3, 2);
      assert.equal(r.target, '2 / 25 bars today');
      assert.ok(r.hidden);
      assert.deepEqual(r.backup, { bars: 1, reps: true });
      assert.deepEqual(r.fwPage, { title: 'Freewrites', empty: true });
      assert.match(r.near.goal, /\bnear\b/, 'four bars out: the goal warms up');
      assert.equal(r.near.text, '12/16 bars');
      assert.ok(!r.near.hit);
      assert.deepEqual(r.met, { text: '16 bars ✓', hit: true, msg: '16 bars ✓ Keep going, or tap Done.' });
      assert.ok(r.faded, 'the note gets out of the way');
      assert.equal(r.today4, 18);
      assert.match(r.fwList, /^16 bars · /);
      assert.equal(r.projects.filter((t) => t === 'Freewrites').length, 1, 'Freewrites once, under Your writing — not in Projects');
    },
  },
  {
    name: 'style: Occult in Settings — its own palette and serif type, theme and accent rows put away, back to Clean',
    async run() {
      const { sleep } = E2E;
      const out = {};
      document.querySelector('[data-a="settings"]').click(); await sleep(400);
      const deps = () => [...document.querySelectorAll('.sty-dep')].map((r) => getComputedStyle(r).display !== 'none');
      out.before = { style: document.documentElement.dataset.style || null, deps: deps() };
      document.querySelector('#sty [data-v="occult"]').click(); await sleep(300);
      const cs = getComputedStyle(document.documentElement);
      out.occult = {
        style: document.documentElement.dataset.style, deps: deps(), saved: S.settings.style,
        accent: cs.getPropertyValue('--accent').trim(), sub: document.querySelector('#stys').textContent,
        theme: document.querySelector('meta[name="theme-color"]').content,
      };
      closeAllSheets(); await sleep(300);
      out.serif = /Garamond|Palatino|Georgia|serif/.test(getComputedStyle(document.querySelector('.row-t')).fontFamily);
      document.querySelector('[data-a="settings"]').click(); await sleep(400);
      document.querySelector('#sty [data-v="clean"]').click(); await sleep(300);
      out.after = { style: document.documentElement.dataset.style || null, deps: deps(), saved: S.settings.style ?? null };
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.before, { style: null, deps: [true, true] });
      assert.deepEqual(r.occult, { style: 'occult', deps: [false, false], saved: 'occult', accent: '#d4a94f', sub: 'Candle-gold and blood-red on black, old serif type', theme: '#07050a' });
      assert.ok(r.serif, 'titles in the old face');
      assert.deepEqual(r.after, { style: null, deps: [true, true], saved: null });
    },
  },
  {
    name: 'workflow: continue where you were, status filter, rehearse, best take, bank tags, freewrite setup, bars left today, bank rhymes, harvest fitted, the week',
    audio: true,
    async run() {
      const { sleep, menu } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      const out = {};
      const song = S.files.find((f) => f.title === 'Late Night');
      out.cont0 = !!document.querySelector('.cont');
      // open a song, go back: Continue takes you there
      await E2E.openSong(); await sleep(200);
      location.hash = '#/'; await sleep(400);
      out.cont = document.querySelector('.cont')?.textContent.replace(/\s+/g, ' ').trim();
      document.querySelector('.cont').click(); await sleep(600);
      out.contOpen = location.hash === `#/e/${song.id}`;
      // status: Done from the song's Finish checklist, then the home filter
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      menu(/^Finish checklist/).click(); await sleep(300);
      document.querySelector('.sheet [data-fin="done"]').click(); await sleep(400);
      out.status = song.status;
      // rehearse the first section: the words light up as the beat reaches them
      [...document.querySelectorAll('.blk.label')][0].click(); await sleep(300);
      menu(/^Rehearse/).click(); await sleep(2600);
      out.rehearse = { open: !!document.querySelector('.rehm'), lines: document.querySelectorAll('.rh-l').length, now: !!document.querySelector('.rh-l.now'), lit: document.querySelectorAll('.rh-l.now span.sung, .rh-l.now span.on').length > 0, playing: FP.audio.state().playing };
      document.querySelector('#rhdone').click(); await sleep(300);
      out.rehearseClosed = !document.querySelector('.rehm') && !FP.audio.state().playing;
      // best take: starred and first
      const blob = new Blob([new Uint8Array(100)], { type: 'audio/webm' });
      await FP.db.put('recordings', { id: 'tk1', fileId: song.id, name: 'Take 1', blob, mime: 'audio/webm', duration: 2, created: Date.now() - 5000 });
      await FP.db.put('recordings', { id: 'tk2', fileId: song.id, name: 'Take 2', blob, mime: 'audio/webm', duration: 2, created: Date.now() });
      document.querySelector('[data-a="panel"][data-v="takes"]').click(); await sleep(500);
      out.takes0 = [...document.querySelectorAll('#takes .row-t')].map((x) => x.textContent);
      document.querySelector('[data-a="tmore"][data-id="tk1"]').click(); await sleep(300);
      menu(/Mark as best take/).click(); await sleep(500);
      out.takes1 = [...document.querySelectorAll('#takes .row-t')].map((x) => x.textContent);
      location.hash = '#/'; await sleep(400);
      out.pill = [...document.querySelectorAll('#songl .row-t')].map((x) => x.textContent);
      document.querySelector('#stf [data-st="done"]').click(); await sleep(200);
      out.done = document.querySelectorAll('#songl .row').length;
      document.querySelector('#stf [data-st="idea"]').click(); await sleep(200);
      out.ideas = document.querySelector('#songl .empty h3')?.textContent;
      document.querySelector('#stf [data-st="idea"]').click(); await sleep(200);
      // the bank: a bar, tagged; the tag filters
      await bankAdd(SH.spreadCells('city lights glow', 'even'), song);
      location.hash = '#/b'; await sleep(400);
      document.querySelector('#bl .row').click(); await sleep(300);
      menu(/^Tags/).click(); await sleep(300);
      document.querySelector('#tgs [data-t="Punchline"]').click(); await sleep(300);
      document.querySelector('.sheet [data-close].btn').click(); await sleep(500);
      out.tags = S.bars[0].tags;
      document.querySelector('#tagf [data-tag="Punchline"]').click(); await sleep(200);
      out.tagged = { rows: document.querySelectorAll('#bl .row').length, label: document.querySelector('#bl .tag')?.textContent };
      // a freewrite from the card: the setup sheet, a pattern and its tempo, a goal
      location.hash = '#/'; await sleep(400);
      document.querySelector('.reps [data-a="fwgo"]').click(); await sleep(400);
      out.setup = { title: document.querySelector('.sheet h2')?.textContent, beats: document.querySelectorAll('#fwb [data-pat]').length };
      document.querySelector('#fwb [data-pat="p-trap"]').click(); await sleep(100);
      out.setupBpm = document.querySelector('#fwbpm').textContent;
      document.querySelector('#fwg [data-g="2"]').click(); await sleep(100);
      const today0 = barsToday();
      document.querySelector('[data-a="fwstart"]').click(); await sleep(1200);
      const fw = S.files.find((x) => x.id === location.hash.split('/')[2]);
      out.fw = { beat: fw.beat.def, bpm: fw.bpm, status: fw.status, flow: !!document.querySelector('.flowm'), goal: document.querySelector('#fmgoal').textContent, day: document.querySelector('#fmday').textContent };
      // a pause after a line ending on "snow": the banked "…glow" comes up; tapping it adds it as the next line, not counted
      const inp = () => document.querySelector('#fmin');
      const write = (v) => { inp().value = v; inp().dispatchEvent(new Event('input', { bubbles: true })); };
      const enter = () => inp().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      write('walking home in the snow'); enter(); await sleep(100);
      write('cold wind blow'); await sleep(3300);
      out.bankRhyme = document.querySelector('#fmrhy .fm-bk')?.textContent;
      document.querySelector('#fmrhy .fm-bk')?.click(); await sleep(300);
      out.lines = [...document.querySelectorAll('.fm-l .fm-t')].map((x) => x.textContent);
      out.counted = barsToday() - today0;
      // done: the harvest fits what it copies to the beat
      document.querySelector('#fmdone').click(); await sleep(600);
      out.fitOn = document.querySelector('#hvfit')?.checked;
      document.querySelectorAll('.hv-l')[0].click(); document.querySelectorAll('.hv-l')[1].click(); await sleep(100);
      document.querySelector('[data-a="hvhere"]').click(); await sleep(300);
      document.querySelector('.sheet form').requestSubmit(); await sleep(500);
      out.harvest = document.querySelector('#toast').textContent;
      // the week
      closeAllSheets(); await sleep(200);
      recapSheet(); await sleep(300);
      out.week = { title: document.querySelector('.sheet h2')?.textContent, days: document.querySelectorAll('.wk-d').length, big: document.querySelector('.recap-big b')?.textContent };
      return out;
    },
    check(r, assert) {
      assert.ok(!r.cont0, 'nothing to continue on a first visit');
      assert.match(r.cont, /^Continue\s*Late Night · bar 6$/, 'no bar picked: back at its last bar');
      assert.ok(r.contOpen);
      assert.equal(r.status, 'done');
      assert.deepEqual(r.rehearse, { open: true, lines: 4, now: true, lit: true, playing: true });
      assert.ok(r.rehearseClosed, 'Done stops the loop');
      assert.deepEqual(r.takes0, ['Take 2', 'Take 1']);
      assert.deepEqual(r.takes1, ['Take 1 ★ Best', 'Take 2']);
      assert.match(r.pill[0], /^Late Night Done$/);
      assert.equal(r.done, 1);
      assert.equal(r.ideas, 'None yet');
      assert.deepEqual(r.tags, ['Punchline']);
      assert.deepEqual(r.tagged, { rows: 1, label: 'Punchline' });
      assert.deepEqual(r.setup, { title: 'Freewrite', beats: 5 });
      assert.equal(r.setupBpm, '140', 'a pattern brings its tempo');
      assert.deepEqual(r.fw, { beat: 'p-trap', bpm: 140, status: 'idea', flow: true, goal: '0/32 bars', day: '100 bars left today' });
      assert.match(r.bankRhyme || '', /city lights glow/);
      assert.deepEqual(r.lines, ['walking home in the snow', 'cold wind blow', 'city lights glow']);
      assert.equal(r.counted, 2, 'the bar from the bank isn’t counted again');
      assert.ok(r.fitOn, 'fit to the beat is on by default');
      assert.equal(r.harvest, '2 lines copied to “Verse”, fitted to the beatUndo');
      assert.deepEqual(r.week, { title: 'Your week', days: 7, big: '2' });
    },
  },
  {
    name: 'bank to demo: where bars went, unused only, by sound, build a verse, a demo with hooks from the bank, fill from bank, what fits here',
    async run() {
      const { sleep, menu } = E2E;
      const out = {};
      const song = S.files.find((f) => f.title === 'Late Night');
      const add = async (text, tags) => { const b = await bankAdd(SH.spreadCells(text, 'even'), song); if (tags) { b.tags = tags; await saveNow('bars', b); } return b; };
      await add('money on my mind', ['Hook']);
      await add('always on the grind', ['Hook']);
      await add('city lights glow');
      await add('moving kind of slow');
      await add('watch the eagles fly');
      await add('reach up for the sky');
      await add('lonely word orange');
      const texts = (f, from = 0, to = 1e9) => f.sheet.slice(from, to).filter((r) => r.type === 'bar').map((r) => barView(r.cells).text.toLowerCase());
      // the bank page: everything unused; by sound, the bars that rhyme together
      location.hash = '#/b'; await sleep(400);
      out.sub = document.querySelector('.tb-s')?.textContent;
      document.querySelector('[data-view="sound"]').click(); await sleep(200);
      out.groups = [...document.querySelectorAll('.bkg-w')].map((x) => x.textContent.split(' · ').sort().join(' '));
      out.alone = document.querySelector('.bkg-n')?.textContent;
      // build a verse from glow / slow: a new song, its first section, both bars
      const gi = out.groups.indexOf('glow slow');
      document.querySelectorAll('[data-a="bkverse"]')[gi].click(); await sleep(300);
      menu(/^New song/).click(); await sleep(300);
      document.querySelector('.sheet form').requestSubmit(); await sleep(900);
      const vf = S.files.find((x) => x.id === location.hash.split('/')[2]);
      out.verse = { labels: vf.sheet.filter((r) => r.type === 'label').map((r) => r.text), bars: texts(vf).sort(), toast: document.querySelector('#toast').textContent };
      // back in the bank: those two are "in" that song; Unused only hides them
      location.hash = '#/b'; await sleep(400);
      document.querySelector('[data-view="list"]').click(); await sleep(200);
      out.inSong = [...document.querySelectorAll('#bl .row.used .row-s')].map((x) => /in Verse/.test(x.textContent)).length;
      document.querySelector('#bku').click(); await sleep(200);
      out.unusedRows = document.querySelectorAll('#bl .row').length;
      document.querySelector('#bku').click(); await sleep(200);
      // a demo: + → Demo song, the shape, the hooks from the bank
      location.hash = '#/'; await sleep(400);
      document.querySelector('.fab[data-a="add"]').click(); await sleep(300);
      menu(/^Demo song/).click(); await sleep(500);
      out.setup = { title: document.querySelector('.sheet h2')?.textContent, shapes: document.querySelectorAll('#dms [data-shape]').length, hook: !!document.querySelector('#dmhook')?.checked };
      document.querySelector('#dms [data-shape="vhvh"]').click(); await sleep(100);
      out.parts = document.querySelector('#dmp').textContent;
      document.querySelector('[data-a="dmgo"]').click(); await sleep(300);
      document.querySelector('.sheet form').requestSubmit(); await sleep(1000);
      const df = S.files.find((x) => x.id === location.hash.split('/')[2]);
      const labelAt = (name, k = 1) => df.sheet.map((r, i) => (r.type === 'label' && r.text === name ? i : -1)).filter((i) => i >= 0)[k - 1];
      const sec = (name, k) => { const a = labelAt(name, k); let z = a + 1; while (z < df.sheet.length && df.sheet[z].type !== 'label') z++; return texts(df, a + 1, z); };
      out.demo = { title: df.title, status: df.status, labels: df.sheet.filter((r) => r.type === 'label').map((r) => r.text), bars: df.sheet.filter((r) => r.type === 'bar').length, hook1: sec('Hook', 1), hook2: sec('Hook', 2), verse1: sec('Verse 1').filter(Boolean).length };
      // Verse 1 → Fill from bank: the unused bars left, rhyming pairs first
      [...document.querySelectorAll('.blk.label')][0].click(); await sleep(300);
      menu(/^Fill from bank/).click(); await sleep(500);
      out.filled = sec('Verse 1').filter(Boolean);
      // Insert from bar bank below "…sky" (or "…fly"): the rhyme for it comes first, under Fits here
      const a = labelAt('Verse 1');
      const r2 = df.sheet.findIndex((r, i) => i > a && r.type === 'bar' && /(sky|fly)$/.test(barView(r.cells).text));
      const pair = /sky$/.test(barView(df.sheet[r2].cells).text) ? 'fly' : 'sky';
      const blk = [...document.querySelectorAll('.blk')].find((b) => +b.dataset.r === r2) || document.querySelectorAll('.blk.bar')[r2 - a - 1];
      blk.querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      menu(/Insert from bar bank/).click(); await sleep(400);
      out.fits = { head: document.querySelector('#bpl .sec-h')?.firstChild.textContent.trim(), first: new RegExp(`${pair}$`).test(document.querySelector('#bpl .row .row-t')?.textContent || ''), why: document.querySelector('#bpl .tag.fit')?.textContent, fit: document.querySelector('#bpfit')?.checked };
      closeAllSheets(); await sleep(200);
      // home: the demo's row says how far along it is
      location.hash = '#/'; await sleep(400);
      out.row = [...document.querySelectorAll('#songl .row')].find((x) => x.querySelector('.row-t').textContent.startsWith('Demo'))?.querySelector('.row-s').textContent;
      return out;
    },
    check(r, assert) {
      assert.match(r.sub, /7 bars · 7 unused/);
      assert.ok(r.groups.includes('glow slow') && r.groups.includes('grind mind') && r.groups.includes('fly sky'), `groups: ${r.groups}`);
      assert.match(r.alone || '', /1 bar with no rhyme partner/);
      assert.deepEqual(r.verse, { labels: ['Verse'], bars: ['city lights glow', 'moving kind of slow'], toast: '2 bars from the bank, fitted to the beatUndo' });
      assert.equal(r.inSong, 2);
      assert.equal(r.unusedRows, 5);
      assert.deepEqual(r.setup, { title: 'New demo song', shapes: 3, hook: true });
      assert.equal(r.parts, 'Verse 1 16 · Hook 8 · Verse 2 16 · Hook 8 — 48 bars');
      assert.equal(r.demo.title, 'Demo');
      assert.equal(r.demo.status, 'draft');
      assert.deepEqual(r.demo.labels, ['Verse 1', 'Hook', 'Verse 2', 'Hook']);
      assert.equal(r.demo.bars, 48);
      assert.equal(r.demo.hook1.length, 8);
      assert.deepEqual([...new Set(r.demo.hook1)].sort(), ['always on the grind', 'money on my mind'], 'the hook: the Hook bars, repeated');
      assert.deepEqual(r.demo.hook2, r.demo.hook1, 'both hooks the same');
      assert.equal(r.demo.verse1, 0);
      assert.deepEqual([...r.filled.slice(0, 2)].sort(), ['reach up for the sky', 'watch the eagles fly'], 'a rhyming pair first');
      assert.deepEqual(r.filled.slice(2), ['lonely word orange'], 'then what’s left; bars in songs already stay out');
      assert.deepEqual(r.fits, { head: 'Fits here', first: true, why: r.fits.why, fit: true });
      assert.match(r.fits.why || '', /^rhymes with/);
      assert.match(r.row || '', /^19 of 48 bars · /);
    },
  },
  {
    name: 'demo workflow: linked hooks, Flow into a section, harvest into a section, finish checklist, Continue’s next step, bank views / order / select, drills for the demo, the week',
    audio: true,
    async run() {
      const { sleep, menu } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      const out = {};
      syl.online = false;
      const song = S.files.find((f) => f.title === 'Late Night');
      const add = async (text, tags) => { const b = await bankAdd(SH.spreadCells(text, 'even'), song); if (tags) { b.tags = tags; await saveNow('bars', b); } return b; };
      await add('money on my mind', ['Hook']);
      await add('always on the grind', ['Hook']);
      await add('city lights glow');
      await add('moving kind of slow', ['Multi']);
      const texts = (f, a, z) => f.sheet.slice(a, z).filter((r) => r.type === 'bar').map((r) => barView(r.cells).text.toLowerCase());
      // a demo, its hooks from the bank, linked
      document.querySelector('.fab[data-a="add"]').click(); await sleep(300);
      menu(/^Demo song/).click(); await sleep(500);
      document.querySelector('#dms [data-shape="vhvh"]').click(); await sleep(100);
      document.querySelector('[data-a="dmgo"]').click(); await sleep(300);
      document.querySelector('.sheet form').requestSubmit(); await sleep(1000);
      const df = S.files.find((x) => x.id === location.hash.split('/')[2]);
      const labels = () => df.sheet.map((r, i) => (r.type === 'label' ? i : -1)).filter((i) => i >= 0);
      const sec = (name, k = 1) => { const a = labels().filter((i) => df.sheet[i].text === name)[k - 1]; let z = a + 1; while (z < df.sheet.length && df.sheet[z].type !== 'label') z++; return texts(df, a + 1, z); };
      const labelEl = (name, k = 1) => [...document.querySelectorAll('.blk.label')].filter((b) => b.textContent.startsWith(name))[k - 1];
      out.linked = document.querySelectorAll('.blk.label .lnk').length;
      // the empty verses fold to one row each; the section map; a visible ⋯ on every label
      out.fold = { rows: document.querySelectorAll('.blk.fold').length, text: document.querySelector('.blk.fold .fold-m b')?.textContent, hidden: document.querySelectorAll('.blk.hid').length, map: [...document.querySelectorAll('#smap .sm-c span')].map((x) => x.textContent), more: document.querySelectorAll('.blk.label .lb-more').length };
      document.querySelectorAll('.blk.fold [data-a="fold-open"]')[1].click(); await sleep(300);
      out.unfold = { rows: document.querySelectorAll('.blk.fold').length, hidden: document.querySelectorAll('.blk.hid').length };
      // clear the first hook's first bar: the second hook follows
      const h1 = labels().find((i) => df.sheet[i].text === 'Hook');
      document.querySelector(`.blk[data-r="${h1 + 1}"] [data-a="bar-menu"]`).click(); await sleep(300);
      menu(/^Clear bar/).click(); await sleep(400);
      out.follow = { h1: sec('Hook', 1)[0], h2: sec('Hook', 2)[0], rest: sec('Hook', 2)[1] };
      // unlink: the label menu, and the marks go
      labelEl('Hook', 2).click(); await sleep(300);
      out.menu = [...document.querySelectorAll('.sheet .menu-i span')].map((x) => x.textContent);
      menu(/^Unlink/).click(); await sleep(300);
      out.unlinked = document.querySelectorAll('.blk.label .lnk').length;
      // Flow into Verse 1: each line into its next empty bar
      labelEl('Verse 1').click(); await sleep(300);
      menu(/^Write in Flow/).click(); await sleep(500);
      out.flowIntro = document.querySelector('#fmintro')?.textContent.slice(0, 13);
      const inp = () => document.querySelector('#fmin');
      const write = (v) => { inp().value = v; inp().dispatchEvent(new Event('input', { bubbles: true })); };
      const enter = () => inp().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      write('pen to the paper every night'); enter(); await sleep(100);
      write('turning all the dark into light'); enter(); await sleep(100);
      document.querySelector('#fmdone').click(); await sleep(600);
      out.verse1 = sec('Verse 1').slice(0, 3);
      // the harvest, into another section of this song: Verse 2
      document.querySelectorAll('.hv-l')[0].click(); document.querySelectorAll('.hv-l')[1].click(); await sleep(100);
      document.querySelector('[data-a="hvinto"]').click(); await sleep(300);
      menu(/^Demo · Verse 2/).click(); await sleep(600);
      out.verse2 = sec('Verse 2').slice(0, 3);
      out.intoToast = document.querySelector('#toast').textContent;
      // the finish checklist: six steps, the first not done; Rehearse ticks its step
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      out.finHint = menu(/^Finish checklist/)?.textContent;
      menu(/^Finish checklist/).click(); await sleep(300);
      out.fin = { steps: document.querySelectorAll('.fin .row').length, done: document.querySelectorAll('.fin .row.on').length };
      document.querySelector('[data-fin="rehearse"]').click(); await sleep(800);
      out.rehearsing = !!document.querySelector('.rehm');
      document.querySelector('#rhdone')?.click(); await sleep(300);
      out.rehearsed = !!(df.finish && df.finish.rehearsed);
      // a section can be recorded on its own
      labelEl('Verse 2').click(); await sleep(300);
      out.recItem = !!menu(/^Record this section/);
      closeAllSheets(); await sleep(200);
      // home: Continue says what's next — Verse 1's empty bars — and fills them from the bank
      location.hash = '#/'; await sleep(500);
      out.next = document.querySelector('.cont-next')?.textContent.replace(/\s+/g, ' ').trim();
      out.today = { card: !!document.querySelector('.today .cont') && !!document.querySelector('.today .reps'), write: document.querySelector('.cont-next [data-a="cflow"]')?.textContent.trim() };
      document.querySelector('.cont-next [data-a="cfill"]').click(); await sleep(1000);
      out.filled = sec('Verse 1').filter(Boolean).length;
      // one tap from home: Flow into Verse 1, its empty bars the goal
      location.hash = '#/'; await sleep(500);
      document.querySelector('.cont-next [data-a="cflow"]').click(); await sleep(1000);
      out.oneTap = { flow: !!document.querySelector('.flowm'), goal: document.querySelector('#fmgoal')?.textContent, into: document.querySelector('#fmintro')?.textContent.slice(0, 13) };
      document.querySelector('#fmdone').click(); await sleep(400);
      // the bank: by tag, by song, an order, picking several
      location.hash = '#/b'; await sleep(400);
      document.querySelector('[data-view="tag"]').click(); await sleep(200);
      out.byTag = [...document.querySelectorAll('.bkg-t')].map((x) => x.textContent);
      document.querySelector('[data-view="song"]').click(); await sleep(200);
      out.bySong = [...document.querySelectorAll('.bkg-t')].map((x) => x.textContent);
      document.querySelector('[data-view="list"]').click(); await sleep(200);
      // the grids: a row's steps under its words; then one big, against a pattern, played
      document.querySelector('#bkgr').click(); await sleep(200);
      out.colors = { rows: document.querySelectorAll('#bl .row.rc').length, cells: document.querySelectorAll('#bl .cell.rh').length > 0 };
      out.grids = { rows: document.querySelectorAll('#bl .bk-grid').length, cells: document.querySelector('#bl .bk-grid').children.length, words: [...document.querySelectorAll('#bl .bk-grid')].some((g) => [...g.querySelectorAll('.ct')].some((c) => c.textContent)), drums: document.querySelectorAll('#bl .bk-grid .dr i').length > 0 };
      document.querySelector('#bl .row').click(); await sleep(300);
      menu(/^See the grid/).click(); await sleep(300);
      const big = () => document.querySelector('.sheet .bk-grid.big');
      out.big = { cells: big().children.length, stressed: big().querySelectorAll('.ct.s1').length > 0, picked: document.querySelectorAll('#bkgp .chip.on').length };
      document.querySelectorAll('#bkgp [data-pat]')[1].click(); await sleep(200);
      out.big.pat = S.settings.bankPat === document.querySelectorAll('#bkgp [data-pat]')[1].dataset.pat;
      document.querySelector('[data-a="bkgplay"]').click(); await sleep(700);
      out.big.playing = FP.audio.state().playing && !!big().querySelector('.cell.now');
      closeAllSheets(); await sleep(300);
      out.big.stopped = !FP.audio.state().playing;
      document.querySelector('#bkgr').click(); await sleep(200);
      document.querySelector('#bks').click(); await sleep(200);
      out.sort = { label: document.querySelector('#bks').textContent, first: document.querySelector('#bl .row-t').textContent };
      document.querySelector('#bks').click(); document.querySelector('#bks').click(); document.querySelector('#bks').click(); await sleep(200);
      document.querySelector('#bksel').click(); await sleep(200);
      const pks = document.querySelectorAll('#bl [data-pk]');
      pks[0].click(); await sleep(100); document.querySelectorAll('#bl [data-pk]')[1].click(); await sleep(100);
      out.picked = document.querySelector('#bkn').textContent;
      document.querySelector('[data-a="bkstag"]').click(); await sleep(300);
      document.querySelector('#btgs [data-t="Punchline"]').click(); await sleep(300);
      document.querySelector('.sheet [data-close].btn').click(); await sleep(500);
      out.bulkTagged = S.bars.filter((b) => (b.tags || []).includes('Punchline')).length;
      document.querySelector('#bksel').click(); await sleep(200);
      document.querySelectorAll('#bl [data-pk]')[0].click(); await sleep(100);
      document.querySelector('[data-a="bksdel"]').click(); await sleep(400);
      out.deleted = S.bars.length;
      E2E.toastAct().click(); await sleep(400);
      out.restored = S.bars.length;
      // the Workshop: drills for the demo; the bars go into it
      location.hash = '#/w'; await sleep(500);
      out.forDemo = { head: [...document.querySelectorAll('.sec-h')].map((h) => h.firstChild.textContent.trim()).find((t) => /^For /.test(t)), rows: [...document.querySelectorAll('[data-a="wsdemo"]')].map((r) => r.dataset.id) };
      document.querySelector('[data-a="wsdemo"][data-id="steady"]').click(); await sleep(300);
      out.drillFor = document.querySelector('.drl-for')?.textContent;
      const din = () => document.querySelector('#din');
      for (const l of ['Late night pen tight city lights glow', 'Every single syllable is counted in the flow', 'Kick on the one and the snare on the two', 'Every word I write is a window into you', 'Say it how I feel it let the rhythm take control', 'Pressure make a diamond every bar a piece of soul', 'Running through the city with the window rolled down low', 'Every little moment that I had I let it go']) {
        if (document.querySelector('.drl.done')) break;
        din().value = l; din().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await sleep(80);
      }
      if (!document.querySelector('.drl.done')) { document.querySelector('#dend').click(); }
      await sleep(600);
      const n2 = sec('Verse 2').filter(Boolean).length;
      document.querySelector('#dsend').click(); await sleep(300);
      out.sendTo = [...document.querySelectorAll('.sheet .menu-i span')].map((x) => x.textContent).filter((t) => t.includes('·')).length;
      menu(/^Demo · Verse 2/).click(); await sleep(1000);
      out.sent = sec('Verse 2').filter(Boolean).length - n2;
      // the week: the demo, and how far it got
      closeAllSheets(); await sleep(200);
      recapSheet(); await sleep(300);
      out.week = [...document.querySelectorAll('.sheet .row')].map((r) => r.textContent).find((t) => t.startsWith('Demo'));
      // a new song: after a bar ending on "night", the strip offers the banked bar that rhymes
      closeAllSheets(); await sleep(200);
      await add('shining so bright');
      location.hash = '#/'; await sleep(300);
      await quickFile(); await sleep(700);
      const cin = () => document.querySelector('#cin');
      cin().value = 'walking in the night '; cin().dispatchEvent(new Event('input', { bubbles: true }));
      cin().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await sleep(1200);
      out.strip = [...document.querySelectorAll('#strip .bkc')].map((x) => x.textContent);
      document.querySelector('#strip .bkc')?.click(); await sleep(400);
      out.stripIn = S.cur.sheet.filter((x) => x.type === 'bar').map((x) => barView(x.cells).text.toLowerCase()).filter(Boolean);
      // its row: the bars, then (all written) the next step
      return out;
    },
    check(r, assert) {
      assert.equal(r.linked, 2, 'both hooks marked linked');
      assert.deepEqual(r.fold, { rows: 2, text: '16 empty bars', hidden: 30, map: ['Verse 1', 'Hook', 'Verse 2', 'Hook'], more: 4 });
      assert.deepEqual(r.unfold, { rows: 1, hidden: 15 });
      assert.deepEqual(r.follow, { h1: '', h2: '', rest: r.follow.rest });
      assert.ok(r.follow.rest, 'the rest of the hook stays');
      assert.ok(r.menu.includes('Write in Flow') && r.menu.includes('Record this section') && r.menu.includes('Unlink'), r.menu.join(', '));
      assert.equal(r.unlinked, 0);
      assert.equal(r.flowIntro, 'Into Verse 1:');
      assert.deepEqual(r.verse1, ['pen to the paper every night', 'turning all the dark into light', '']);
      assert.deepEqual(r.verse2, ['pen to the paper every night', 'turning all the dark into light', '']);
      assert.match(r.intoToast, /^2 bars into “Verse 2”, fitted to the beatUndo$/);
      assert.match(r.finHint || '', /Next: write/);
      assert.deepEqual(r.fin, { steps: 6, done: 0 });
      assert.ok(r.rehearsing && r.rehearsed, 'Rehearse from the checklist ticks it');
      assert.ok(r.recItem);
      assert.match(r.next || '', /^Verse 1 · 14 bars to write/);
      assert.equal(r.filled, 4, 'two lines from Flow, two bars from the bank');
      assert.deepEqual(r.today, { card: true, write: 'Write Verse 1' });
      assert.deepEqual(r.oneTap, { flow: true, goal: '0/12 bars', into: 'Into Verse 1:' });
      assert.deepEqual(r.colors, { rows: 4, cells: true });
      assert.deepEqual(r.strip, ['shining so bright']);
      assert.deepEqual(r.stripIn, ['walking in the night', 'shining so bright']);
      assert.deepEqual(r.byTag, ['Hook', 'Multi', 'No tag yet']);
      assert.ok(r.bySong.includes('In Demo'), r.bySong.join(', '));
      assert.deepEqual(r.grids, { rows: 4, cells: 16, words: true, drums: true });
      assert.deepEqual(r.big, { cells: 16, stressed: true, picked: 1, pat: true, playing: true, stopped: true });
      assert.equal(r.sort.label, 'Oldest');
      assert.equal(r.sort.first, 'money on my mind');
      assert.equal(r.picked, '2 picked');
      assert.equal(r.bulkTagged, 2);
      assert.deepEqual([r.deleted, r.restored], [3, 4]);
      assert.equal(r.forDemo.head, 'For Demo');
      assert.ok(r.forDemo.rows.includes('steady'), r.forDemo.rows.join(','));
      assert.equal(r.drillFor, 'For Demo');
      assert.equal(r.sendTo, 4, 'just the demo’s sections');
      assert.ok(r.sent >= 6, `${r.sent} bars sent`);
      assert.match(r.week || '', /of 48 bars · up \d+ this week/);
    },
  },
  {
    name: 'workshop: today’s three drills, scoring as you write, XP and personal bests, a full session, bank a bar, old shielded days, backups',
    async run() {
      const { sleep } = E2E;
      const out = {};
      syl.online = false; // scored by spelling alone: the same every run
      // today's three are picked by the date and the weakest skills; here, three writing ones (the cadence gym has its own test), and not Steady, run on its own below
      todayDrills(); S.ws.today.ids = ['multi', 'switch', 'daily'];
      out.home = document.querySelector('[data-go="#/w"] .row-s')?.textContent;
      location.hash = '#/w'; await sleep(500);
      out.today = document.querySelectorAll('.ws .list')[0].querySelectorAll('[data-a="wsd"]').length;
      out.go = document.querySelector('[data-a="wsgo"]').textContent.trim();
      const inp = () => document.querySelector('#din');
      const enter = () => inp().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const write = async (lines) => { for (const l of lines) { if (document.querySelector('.drl.done')) break; inp().value = l; enter(); await sleep(80); } await sleep(600); };
      const BARS = ['Late night pen tight city lights glow', 'Every single syllable is counted in the flow', 'Kick on the one and the snare on the two', 'Every word I write is a window into you', 'Say it how I feel it let the rhythm take control', 'Pressure make a diamond every bar a piece of soul', 'Running through the city with the window rolled down low', 'Every little moment that I had I let it go', 'I been in the kitchen with the pressure and the heat', 'Ten toes down and I never miss a beat', 'Brick by brick I build it from the bottom of the street', 'Never take a seat until the story is complete'];

      // Steady, from its skill: each bar checked as it lands; a backspace brings the last one back
      const bars0 = barsToday();
      document.querySelectorAll('[data-a="wsd"][data-id="steady"]')[document.querySelectorAll('[data-a="wsd"][data-id="steady"]').length - 1].click(); await sleep(300);
      const target = +document.querySelector('.drl-seed').textContent.match(/\d+/)[0];
      inp().value = 'zz'; enter(); await sleep(100);
      out.live = document.querySelector('.drl-l').className;
      inp().dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })); await sleep(100);
      out.back = { value: inp().value, lines: document.querySelectorAll('.drl-l').length };
      inp().value = '';
      await write(BARS);
      out.steady = { done: !!document.querySelector('.drl.done'), score: +document.querySelector('.res-ring b').textContent, xp: document.querySelector('.res-xp b').textContent, pb: document.querySelector('.res-pb').textContent, best: S.ws.best.steady, bars: barsToday() - bars0 };
      out.target = target;
      // a bar into the bank, tagged with its skill
      const nb = S.bars.length;
      document.querySelector('[data-bank="0"]').click(); await sleep(300);
      out.bank = { added: S.bars.length - nb, tags: S.bars[S.bars.length - 1].tags, text: S.bars[S.bars.length - 1].text };
      // the same drill again today: less XP
      document.querySelector('#dagain').click(); await sleep(300);
      await write(BARS);
      out.again = document.querySelector('.res-xp span').textContent;
      document.querySelector('#ddone').click(); await sleep(400);

      // the rhyme chain: the clock starts with the first word; rhymes, slants and misses
      const seeds = SEEDS.splice(0, SEEDS.length, 'night'); // one word to rhyme with, this time
      runDrill(drill('chain')); await sleep(300);
      SEEDS.splice(0, 1, ...seeds);
      out.clock0 = document.querySelector('#dclk').textContent;
      inp().value = 'light fight kite dog '; inp().dispatchEvent(new Event('input', { bubbles: true })); await sleep(1300);
      out.chips = [...document.querySelectorAll('.drl-w')].map((c) => c.className.replace('drl-w ', ''));
      out.ticking = document.querySelector('#dclk').textContent !== out.clock0;
      document.querySelector('#dend').click(); await sleep(500);
      out.chainDone = !!document.querySelector('.drl.done') && S.ws.runs.chain === 1;
      drillOpen.close(); await sleep(400);

      // today's session, from the big button: three drills, each leading to the next
      const xp0 = totalXp();
      document.querySelector('[data-a="wsgo"]').click(); await sleep(300);
      for (let i = 0; i < 3; i++) {
        const d = drillOpen && document.querySelector('.drl-tt b').textContent;
        if (document.querySelector('.drl-chips') || DRILLS.find((x) => x.name === d).kind === 'chain') { inp().value = 'zz '; inp().dispatchEvent(new Event('input', { bubbles: true })); await sleep(100); document.querySelector('#dend').click(); await sleep(500); }
        else await write(BARS);
        const next = document.querySelector('#dnext');
        if (next) { next.click(); await sleep(300); }
      }
      out.session = { banner: [...document.querySelectorAll('.res-up b')].map((b) => b.textContent), sessions: S.ws.sessions, bonus: S.ws.bonus, gained: totalXp() - xp0 > 20 };
      drillOpen.close(); await sleep(400);
      out.after = { go: document.querySelector('[data-a="wsgo"]').textContent.trim(), disabled: document.querySelector('[data-a="wsgo"]').disabled, done: document.querySelectorAll('.wsd-done').length };

      // streak shields are retired, but a day one covered still keeps the streak
      const t = repTarget(), d = (n) => addDays(dayKey(), n);
      S.reps.days[d(-3)] = t; S.reps.days[d(-2)] = t; delete S.reps.days[d(-1)];
      out.streak0 = streak();
      S.ws.shielded[d(-1)] = 1;
      out.streak1 = streak();

      // backups: the better of each side
      const m = mergeWs({ ...wsNew(), xp: { rhyme: 10, flow: 90 }, best: { chain: 40 } }, { xp: { rhyme: 70, flow: 5 }, best: { chain: 60, pocket: 30 }, sessions: 3 });
      out.merge = { xp: m.xp, best: m.best, sessions: m.sessions };
      out.inBackup = !!backupData().workshop;
      return out;
    },
    check(r, assert) {
      assert.match(r.home, /0 of 3 drills/);
      assert.equal(r.today, 3);
      assert.equal(r.go, 'Start today’s session');
      assert.match(r.live, /drl-l (no|part)/, 'a 1-syllable bar is marked off target');
      assert.deepEqual(r.back, { value: 'zz', lines: 0 });
      assert.ok(r.steady.done);
      assert.ok(r.steady.score > 0 && r.steady.score <= 100);
      assert.match(r.steady.xp, /^\+\d+ XP$/);
      assert.equal(r.steady.pb, 'Your first score on this one');
      assert.equal(r.steady.best, r.steady.score);
      assert.ok(r.steady.bars >= 8, 'drill bars count toward the rule of 100');
      assert.deepEqual(r.bank, { added: 1, tags: ['Flow'], text: 'Late night pen tight city lights glow' });
      assert.match(r.again, /less for the same drill again today/);
      assert.equal(r.clock0, '1:00');
      assert.ok(r.ticking, 'the clock started with the first word');
      assert.deepEqual(r.chips, ['ok', 'ok', 'ok', 'no']);
      assert.ok(r.chainDone);
      assert.ok(r.session.banner.includes('Session done'), JSON.stringify(r.session.banner));
      assert.equal(r.session.sessions, 1);
      assert.equal(r.session.bonus, 20);
      assert.ok(r.session.gained);
      assert.deepEqual(r.after, { go: 'Today’s session is done', disabled: true, done: 3 });
      assert.equal(r.streak0, 0, 'yesterday missed: no streak');
      assert.equal(r.streak1, 3, 'a day an old shield covered still counts');
      assert.deepEqual(r.merge, { xp: { rhyme: 70, flow: 90, range: 0, cadence: 0 }, best: { chain: 60, pocket: 30 }, sessions: 3 });
      assert.ok(r.inBackup);
    },
  },

  {
    name: 'cadence gym: hear it and place it, spot it, which one, fill and fix a line, switch it, straight or triplet, space, the ladder and the deck',
    async run() {
      const { sleep, until } = E2E;
      const out = {};
      const cell = (row, k) => document.querySelectorAll('#dgym .gg')[row].querySelector(`.gc[data-k="${k}"]`);
      const g = (a) => document.querySelector(`#dgym [data-g="${a}"]`);
      const msg = () => document.querySelector('#gmsg')?.textContent || '';
      location.hash = '#/w'; await sleep(500);
      out.skills = [...document.querySelectorAll('.wsk-h .grow b')].map((b) => b.textContent);
      out.cadenceDrills = [...document.querySelectorAll('.wsk')[3].querySelectorAll('[data-a="wsd"] .row-t')].map((x) => x.textContent);
      out.today = todayDrills().length;

      // hear it, place it: round 1 right, round 2 with one wrong and one missing
      runDrill(drill('hear'), { spec: { rounds: 2, seed: 11, rung: 1 } }); await sleep(300);
      out.round = document.querySelector('#dprog').textContent;
      out.checkOff = g('check').disabled;
      let t = S.gymTask;
      t.cad.bars.forEach((s, b) => s.forEach((k) => cell(b, k).click()));
      g('check').click(); await sleep(150);
      out.right = { ok: document.querySelectorAll('#dgym .gc.ok').length, hits: t.cad.bars.flat().length, msg: msg() };
      g('both').click(); await sleep(150);
      out.both = audio.state().kind;
      g('slow').click();
      out.slow = g('slow').getAttribute('aria-pressed');
      g('next').click(); await sleep(150);
      t = S.gymTask;
      const s0 = t.cad.bars[0], wrong = [...Array(16).keys()].find((k) => !s0.includes(k));
      s0.slice(1).forEach((k) => cell(0, k).click());
      cell(0, wrong).click();
      g('check').click(); await sleep(150);
      out.marks = { bad: document.querySelectorAll('#dgym .gc.bad').length, miss: document.querySelectorAll('#dgym .gc.miss').length, msg: msg() };
      g('next').click(); await sleep(400);
      out.hearRes = { done: !!document.querySelector('.drl.done'), score: +document.querySelector('.res-ring b').textContent, notes: [...document.querySelectorAll('.res-notes li')].map((l) => l.textContent), bars: document.querySelectorAll('.res-bars').length };
      out.deck = Object.keys(S.ws.deck).length;
      out.ladder = S.ws.ladder.hear;
      drillOpen.close(); await sleep(200);

      // three clean rounds move you up a rung
      runDrill(drill('hear'), { spec: { rounds: 3, seed: 5, rung: 0 } }); await sleep(200);
      S.ws.ladder.hear = { rung: 0, clean: 0, low: 0 };
      for (let i = 0; i < 3; i++) { t = S.gymTask; t.cad.bars.forEach((s, b) => s.forEach((k) => cell(b, k).click())); g('check').click(); await sleep(100); g('next').click(); await sleep(150); }
      out.up = { rung: S.ws.ladder.hear.rung, note: [...document.querySelectorAll('.res-notes li')].map((l) => l.textContent).join(' | ') };
      drillOpen.close(); await sleep(200);

      // spot the difference: tap the step that changed
      runDrill(drill('spot'), { spec: { rounds: 2, seed: 3, rung: 1 } }); await sleep(200);
      t = S.gymTask;
      out.spotPlays = (g('play').click(), audio.state().kind);
      cell(0, t.v.at).click(); await sleep(100);
      out.spot = msg();
      g('next').click(); await sleep(150);
      t = S.gymTask;
      cell(0, [...Array(t.cad.n).keys()].find((k) => k !== t.v.at && k !== t.v.from)).click(); await sleep(100);
      out.spotWrong = { msg: msg(), bad: document.querySelectorAll('#dgym .gc.bad').length };
      drillOpen.close(); await sleep(200);

      // which one was it
      runDrill(drill('which'), { spec: { rounds: 1, seed: 9, rung: 2 } }); await sleep(200);
      t = S.gymTask;
      out.opts = document.querySelectorAll('#dgym .gym-opt').length;
      document.querySelector(`#dgym [data-opt="${t.ch.answer}"]`).click(); await sleep(100);
      out.which = { right: !!document.querySelector('#dgym .gym-opt.right'), msg: document.querySelector('#dgym .gym-msg').textContent };
      drillOpen.close(); await sleep(200);

      // fill the line: syllables in order, onto the drums
      runDrill(drill('fill'), { spec: { rounds: 1, seed: 4, pat: 'p-boombap', bpm: 90 } }); await sleep(200);
      t = S.gymTask;
      const fit = FP.cadence.fit(t.stress, t.drums);
      cell(0, fit[1]).click(); await sleep(50); // out of order: the first syllable goes first
      out.fillFirst = (document.querySelectorAll('#dgym .gc.on').length === 1);
      g('undo').click(); await sleep(50);
      fit.forEach((k) => cell(0, k).click());
      g('check').click(); await sleep(100);
      out.fill = { msg: msg(), want: FP.gym.pocketPlaced(fit, t.stress, t.drums), score: +document.querySelector('.res-ring b')?.textContent || null };
      g('next').click(); await sleep(300);
      out.fillScore = +document.querySelector('.res-ring b').textContent;
      drillOpen.close(); await sleep(200);

      // fix the bar: pick a syllable, then its step
      runDrill(drill('fix'), { spec: { rounds: 1, seed: 8, pat: 'p-boombap', bpm: 90, off: 2 } }); await sleep(200);
      t = S.gymTask;
      out.fixMoved = t.moved.length;
      out.fixBefore = FP.gym.pocketPlaced(t.steps, t.stress, t.drums);
      out.fixWant = FP.gym.pocketPlaced(t.good, t.stress, t.drums);
      for (const i of t.moved) { cell(0, S.gymTask.steps[i]).click(); await sleep(30); cell(0, t.good[i]).click(); await sleep(30); }
      g('check').click(); await sleep(100);
      out.fix = msg();
      drillOpen.close(); await sleep(200);

      // make it switch: the same number of hits
      runDrill(drill('switchgrid'), { spec: { rounds: 1, seed: 2, rung: 1 } }); await sleep(200);
      t = S.gymTask;
      const free = [...Array(16).keys()].filter((k) => !t.a.includes(k));
      free.slice(0, t.a.length + 1).forEach((k) => cell(1, k).click());
      out.switchCap = document.querySelectorAll('#dgym .gg')[1].querySelectorAll('.gc.on').length === t.a.length;
      g('check').click(); await sleep(100);
      out.switch = { mode: t.mode, msg: msg() };
      drillOpen.close(); await sleep(200);

      // straight or triplet: the grid first
      runDrill(drill('feel'), { spec: { rounds: 1, seed: 6, rungs: [4] } }); await sleep(200);
      t = S.gymTask;
      out.feel0 = document.querySelectorAll('#dgym .gg').length;
      document.querySelector('#dgym [data-gg="12"]').click(); await sleep(50);
      out.feel = { n: document.querySelector('#dgym .gg').dataset.n };
      t.cad.bars[0].forEach((k) => cell(0, k).click());
      g('check').click(); await sleep(100);
      out.feel.msg = msg();
      drillOpen.close(); await sleep(200);

      // count the space: the pickup cell before the bar
      runDrill(drill('space'), { spec: { rounds: 1, seed: 1 } }); await sleep(200);
      t = S.gymTask;
      out.pk = !!document.querySelector('#dgym .gc.pk');
      if (t.cad.pickup) document.querySelector('#dgym .gc.pk').click();
      t.cad.bars[0].forEach((k) => cell(0, k).click());
      g('check').click(); await sleep(100);
      out.space = msg();
      drillOpen.close(); await sleep(400);

      // the deck on the Workshop page: due ones, practised
      Object.values(S.ws.deck).forEach((e) => { e.due = dayKey(); });
      rerender(); await sleep(300);
      out.deckLine = document.querySelector('.gym-deck span')?.textContent;
      document.querySelector('[data-a="gymdue"]').click(); await sleep(300);
      out.due = { name: document.querySelector('.drl-tt b').textContent, rounds: document.querySelector('#dprog').textContent };
      drillOpen.close(); await sleep(200);

      // backups: the higher rung, the further box
      const m = mergeWs({ ...wsNew(), ladder: { hear: { rung: 2 } }, deck: { a: { box: 1 } } }, { ladder: { hear: { rung: 4 }, read: { rung: 1 } }, deck: { a: { box: 3 }, b: { box: 0 } } });
      out.merge = { ladder: m.ladder, deck: m.deck };
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.skills, ['Rhyme', 'Flow', 'Range', 'Cadence']);
      assert.deepEqual(r.cadenceDrills, ['Hear it, place it', 'Read it, tap it', 'Spot the difference', 'Which one was it?', 'Fill the line', 'Fix the bar', 'Make it switch', 'Straight or triplet?', 'Count the space']);
      assert.equal(r.today, 3);
      assert.equal(r.round, 'Round 1 of 2');
      assert.ok(r.checkOff, 'nothing to check before a step is placed');
      assert.equal(r.right.ok, r.right.hits);
      assert.equal(r.right.msg, 'Exactly it');
      assert.equal(r.both, 'gym');
      assert.equal(r.slow, 'true');
      assert.deepEqual([r.marks.bad, r.marks.miss], [1, 1]);
      assert.match(r.marks.msg, /right · 1 missed · 1 extra/);
      assert.ok(r.hearRes.done);
      assert.ok(r.hearRes.score > 50 && r.hearRes.score < 100, String(r.hearRes.score));
      assert.match(r.hearRes.notes.join(' | '), /1 of 2 rounds clean/);
      assert.match(r.hearRes.notes.join(' | '), /Slower was on/);
      assert.equal(r.hearRes.bars, 0, 'no bar list for a grid drill');
      assert.ok(r.deck >= 2, 'placed cadences join the deck');
      assert.ok(r.ladder && r.ladder.rung >= 0);
      assert.equal(r.up.rung, 1);
      assert.match(r.up.note, /Up to 8ths/);
      assert.equal(r.spotPlays, 'gym');
      assert.match(r.spot, /^Yes — /);
      assert.match(r.spotWrong.msg, /^No — /);
      assert.equal(r.spotWrong.bad, 1);
      assert.equal(r.opts, 3);
      assert.ok(r.which.right);
      assert.equal(r.which.msg, 'That’s the one');
      assert.ok(r.fillFirst);
      assert.equal(r.fill.msg, `${r.fill.want.on} of ${r.fill.want.of} stresses on the drums`);
      assert.ok(r.fillScore >= 50);
      assert.ok(r.fixMoved >= 1);
      assert.ok(r.fixBefore.on < r.fixBefore.of);
      assert.equal(r.fix, `${r.fixWant.on} of ${r.fixWant.of} stresses on the drums`);
      assert.ok(r.fixWant.on > r.fixBefore.on);
      assert.ok(r.switchCap, 'no more hits than bar 1');
      assert.match(r.switch.msg, /% switched/);
      assert.equal(r.feel0, 0, 'no grid until one is picked');
      assert.equal(r.feel.n, '12');
      assert.equal(r.feel.msg, 'Exactly it');
      assert.ok(r.pk);
      assert.equal(r.space, 'Exactly it');
      assert.match(r.deckLine, /learned · \d+ due today · \d+ in your deck/);
      assert.equal(r.due.name, 'Hear it, place it');
      assert.match(r.due.rounds, /^Round 1 of \d$/);
      assert.deepEqual(r.merge, { ladder: { hear: { rung: 4 }, read: { rung: 1 } }, deck: { a: { box: 3 }, b: { box: 0 } } });
    },
  },
  {
    name: 'cadence gym: read it and tap it in time, and learn a bar’s cadence from a song',
    async run() {
      const { sleep, until, songWith, barRow, menu } = E2E;
      const out = {};
      audio.setLatency(0);
      runDrill(drill('read'), { spec: { rounds: 1, seed: 12, rung: 1, pat: 'p-boombap', bpm: 80 } }); await sleep(200);
      const t = S.gymTask, c = t.cad;
      out.padOff = document.querySelector('#gpad').disabled;
      document.querySelector('#dgym [data-g="tstart"]').click();
      await until(() => audio.timeline().log.some((e) => e.bar === 0 && e.step === 0), 4000);
      const bar0 = audio.timeline().log.find((e) => e.bar === 0 && e.step === 0).t, barDur = 240 / 80;
      await until(() => !document.querySelector('#gpad').disabled, 4000);
      out.live = true;
      // on time, give or take the timers: each hit a little after its step
      for (const k of c.bars[0]) {
        const at = bar0 + (k / c.n) * barDur + 0.012;
        await sleep(Math.max(0, (at - audio.now()) * 1000));
        document.querySelector('#gpad').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      }
      await until(() => document.querySelector('#dgym [data-g="next"]'), 6000);
      out.msg = document.querySelector('#gmsg').textContent;
      out.marks = document.querySelectorAll('#dgym .gc.ok, #dgym .gc.near, #dgym .gc.bad').length;
      out.hits = c.bars[0].length;
      document.querySelector('#dgym [data-g="next"]').click(); await sleep(300);
      out.score = +document.querySelector('.res-ring b').textContent;
      out.notes = [...document.querySelectorAll('.res-notes li')].map((l) => l.textContent).join(' | ');
      drillOpen.close(); await sleep(200);
      audio.setLatency(null);

      // a bar of a song: its own cadence, as a drill
      const f = await songWith('Gym song', [barRow('Late night pen tight'), barRow('')], 92);
      E2E.bars()[0].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      menu(/^Learn this bar’s cadence/).click(); await sleep(300);
      const steps = f.sheet[0].cells.map((x, k) => (x.trim() ? k : -1)).filter((k) => k >= 0);
      out.learn = { name: document.querySelector('.drl-tt b').textContent, steps: S.gymTask.cad.bars[0], want: steps, type: S.gymTask.type, prompt: document.querySelector('.drl-prompt').textContent };
      drillOpen.close(); await sleep(200);
      E2E.bars()[1].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      out.emptyMenu = [...document.querySelectorAll('.sheet .menu-i')].some((x) => /Learn this bar/.test(x.textContent));
      closeAllSheets(); await sleep(200);
      return out;
    },
    check(r, assert) {
      assert.ok(r.padOff, 'the pad waits for Start');
      assert.ok(r.live);
      assert.equal(r.marks, r.hits, 'every hit was heard');
      assert.match(r.msg, /tight|close/);
      assert.ok(r.score >= 60, `${r.score} — ${r.msg}`);
      assert.match(r.notes, /tap|time/);
      assert.equal(r.learn.name, 'Learn this cadence');
      assert.deepEqual(r.learn.steps, r.learn.want);
      assert.equal(r.learn.type, 'place');
      assert.match(r.learn.prompt, /Gym song · bar 1/);
      assert.ok(!r.emptyMenu, 'not on an empty bar');
    },
  },

  {
    name: 'beat library: add a batch, read (tempo, key, feel, cuts), filter, check the tempo by ear, write on one — cuts, template, a drum fixed — the report, delete',
    async run() {
      const { sleep, until, menu } = E2E;
      const out = {};
      // two beats: a 90 BPM loop that starts with 4 bars of pad, and a 140 BPM half-time one named like a store beat
      const render = async (bpm, bars, padBars, half) => {
        const rate = 22050, bar = 240 / bpm, step = bar / 16;
        const off = new OfflineAudioContext(1, Math.ceil((bars + 1) * bar * rate), rate);
        const note = (type, freq, t, len, gain, f2) => {
          const o = off.createOscillator(), g = off.createGain();
          o.type = type; o.frequency.setValueAtTime(freq, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + 0.15);
          g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + len);
          o.connect(g).connect(off.destination); o.start(t); o.stop(t + len + 0.02);
        };
        for (let b = 0; b < bars; b++) {
          const t = b * bar;
          for (const fq of [220, 261.6, 329.6]) note('sine', fq, t, bar * 0.95, 0.07);
          if (b < padBars) continue;
          for (const s of half ? [0, 3, 10] : [0, 7, 10]) note('sine', 110, t + s * step, 0.3, 0.8, 45);
          for (const s of half ? [8] : [4, 12]) note('triangle', 200, t + s * step, 0.15, 0.4);
          for (let e = 0; e < 8; e++) note('square', 6000, t + e * 2 * step, 0.04, 0.05);
        }
        return E2E.wav((await off.startRendering()).getChannelData(0), rate);
      };
      const a = new File([await render(90, 16, 4, false)], 'Late Loop.wav', { type: 'audio/wav' });
      const b = new File([await render(140, 8, 0, true)], 'Dark Trap 140bpm Cmin (prod. Tester).wav', { type: 'audio/wav' });
      out.homeRow = [...document.querySelectorAll('.row')].find((r) => /^Beats/.test(r.querySelector('.row-t')?.textContent || ''))?.querySelector('.row-s').textContent;
      location.hash = '#/beats'; await sleep(500);
      out.empty = document.querySelector('#btl .empty h3')?.textContent;
      // both at once, as from a folder
      const dt = new DataTransfer(); dt.items.add(a); dt.items.add(b);
      const inp = document.querySelector('#btfile'); inp.files = dt.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
      await until(() => !document.querySelector('#btq').hidden, 5000);
      out.progress = document.querySelector('#btqt').textContent;
      await until(() => document.querySelectorAll('#btl .bt').length === 2 && document.querySelector('#btq').hidden, 30000);
      const row = (re) => [...document.querySelectorAll('#btl .bt')].find((r) => re.test(r.querySelector('.bt-t').textContent));
      out.subs = [...document.querySelectorAll('#btl .bt')].map((r) => `${r.querySelector('.bt-t').textContent} — ${r.querySelector('.bt-s').textContent}`).sort();
      out.unusedTag = !!row(/Late Loop/).querySelector('.tg:not(.on)');
      // the same file again: not added twice
      const dt2 = new DataTransfer(); dt2.items.add(a); inp.files = dt2.files; inp.dispatchEvent(new Event('change', { bubbles: true }));
      await sleep(400); await until(() => document.querySelector('#btq').hidden, 15000);
      out.noDupe = document.querySelectorAll('#btl .bt').length;
      // filters: tempo range, search
      document.querySelector('[data-bb="fast"]').click(); await sleep(100);
      out.fast = [...document.querySelectorAll('#btl .bt-t')].map((x) => x.textContent);
      document.querySelector('[data-bb="fast"]').click(); await sleep(100);
      const q = document.querySelector('#btsq'); q.value = 'tester'; q.dispatchEvent(new Event('input', { bubbles: true })); await sleep(100);
      out.search = [...document.querySelectorAll('#btl .bt-t')].map((x) => x.textContent);
      q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); await sleep(100);
      // a listen: the loudest 8 bars, no click
      row(/Late Loop/).querySelector('[data-a="btplay"]').click(); await sleep(400);
      out.playing = row(/Late Loop/).classList.contains('playing');
      row(/Late Loop/).querySelector('[data-a="btplay"]').click(); await sleep(200);
      out.stopped = !row(/Late Loop/).classList.contains('playing');
      // check the tempo by ear: Locked in
      row(/Late Loop/).querySelector('.bt-main').click(); await sleep(300);
      menu(/^Check the tempo/).click(); await until(() => document.querySelector('.beatform'));
      out.verifyBtn = document.querySelector('.beatform .btn.primary').textContent.trim();
      document.querySelector('.beatform').requestSubmit(); await sleep(600);
      out.checked = row(/Late Loop/).querySelector('.bt-s').textContent;
      // its feel, set by hand
      row(/Dark Trap/).querySelector('.bt-main').click(); await sleep(300);
      menu(/^Feel/).click(); await sleep(300);
      menu(/^Drill$/).click(); await sleep(300);
      out.feelSet = row(/Dark Trap/).querySelector('.bt-s').textContent;
      // write on the 90 BPM one: a song with it as its beat
      row(/Late Loop/).querySelector('.bt-main').click(); await sleep(300);
      menu(/^New song on this beat/).click(); await until(() => document.body.classList.contains('ed') && document.querySelector('.blk'));
      out.song = { bpm: S.cur.bpm, track: !!S.cur.track };
      E2E.dock(/Beat/).click(); await until(() => document.querySelector('#tlw i'), 15000);
      out.cuts = [...document.querySelectorAll('.tl-cut')].map((c) => +c.dataset.b);
      document.querySelector('.tl-cut[data-b="4"]')?.click(); await sleep(300);
      out.afterCut = [...document.querySelectorAll('#struct .sseg span')].map((x) => x.textContent);
      document.querySelector('[data-a="tltpl"]').click(); await sleep(300);
      out.templates = document.querySelectorAll('.sheet .menu-i').length;
      menu(/^Intro · Verse · Hook · Bridge · Hook/).click(); await sleep(400);
      out.template = [...document.querySelectorAll('#struct .sseg b')].map((x) => x.textContent);
      // a drum fixed: tap a step of the beat's usual pattern
      const kick = () => [...document.querySelectorAll('.xd-row')][0].querySelectorAll('.xd-s');
      out.kickBefore = [...kick()].map((x) => (x.classList.contains('on') ? 1 : 0)).join('');
      kick()[2].click(); await sleep(300);
      out.kickAfter = [...kick()].map((x) => (x.classList.contains('on') ? 1 : 0)).join('');
      out.reset = !!document.querySelector('[data-a="xdreset"]');
      // the report
      location.hash = '#/'; await sleep(500);
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      document.querySelector('#bana').click(); await until(() => document.querySelector('.sheet .tiles'));
      out.report = [...document.querySelectorAll('.sheet .tiles b')].map((x) => x.textContent);
      closeAllSheets(); await sleep(300);
      out.homeRow2 = [...document.querySelectorAll('.row')].find((r) => /^Beats/.test(r.querySelector('.row-t')?.textContent || ''))?.querySelector('.row-s').textContent;
      // delete the beat: its song goes back to the drum patterns
      const song = S.files.find((f) => f.track);
      location.hash = '#/beats'; await until(() => document.querySelectorAll('#btl .bt').length === 2);
      out.used = row(/Late Loop/).querySelector('.tg.on')?.textContent;
      row(/Late Loop/).querySelector('.bt-main').click(); await sleep(300);
      menu(/^Delete beat/).click(); await sleep(300);
      document.querySelector('.sheet [data-a="yes"]').click(); await sleep(600);
      out.after = { rows: document.querySelectorAll('#btl .bt').length, track: !!song.track, inDb: !!(await FP.db.get('beats', song.track?.id || 'x')) };
      return out;
    },
    check(r, assert) {
      assert.match(r.homeRow, /Your beat library/);
      assert.equal(r.empty, 'No beats yet');
      assert.match(r.progress, /^Reading 1 of 2 · /);
      assert.equal(r.subs.length, 2);
      assert.match(r.subs[0], /^Dark Trap — 140 BPM · C minor · (Trap · )?8 bars · prod\. Tester$/, r.subs[0]);
      assert.match(r.subs[1], /^Late Loop — 90 BPM · .*16 bars$/, r.subs[1]);
      assert.ok(r.unusedTag);
      assert.equal(r.noDupe, 2, 'the same file isn’t added twice');
      assert.deepEqual(r.fast, ['Dark Trap']);
      assert.deepEqual(r.search, ['Dark Trap']);
      assert.ok(r.playing && r.stopped);
      assert.equal(r.verifyBtn, 'Locked in');
      assert.match(r.checked, /^90 BPM ✓/);
      assert.match(r.feelSet, /· Drill ·/);
      assert.deepEqual(r.song, { bpm: 90, track: true });
      assert.ok(r.cuts.includes(4), `the drums come in at bar 5: cuts ${r.cuts}`);
      assert.deepEqual(r.afterCut, ['4', '12']);
      assert.equal(r.templates, 5);
      assert.deepEqual(r.template, ['Intro', 'Verse'], 'a 16-bar beat fits the intro (snapped to the cut at bar 5) and one verse');
      assert.notEqual(r.kickBefore, r.kickAfter);
      assert.ok(r.reset);
      assert.equal(r.report[0], '100%', 'one tempo checked, spot on');
      assert.ok(r.report[3] !== '—', 'a drum fix scored');
      assert.match(r.homeRow2, /^2 beats · /);
      assert.equal(r.used, '1 song');
      assert.deepEqual(r.after, { rows: 1, track: false, inDb: false });
    },
  },

  {
    name: 'beats everywhere: a demo on a beat from the library, a random beat to freewrite on, the Pocket drill on your own beat',
    async run() {
      const { sleep, until } = E2E;
      const out = {};
      const hits = Array.from({ length: 8 }, () => ({ kick: '1000000100100000', snare: '0000100000001000', hat: '1010101010101010' }));
      const mk = (id, name, bpm) => ({ id, name, bpm, offset: 0, bars: 8, duration: 8 * (240 / bpm), created: Date.now(), blob: new Blob([new Uint8Array(64)], { type: 'audio/wav' }), hits, wave: new Array(32).fill(0.5), av: ANALYSIS_V, guess: { bpm, offset: 0, conf: 0.5, alts: [] }, tags: [] });
      for (const b of [mk('bx1', 'Slow One', 78), mk('bx2', 'Mid One', 92)]) { await FP.db.put('beats', b); beatLite(b); }
      beatsCache = null;
      // a demo straight from a beat: it's picked
      await demoSetup({ track: 'bx2' }); await sleep(400);
      out.demoPick = document.querySelector('#dmb .chip.on')?.textContent;
      out.demoBpm = document.querySelector('#dmbpm').textContent;
      closeAllSheets(); await sleep(300);
      // freewrite: a random beat
      await freewriteSetup(); await sleep(400);
      document.querySelector('[data-a="fwrand"]').click(); await sleep(200);
      out.random = document.querySelector('#fwb .chip.on[data-track]')?.dataset.track;
      closeAllSheets(); await sleep(300);
      // the Pocket drill on one of your beats: its kicks and snares to land on
      const r0 = Math.random; Math.random = () => 0.1;
      const spec = drill('pocket').setup(3);
      Math.random = r0;
      out.pocket = { beat: spec.beat, name: spec.name, kick: spec.steps.kick.join(''), prompt: /Slow One|Mid One/.test(drill('pocket').prompt(spec)) };
      for (const id of ['bx1', 'bx2']) await FP.db.del('beats', id);
      S.beatsLite = [];
      return out;
    },
    check(r, assert) {
      assert.match(r.demoPick, /^Mid One/);
      assert.equal(r.demoBpm, '92');
      assert.ok(['bx1', 'bx2'].includes(r.random));
      assert.ok(['bx1', 'bx2'].includes(r.pocket.beat));
      assert.equal(r.pocket.kick, '1000000100100000');
      assert.ok(r.pocket.prompt);
    },
  },

  {
    name: 'song brief: the invite on a new song, the sheet, its rhymes first in the strip and panel, its words in the Words panel, a prompt when Flow stalls',
    async run() {
      const { sleep, menu, dock, type } = E2E;
      syl.online = false;
      const out = {};
      const f = await E2E.songWith('Brief test', [{ type: 'label', text: 'Verse' }, E2E.barRow('')]);
      out.invite = { shown: !document.querySelector('#briefl').hidden, text: document.querySelector('#briefl').textContent };
      // a word that rhymes with "head", in the brief: offline, the brief's words are among the rhymes too
      const pick = 'bread';
      document.querySelector('#briefl').click(); await sleep(300);
      out.sheet = document.querySelector('.sheet h2').textContent;
      document.querySelector('#brt').value = 'money';
      document.querySelector('#brm [data-m="Hungry"]').click();
      document.querySelector('#brh').value = 'paper on my mind';
      document.querySelector('#brw').value = `${pick}, hustle`;
      document.querySelector('.sheet [data-a="brsave"]').click(); await sleep(500);
      out.brief = { ...f.brief, rel: undefined };
      out.line = document.querySelector('#briefl').textContent;
      // the strip after "…head": the brief's rhyme first, marked
      document.querySelector('.blk.bar [data-a="bar-go"]')?.click(); await sleep(200);
      await type('I keep it in my head ');
      document.querySelector('#cin').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
      await E2E.until(() => document.querySelector('#strip .chip[data-a="ins"]'), 5000); await sleep(200);
      const chips = [...document.querySelectorAll('#strip .chip[data-a="ins"]')];
      out.strip = { first: chips[0]?.textContent.replace(/\d+$/, ''), br: chips[0]?.classList.contains('br'), pick };
      // the Rhymes panel: "On your brief" first
      dock(/Rhymes/).click(); await sleep(800);
      out.panel = { head: document.querySelector('#rres .grp-h')?.textContent, words: [...document.querySelectorAll('#rres .grp:first-child .chip')].map((c) => c.textContent) };
      // the Words panel: the brief's words
      dock(/Words/).click(); await sleep(500);
      out.words = [...document.querySelectorAll('#brw .chip')].map((c) => c.textContent);
      dock(/Words/).click(); await sleep(300);
      // the song menu shows it
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      out.menu = menu(/Song brief/)?.textContent;
      closeAllSheets(); await sleep(200);
      // Flow mode: the brief under the intro, and a prompt once you stop typing
      VA.flow(); await sleep(500);
      out.about = document.querySelector('.fm-about')?.textContent;
      out.before = document.querySelector('#fmprompt').classList.contains('show');
      await E2E.until(() => document.querySelector('#fmprompt.show'), 12000);
      out.prompt = document.querySelector('#fmprompt').textContent;
      const fin = document.querySelector('#fmin');
      fin.value = 'a'; fin.dispatchEvent(new Event('input', { bubbles: true })); await sleep(100);
      out.hidden = !document.querySelector('#fmprompt').classList.contains('show');
      fin.value = ''; fin.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#fmdone').click(); await sleep(500);
      closeAllSheets();
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.invite, { shown: true, text: 'What’s this song about? Add a brief' });
      assert.equal(r.sheet, 'Song brief');
      assert.deepEqual(r.brief, { topic: 'money', mood: 'Hungry', hook: 'paper on my mind', words: [r.strip.pick, 'hustle'] });
      assert.equal(r.line, 'money · Hungry · “paper on my mind”');
      assert.deepEqual(r.strip, { first: r.strip.pick, br: true, pick: r.strip.pick });
      assert.equal(r.panel.head, 'On your brief');
      assert.ok(r.panel.words.includes(r.strip.pick), JSON.stringify(r.panel));
      assert.ok(r.words.includes(r.strip.pick) && r.words.includes('hustle'), JSON.stringify(r.words));
      assert.match(r.menu, /Song brief.*money · Hungry/);
      assert.equal(r.about, 'money · Hungry · “paper on my mind”');
      assert.equal(r.before, false);
      assert.equal(r.prompt, 'About: money');
      assert.ok(r.hidden, 'typing hides the prompt');
    },
  },

  {
    name: 'linked sections: a second Hook copies the first and stays linked, Repeat it linked, link the others, unlink',
    async run() {
      const { sleep, menu } = E2E;
      const out = {};
      const f = await E2E.songWith('Linked test', [
        { type: 'label', text: 'Verse' }, E2E.barRow('walking down the avenue'), E2E.barRow('nothing that I wouldn’t do'),
        { type: 'blank' }, { type: 'label', text: 'Hook' }, E2E.barRow('we gon ride till the light'), E2E.barRow('all night we gon fight'),
      ]);
      const text = (r) => barView(r.cells).text.toLowerCase();
      const secs = () => { const o = []; f.sheet.forEach((r) => { if (r.type === 'label') o.push({ name: r.text, link: !!r.link, bars: [] }); else if (r.type === 'bar' && o.length) o[o.length - 1].bars.push(text(r)); }); return o; };
      const addSec = async (name) => { document.querySelector('[data-a="add-sec"]').click(); await sleep(300); const i = document.querySelector('.sheet input'); i.value = name; i.form.requestSubmit(); await sleep(400); };
      // "hook" again: offered as a linked copy
      await addSec('hook');
      out.offer = { title: document.querySelector('.sheet h2')?.textContent, ok: document.querySelector('.sheet [data-a="yes"]')?.textContent, cancel: document.querySelector('.sheet [data-close].btn')?.textContent };
      document.querySelector('.sheet [data-a="yes"]').click(); await sleep(500);
      out.copied = secs();
      out.badges = document.querySelectorAll('.blk.label .lnk').length;
      // change the copy's first bar: the first hook follows
      const lab = () => f.sheet.map((r, i) => (r.type === 'label' && r.text === 'Hook' ? i : -1)).filter((i) => i >= 0);
      document.querySelector(`.blk[data-r="${lab()[1] + 1}"] [data-a="bar-menu"]`).click(); await sleep(300);
      menu(/^Clear bar/).click(); await sleep(400);
      out.follow = secs().filter((s) => s.name === 'Hook').map((s) => s.bars[0]);
      E2E.toastAct()?.click(); await sleep(400); // undo
      out.undone = secs().filter((s) => s.name === 'Hook').map((s) => s.bars[0]);
      // the verse, repeated linked at the end
      [...document.querySelectorAll('.blk.label')][0].click(); await sleep(300);
      menu(/^Repeat it, linked/).click(); await sleep(400);
      out.repeat = secs().map((s) => `${s.name}${s.link ? '*' : ''}`);
      // a third Hook, started empty — then linked to the others from the first hook's menu
      await addSec('Hook');
      document.querySelector('.sheet [data-close].btn').click(); await sleep(400);
      out.empty = secs()[secs().length - 1];
      document.querySelector(`.blk[data-r="${lab()[0]}"]`).click(); await sleep(300);
      menu(/^Link the other Hooks/).click(); await sleep(400);
      out.linkAll = { toast: document.querySelector('#toast').textContent, last: secs()[secs().length - 1] };
      // unlink one
      document.querySelector(`.blk[data-r="${lab()[2]}"]`).click(); await sleep(300);
      menu(/^Unlink/).click(); await sleep(400);
      out.unlinked = secs().filter((s) => s.name === 'Hook').map((s) => s.link);
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.offer, { title: 'Another Hook?', ok: 'Copy and link', cancel: 'Start empty' });
      assert.deepEqual(r.copied.map((s) => [s.name, s.link, s.bars.join(' / ')]), [
        ['Verse', false, 'walking down the avenue / nothing that i wouldn’t do'],
        ['Hook', true, 'we gon ride till the light / all night we gon fight'],
        ['Hook', true, 'we gon ride till the light / all night we gon fight'],
      ]);
      assert.equal(r.badges, 2);
      assert.deepEqual(r.follow, ['', '']);
      assert.deepEqual(r.undone, ['we gon ride till the light', 'we gon ride till the light']);
      assert.deepEqual(r.repeat, ['Verse*', 'Hook*', 'Hook*', 'Verse*']);
      assert.deepEqual(r.empty, { name: 'Hook', link: false, bars: [''] });
      assert.match(r.linkAll.toast, /^3 sections linked/);
      assert.deepEqual(r.linkAll.last, { name: 'Hook', link: true, bars: ['we gon ride till the light', 'all night we gon fight'] });
      assert.deepEqual(r.unlinked, [true, true, false]);
    },
  },

  {
    name: 'fill this bar: banked bars ranked for an empty bar — the rhyme, the brief — with why; the strip offers the rhyming ones; one tap puts it in',
    async run() {
      const { sleep, menu } = E2E;
      syl.online = false;
      const out = {};
      S.settings.bankFit = false;
      const f = await E2E.songWith('Fill test', [{ type: 'label', text: 'Verse' }, E2E.barRow('I keep the money in my head'), E2E.barRow('')], 90, { brief: { topic: '', words: ['bread'] } });
      const add = (t) => bankAdd(SH.spreadCells(t, 'even'), null);
      await add('counting all the cash instead');
      await add('stacking up the bread');
      await add('running through the city lights');
      await add('nothing in my pocket but some lint');
      const empty = () => [...document.querySelectorAll('.blk.bar')][1];
      empty().querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      out.item = !!menu(/^Fill this bar/);
      menu(/^Fill this bar/).click(); await sleep(400);
      out.list = [...document.querySelectorAll('.sheet [data-fill] .row-t')].map((x) => x.textContent);
      out.why = [...document.querySelectorAll('.sheet [data-fill]')][0].querySelectorAll('.tag.fit').length
        ? [...[...document.querySelectorAll('.sheet [data-fill]')][0].querySelectorAll('.tag.fit')].map((x) => x.textContent) : [];
      closeAllSheets(); await sleep(200);
      // the strip on that bar: the rhyming banked bars, best first
      empty().querySelector('[data-a="bar-go"]').click(); await sleep(900);
      out.strip = [...document.querySelectorAll('#strip .bkc')].map((x) => x.textContent);
      // a written bar's menu has no Fill this bar
      [...document.querySelectorAll('.blk.bar')][0].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      out.writtenItem = !!menu(/^Fill this bar/);
      closeAllSheets(); await sleep(200);
      empty().querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      menu(/^Fill this bar/).click(); await sleep(400);
      document.querySelector('.sheet [data-fill="0"]').click(); await sleep(400);
      out.after = f.sheet.filter((r) => r.type === 'bar').map((r) => barView(r.cells).text);
      return out;
    },
    check(r, assert) {
      assert.ok(r.item && !r.writtenItem);
      assert.deepEqual(r.list.slice(0, 2), ['stacking up the bread', 'counting all the cash instead']);
      assert.deepEqual(r.why.slice(0, 1), ['rhymes with “head”']);
      assert.ok(r.why.includes('on your brief: bread'), JSON.stringify(r.why));
      assert.deepEqual(r.strip, ['stacking up the bread', 'counting all the cash instead']);
      assert.deepEqual(r.after, ['I keep the money in my head', 'stacking up the bread']);
    },
  },

  {
    name: 'mumble a cadence: hum a flow over two bars of the beat — each bar gets the rhythm it heard, as guides to write into',
    audio: true,
    async run() {
      const { sleep, menu } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      const out = {};
      S.settings.recWords = false;
      const A = [0, 3, 6, 8, 11, 14], B = [0, 4, 8, 12];
      E2E.fakeMic((bar, step) => (bar === 0 && A.includes(step)) || (bar === 1 && B.includes(step)));
      const f = await E2E.songWith('Mumble test', [{ type: 'label', text: 'Verse' }, E2E.barRow('late night'), E2E.barRow('city lights'), E2E.barRow('glow')], 120);
      document.querySelector('.blk.bar [data-a="bar-menu"]').click(); await sleep(300);
      menu(/^Rhythm/).click(); await sleep(300);
      out.buttons = [...document.querySelectorAll('.sheet .ftap')].map((b) => b.textContent);
      document.querySelector('.sheet [data-a="fmum"]').click(); await sleep(300);
      out.mode = document.querySelector('#tmode .on')?.textContent;
      document.querySelector('#tlen [data-n="2"]').click();
      document.querySelector('#tgo').click();
      await E2E.until(() => !document.querySelector('#tuse').hidden || /Nothing heard/.test(document.querySelector('#tres').textContent), 20000);
      out.res = document.querySelector('#tres').textContent;
      out.dots = [...document.querySelectorAll('#tdots .tdrow')].map((row) => [...row.querySelectorAll('.fdots i')].map((x, k) => (x.classList.contains('on') ? k : -1)).filter((k) => k >= 0));
      out.save = !document.querySelector('#tsaveb').hidden;
      document.querySelector('.sheet [data-a="tguide"]').click(); await sleep(400);
      out.guides = f.sheet.filter((r) => r.type === 'bar').map((r) => r.guide || null);
      out.bars = S.settings.mumbleBars;
      return out;
    },
    check(r, assert) {
      if (r.skipped) return;
      assert.deepEqual(r.buttons, ['Tap one in', 'Mumble one']);
      assert.equal(r.mode, 'Mumble it');
      assert.equal(r.res, '10 hits over 2 bars');
      assert.deepEqual(r.dots, [[0, 3, 6, 8, 11, 14], [0, 4, 8, 12]]);
      assert.equal(r.save, false, 'two bars: not one cadence to save');
      assert.deepEqual(r.guides, [[0, 3, 6, 8, 11, 14], [0, 4, 8, 12], null]);
      assert.equal(r.bars, 2);
    },
  },

  {
    name: 'whole song: a take, a punch-in over one bar, the song put together (a linked hook borrows), mixed as one file, a lyric video',
    audio: true,
    async run() {
      const { sleep, menu, dock } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      const out = {};
      Object.assign(S.settings, { recWords: false, recBeat: true, countIn: true });
      E2E.fakeMic((bar, step) => bar >= 0 && step % 4 === 0);
      const f = await E2E.songWith('Song test', [
        { type: 'label', text: 'Verse' }, E2E.barRow('late night pen tight'), E2E.barRow('city lights glow'),
        { type: 'blank' }, { type: 'label', text: 'Hook', link: 'h' }, E2E.barRow('we ride all night'),
        { type: 'blank' }, { type: 'label', text: 'Hook', link: 'h' }, E2E.barRow('we ride all night'),
        { type: 'blank' }, { type: 'label', text: 'Outro' }, E2E.barRow(''),
      ], 160);
      const bar = 1.5;
      // a take: the count-in, then bars 1–3 (stopped before the second hook ends)
      document.querySelector('#drec').click();
      await sleep((1 + 3) * bar * 1000 + 300);
      document.querySelector('#drec').click();
      await E2E.until(() => /Take saved/.test(document.querySelector('#toast').textContent)); await sleep(300);
      // punch in bar 2: a bar of lead-in, then just that bar
      [...document.querySelectorAll('.blk.bar')][1].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      menu(/^Punch in from here/).click(); await sleep(300);
      out.punchOpts = [...document.querySelectorAll('.sheet .menu-i span')].map((x) => x.textContent);
      out.punchTitle = document.querySelector('.sheet h2').textContent;
      menu(/^This bar\d/).click(); await sleep(200);
      out.punchToast = document.querySelector('#toast').textContent;
      await E2E.until(() => /Take saved/.test(document.querySelector('#toast').textContent) && !FP.audio.state().playing, 15000); await sleep(300);
      dock(/Takes/).click(); await sleep(500);
      out.takes = [...document.querySelectorAll('#takes .row-t')].map((x) => x.textContent);
      // the whole song
      document.querySelector('#takes [data-a="songcomp"]').click();
      await E2E.until(() => document.querySelector('.cp'), 15000);
      out.comp = [...document.querySelectorAll('.cp-s')].map((s) => [s.querySelector('.cp-h span').textContent, ...[...s.querySelectorAll('li')].map((li) => li.textContent.trim())]);
      out.msg = document.querySelector('.sheet .msg').textContent;
      let saved = null;
      window.download = (name, blob) => { saved = { name, blob }; };
      document.querySelector('.sheet [data-a="cpmix"]').click(); await sleep(300);
      out.mixMsg = document.querySelector('.sheet .msg').textContent;
      document.querySelector('.sheet [data-a="mgo"]').click();
      await E2E.until(() => document.querySelector('.sheet [data-a="msave"]'), 30000);
      out.video = !!document.querySelector('.sheet [data-a="mvid"]');
      document.querySelector('.sheet [data-a="msave"]').click(); await sleep(200);
      out.mixName = saved && saved.name;
      const at44 = new OfflineAudioContext(2, 1, 44100);
      const mix = await new Promise((res, rej) => saved.blob.arrayBuffer().then((d) => at44.decodeAudioData(d, res, rej)));
      // the voice (a 180 Hz sawtooth on the beats) is in every sung bar, the borrowed hook too — not in the empty outro
      const tone = (a, b) => { const x = mix.getChannelData(0), r = mix.sampleRate; let p = 0; for (const hz of [540, 720, 900]) { let s1 = 0, s2 = 0; const w = (2 * Math.PI * hz) / r, c = 2 * Math.cos(w); for (let i = Math.floor(a * r); i < Math.floor(b * r); i++) { const s0 = x[i] + c * s1 - s2; s2 = s1; s1 = s0; } p += s1 * s1 + s2 * s2 - c * s1 * s2; } return p; };
      const at = (j) => [0, 1, 2, 3].reduce((a, k) => a + tone(j * bar + k * bar / 4 + 0.04, j * bar + k * bar / 4 + 0.12), 0);
      const quiet = at(4);
      out.mix = { seconds: +mix.duration.toFixed(1), bars: [0, 1, 2, 3].map((j) => +(at(j) / Math.max(1e-9, quiet)).toFixed(1)) };
      // the lyric video, from the mix
      document.querySelector('#takes [data-a="songcomp"]').click();
      await E2E.until(() => document.querySelector('.cp'), 15000);
      document.querySelector('.sheet [data-a="cpmix"]').click(); await sleep(300);
      document.querySelector('.sheet [data-a="mgo"]').click();
      await E2E.until(() => document.querySelector('.sheet [data-a="mvid"]'), 30000);
      S.lastVideo = null;
      document.querySelector('.sheet [data-a="mvid"]').click(); await sleep(400);
      out.recording = { title: document.querySelector('.sheet h2')?.textContent, canvas: !!document.querySelector('#lvc') };
      await E2E.until(() => S.lastVideo, 30000);
      out.made = S.lastVideo && { name: S.lastVideo.name, type: S.lastVideo.type, big: S.lastVideo.size > 20000 };
      out.saveBtn = !!document.querySelector('.sheet [data-a="lvsave"]');
      closeAllSheets();
      return out;
    },
    check(r, assert) {
      if (r.skipped) return;
      assert.deepEqual(r.punchOpts, ['This bar'], 'the last bar of its section: just the one');
      assert.equal(r.punchTitle, 'Punch in from bar 2');
      assert.match(r.punchToast, /^Punching in Verse · bar 2 — in after a bar of lead-in/);
      assert.deepEqual(r.takes, ['Whole song', 'Verse · bar 2 · take 1', 'Take 1']);
      assert.deepEqual(r.comp, [
        ['Verse', 'bar 1 Take 1', 'bar 2 Verse · bar 2 · take 1'],
        ['Hook', 'bar 3 Take 1'],
        ['Hook', 'bar 4 Take 1 (from Hook)'],
        ['Outro', 'bar 5 empty'],
      ]);
      assert.match(r.msg, /^4 of 4 written bars sung, from 2 takes/);
      assert.match(r.mixMsg, /^Your song — each bar from its best take/);
      assert.equal(r.mixName, 'Song test (song).wav');
      assert.ok(r.mix.seconds >= 7.5 && r.mix.seconds <= 9, `mix ${r.mix.seconds}s`);
      r.mix.bars.forEach((v, j) => assert.ok(v > 5, `bar ${j + 1} has the voice (${v}× the empty outro)`));
      assert.ok(r.video);
      assert.deepEqual(r.recording, { title: 'Lyric video', canvas: true });
      assert.ok(r.made, 'a video was made');
      assert.match(r.made.name, /^Song test \(song\) \(lyric video\)\.(mp4|webm)$/);
      assert.match(r.made.type, /^video\/(mp4|webm)$/);
      assert.ok(r.made.big);
      assert.ok(r.saveBtn);
    },
  },
];
