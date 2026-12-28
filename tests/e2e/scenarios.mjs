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
      menu(/^PDF lyric sheet/).click(); await sleep(300);
      document.querySelector('.sheet-wrap.open [data-a="pgo"]').click(); await sleep(200);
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
      out.labels = [...document.querySelectorAll('.blk.label')].map((l) => l.querySelector('.lb-t').textContent).join(' | ');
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
    name: 'beat zoom: rests dotted in the line, zoom the timeline',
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
      VA.flow(); await sleep(400); // (Freewrite opens it this way; songs reach it from a section)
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
      const labels = [...document.querySelectorAll('.blk.label')].map((l) => l.querySelector('.lb-t').textContent);
      out.sectionLines = bars().slice(-2).map((b) => b.querySelector('.bline').textContent.replace(/·/g, '').toLowerCase());
      // and from a section's menu: the same lines into a new song
      [...document.querySelectorAll('.blk.label')].find((l) => l.querySelector('.lb-t').textContent === 'Flow 1').click(); await sleep(300);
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
      // harvest into the bar bank: in they go; the same lines again ask first, and can be left out
      const hvOpen = async () => { [...document.querySelectorAll('.blk.label')].find((l) => l.querySelector('.lb-t').textContent === 'Flow 1').click(); await sleep(300); menu(/^More…/).click(); await sleep(300); menu(/^Harvest lines/).click(); await sleep(300); document.querySelectorAll('.hv-l')[0].click(); document.querySelectorAll('.hv-l')[1].click(); await sleep(50); document.querySelector('[data-a="hvbank"]').click(); await sleep(500); };
      const nb0 = S.bars.length;
      await hvOpen();
      out.hvBanked = S.bars.length - nb0;
      await hvOpen();
      out.hvAsk = { title: document.querySelector('.sheet-wrap.open:last-child .sheet-h h2')?.textContent, cancel: document.querySelector('.sheet-wrap.open:last-child [data-close].btn')?.textContent };
      document.querySelector('.sheet-wrap.open:last-child [data-close].btn').click(); await sleep(500);
      out.hvAgain = S.bars.length - nb0;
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
      assert.equal(r.hvBanked, 2, 'harvested into the bank');
      assert.deepEqual(r.hvAsk, { title: 'Already in your bank', cancel: 'Don’t bank' });
      assert.equal(r.hvAgain, 2, 'left out: not banked twice');
      assert.equal(r.barsAfter, r.barsBefore + 6);
      assert.deepEqual(r.lastLines.slice(0, 3), ['late night thoughts in the city', 'pen to the paper', 'never gonna taper']);
      assert.match(r.lastLines[3], /^this one is the paper \w+$/);
      assert.ok(r.freeOpen);
      assert.deepEqual(r.freeSheet, { bars: 1, labels: 0, line: 'first thing on my mind' });
      assert.deepEqual(r.freeIn, { project: 'Freewrites', kind: 'freewrites', title: true, bars: 1 });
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
      document.querySelector('#exp').click();
      await E2E.until(() => menu(/^Lyrics only/), 10000); // the sheet reads the stored audio first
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
      // recording is gone: Back up offers to clear the old takes out
      closeAllSheets(); await sleep(300);
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      document.querySelector('#exp').click();
      const del = await E2E.until(() => menu(/Delete old recordings/), 10000); // the sheet reads the stored audio first
      out.delHint = del?.querySelector('small')?.textContent;
      del.click();
      (await E2E.until(() => top().querySelector('[data-a="yes"]'), 5000)).click();
      for (let i = 0; i < 50 && (await FP.db.all('recordings')).length; i++) await sleep(100);
      out.takesLeft = (await FP.db.all('recordings')).length;
      out.beatKept = !!(await FP.db.get('beats', 'b-test'));
      closeAllSheets(); await sleep(300);
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      document.querySelector('#exp').click();
      await E2E.until(() => menu(/^Lyrics only/), 10000);
      out.choicesAfter = [...top().querySelectorAll('.menu-i span')].map((x) => x.textContent);
      closeAllSheets(); await sleep(300);
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.choices, ['Everything', 'Lyrics only', 'Delete old recordings']);
      assert.match(r.hint, /1 beat and 1 old recording · \.zip/);
      assert.match(r.name, /^flowpad-backup-\d{4}-\d\d-\d\d\.zip$/);
      assert.deepEqual(r.inZip, ['backup.json', 'beats/b-test.mp3', 'takes/t-test.webm']);
      assert.match(r.confirm, /and 2 beats and takes will be added/);
      assert.deepEqual(r.beat, { name: 'Test beat', bpm: 92, sections: [{ name: 'Intro', bars: 4 }], type: 'audio/mpeg', same: true });
      assert.deepEqual(r.take, { fileId: true, type: 'audio/webm', same: true });
      assert.ok(r.song);
      assert.match(r.delHint, /^1 recording from before recording was removed · frees < 1 MB$/);
      assert.equal(r.takesLeft, 0, 'old takes deleted');
      assert.ok(r.beatKept, 'beats stay');
      assert.deepEqual(r.choicesAfter, ['Everything', 'Lyrics only'], 'nothing left to delete: the option goes');
    },
  },

  {
    name: 'fit to the beat: a banked line filled into a bar lands its stressed syllables on the bar’s kicks and snares, words in order',
    async run() {
      const { sleep, bars } = E2E;
      S.settings.bankFit = true;
      await bankAdd(SH.spreadCells('never gonna stop until I make it to the top', 'even'), null);
      await E2E.openSong(); await sleep(100);
      document.querySelector('[data-a="add-bar"]').click(); await sleep(150);
      document.querySelector('#cin').blur(); await sleep(200);
      const B = () => bars()[bars().length - 1];
      const before = 'never gon na stop un til I make it to the top';
      // the empty bar's bank button: Fill, the best fit first
      B().querySelector('[data-a="bar-bank"]').click(); await sleep(400);
      document.querySelector('.sheet [data-fill="0"]').click(); await sleep(400);
      const cells = [...B().querySelectorAll('.cell')];
      const stressed = cells.map((c, k) => (c.querySelector('.ct.s1') && c.querySelector('.ct').textContent ? k : -1)).filter((k) => k >= 0);
      // the bar's own drums: the song beat's kicks and snares
      const r = +B().dataset.r, st = barSteps(S.cur, r);
      const drums = [...Array(16).keys()].filter((k) => st.kick[k] || st.snare[k] || (st.clap && st.clap[k]));
      return {
        toast: document.querySelector('#toast').textContent,
        words: [...B().querySelectorAll('.ct')].map((c) => c.textContent.replace(/-$/, '')).filter(Boolean).join(' '),
        before, stressed, drums,
      };
    },
    check(r, assert) {
      assert.match(r.toast, /fitted to the beat/i);
      assert.equal(r.words.replace(/ /g, ''), r.before.replace(/ /g, ''), 'the same syllables, in the same order');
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
      const card = await E2E.until(() => document.querySelector('.notice [data-a="install"]') && document.querySelector('.notice'), 8000);
      const out = { card: card && card.querySelector('b').textContent };
      document.querySelector('[data-a="install"]').click();
      out.prompted = !!(await E2E.until(() => prompted, 8000));
      window.dispatchEvent(new Event('appinstalled'));
      out.goneAfterInstall = !!(await E2E.until(() => !document.querySelector('.notice'), 8000));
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
    name: 'rhymes: drag one from the strip onto a step, shifting or replacing; hold one in the panel and let go: nothing saved',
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
      // the Rhymes panel: hold a word until it lifts, let go there — nothing changes
      document.querySelector('[data-a="rhymes-open"]')?.click(); await sleep(300);
      if (!document.querySelector('#rres')) { E2E.dock(/Rhymes/).click(); await sleep(300); }
      const rq = document.querySelector('#rq'); rq.value = 'take'; rq.dispatchEvent(new Event('input', { bubbles: true })); await sleep(400);
      for (let i = 0; i < 60 && !document.querySelector('#rres [data-w]'); i++) await sleep(100);
      const c = document.querySelector('#rres [data-w]'), p = E2E.mid(c);
      out.word = c.dataset.w;
      E2E.pointer('pointerdown', c, p, 'touch'); await sleep(400);
      out.lifted = !!document.querySelector('.drag-ghost');
      E2E.pointer('pointerup', c, p, 'touch'); c.click(); await sleep(300);
      out.pinned = !!document.querySelector('#rres .pinned');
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
      assert.ok(!r.pinned && r.notInserted, 'held and let go: not dropped in, nothing saved');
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
      E2E.dock(/Bar bank/).click(); await sleep(350);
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
    name: 'rearrange: move a bar up, down into the next section, drag a section and a bar, Alt+arrows, one Undo',
    async run() {
      const { sleep, bars, menu, barRow, toastAct, pointer, mid } = E2E;
      await E2E.songWith('Order', [
        { type: 'label', text: 'Verse' }, barRow('one'), barRow('two'), barRow('three'), { type: 'blank' },
        { type: 'label', text: 'Hook' }, barRow('hook'), barRow('line'),
      ]);
      const layout = () => S.cur.sheet.filter((x) => x.type !== 'blank').map((x) => (x.type === 'label' ? `#${x.text}` : x.cells.join('').replace(/-/g, '').trim() || '_')).join(' ');
      const out = { start: layout() };
      const open = async (el) => { el.click(); await sleep(300); menu(/^Move…/).click(); await sleep(350); };
      // a bar: its section's Move…, then tap the bar in the list
      const openBar = async (i) => { await open(document.querySelector('.blk.label')); document.querySelectorAll('.rg-bar')[i].click(); await sleep(150); };
      // bar 2 → Move… → ↑
      await openBar(1);
      out.title = document.querySelector('.sheet-wrap.open .sheet-h h2').textContent;
      out.list = [...document.querySelectorAll('.rg-r')].map((r) => r.textContent.trim().replace(/\s+/g, ' '));
      out.selected = document.querySelector('.rg-r.sel').textContent.trim();
      out.what = document.querySelector('.rg-what').textContent;
      document.querySelector('[data-a="rgup"]').click(); await sleep(150);
      out.afterUpSel = document.querySelector('.rg-r.sel .rg-n').textContent;
      document.querySelector('.rg-foot [data-close]').click(); await sleep(400);
      out.up = layout();
      out.toast = document.querySelector('#toast').textContent;
      toastAct().click(); await sleep(300);
      out.undone = layout();
      // the last verse bar → ↓ goes to the top of Hook
      await openBar(2);
      document.querySelector('[data-a="rgdn"]').click(); await sleep(150);
      document.querySelector('.rg-foot [data-close]').click(); await sleep(400);
      out.down = layout();
      out.blankBeforeHook = S.cur.sheet[S.cur.sheet.findIndex((x) => x.type === 'label' && x.text === 'Hook') - 1].type;
      // drag the Hook section above the Verse by its handle
      await open([...document.querySelectorAll('.blk.label')].find((l) => /Hook/.test(l.textContent)));
      out.secWhat = document.querySelector('.rg-what').textContent;
      const hh = document.querySelector('.rg-l .rg-h[aria-label="Move Hook"]'), vh = document.querySelector('.rg-l .rg-h[aria-label="Move Verse"]');
      const a = mid(hh), b = mid(vh);
      pointer('pointerdown', hh, a);
      pointer('pointermove', document, { x: a.x, y: a.y - 10 });
      pointer('pointermove', document, { x: b.x, y: b.y - 20 });
      pointer('pointerup', document, { x: b.x, y: b.y - 20 });
      await sleep(150);
      out.dragSecList = [...document.querySelectorAll('.rg-l b')].map((x) => x.textContent);
      // drag bar "hook" (first in Hook) to the end of the Verse
      const hb = [...document.querySelectorAll('.rg-bar')].find((r) => /hook/.test(r.textContent)).querySelector('.rg-h');
      const lastVerse = [...document.querySelectorAll('.rg-s')].pop().querySelector('.rg-bar:last-child');
      const c = mid(hb), d = mid(lastVerse);
      pointer('pointerdown', hb, c);
      pointer('pointermove', document, { x: c.x, y: c.y + 10 });
      pointer('pointermove', document, { x: d.x, y: d.y + 18 });
      pointer('pointerup', document, { x: d.x, y: d.y + 18 });
      await sleep(150);
      out.dragNums = [...document.querySelectorAll('.rg-n')].map((x) => x.textContent).join('');
      document.querySelector('.rg-foot [data-close]').click(); await sleep(400);
      out.dragged = layout();
      // Alt+↑ on the bar you're typing in
      const B = bars().find((x) => /two/.test(E2E.steps(x)));
      B.querySelector('.cell').click(); await sleep(200);
      document.querySelector('#cin').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true, cancelable: true }));
      await sleep(300);
      out.alt = layout();
      out.altCur = E2E.steps(document.querySelector('.blk.bar.cur')).replace(/[·\s-]/g, '');
      // linked hooks: reorder one, the other follows; move a bar between them, it isn't lost
      await E2E.songWith('Linked', [
        { type: 'label', text: 'Hook', link: 'k1' }, barRow('up'), barRow('down'), { type: 'blank' },
        { type: 'label', text: 'Verse' }, barRow('mid'), { type: 'blank' },
        { type: 'label', text: 'Hook', link: 'k1' }, barRow('up'), barRow('down'),
      ]);
      await openBar(1);
      out.linkedTag = document.querySelectorAll('.rg-l .lnk').length;
      document.querySelector('[data-a="rgup"]').click(); await sleep(150);
      document.querySelector('.rg-foot [data-close]').click(); await sleep(400);
      out.linked = layout();
      await openBar(2);
      document.querySelector('[data-a="rgdn"]').click(); await sleep(150);
      document.querySelector('.rg-foot [data-close]').click(); await sleep(400);
      out.intoLinked = layout();
      return out;
    },
    check(r, assert) {
      assert.equal(r.start, '#Verse one two three #Hook hook line');
      assert.equal(r.title, 'Rearrange');
      assert.deepEqual(r.list, ['Verse3 bars', '1one', '2two', '3three', 'Hook2 bars', '4hook', '5line']);
      assert.equal(r.selected, '2two');
      assert.equal(r.what, 'Bar 2');
      assert.equal(r.afterUpSel, '1');
      assert.equal(r.up, '#Verse two one three #Hook hook line');
      assert.equal(r.toast, 'New orderUndo');
      assert.equal(r.undone, r.start, 'one Undo puts the old order back');
      assert.equal(r.down, '#Verse one two #Hook three hook line');
      assert.equal(r.blankBeforeHook, 'blank', 'a section still has its gap above it');
      assert.equal(r.secWhat, 'Hook, with its 3 bars');
      assert.deepEqual(r.dragSecList, ['Hook', 'Verse']);
      assert.equal(r.dragNums, '12345', 'numbers follow the new order');
      assert.equal(r.dragged, '#Hook three line #Verse one two hook');
      assert.equal(r.alt, '#Hook three line #Verse two one hook');
      assert.equal(r.altCur, 'two', 'you stay on the bar you moved');
      assert.equal(r.linkedTag, 2);
      assert.equal(r.linked, '#Hook down up #Verse mid #Hook down up', 'the linked copy follows');
      assert.equal(r.intoLinked, '#Hook mid down up #Verse #Hook mid down up', 'a bar moved into a linked hook goes into both');
    },
  },

  {
    name: 'drag a bar by its handle: drop it lower in its section, into another section, a tap does nothing, one Undo',
    async run() {
      const { sleep, bars, barRow, toastAct, pointer, mid } = E2E;
      await E2E.songWith('Drag', [
        { type: 'label', text: 'Verse' }, barRow('one'), barRow('two'), barRow('three'), { type: 'blank' },
        { type: 'label', text: 'Hook' }, barRow('hook'), barRow('line'),
      ]);
      const layout = () => S.cur.sheet.filter((x) => x.type !== 'blank').map((x) => (x.type === 'label' ? `#${x.text}` : x.cells.join('').replace(/-/g, '').trim() || '_')).join(' ');
      const bar = (w) => bars().find((b) => E2E.steps(b).replace(/[·\s-]/g, '') === w);
      const out = { grips: document.querySelectorAll('.blk.bar .bgrip').length };
      const dragTo = async (w, y, { check, up = true } = {}) => {
        const g = bar(w).querySelector('.bgrip'), a = mid(g);
        pointer('pointerdown', g, a);
        pointer('pointermove', document, { x: a.x, y: a.y + 12 });
        await sleep(40);
        const ty = y();
        pointer('pointermove', document, { x: a.x, y: ty });
        await sleep(80);
        if (check) check();
        pointer(up ? 'pointerup' : 'pointercancel', document, { x: a.x, y: ty });
        await sleep(350);
      };
      window.scrollTo(0, 0); await sleep(150);
      // "one" to the end of the Verse (just inside the bottom of "three")
      await dragTo('one', () => bar('three').getBoundingClientRect().bottom - 6, { check: () => {
        out.ghost = !!document.querySelector('.bghost');
        out.dimmed = bar('one') && bar('one').classList.contains('bdragged');
        out.markShown = !document.querySelector('.bdrop').hidden;
      } });
      out.leftovers = document.querySelectorAll('.bghost, .bdrop').length;
      out.moved = layout();
      out.toast = document.querySelector('#toast').textContent;
      toastAct().click(); await sleep(300);
      out.undone = layout();
      // "line" from the Hook to the top of the Verse
      bar('one').scrollIntoView({ block: 'center' }); await sleep(150);
      await dragTo('line', () => bar('one').getBoundingClientRect().top + 6);
      out.across = layout();
      out.acrossToast = document.querySelector('#toast').textContent;
      // a tap on the handle, and a drag back to where it was, change nothing
      const before = layout();
      const g = bar('two').querySelector('.bgrip'), p = mid(g);
      pointer('pointerdown', g, p); pointer('pointerup', document, p); await sleep(200);
      await dragTo('two', () => bar('two').getBoundingClientRect().top + 8, { check: () => { out.markStill = document.querySelector('.bdrop').hidden; } });
      out.still = layout() === before;
      // let go with Escape-like cancel: nothing moves
      await dragTo('two', () => bar('hook').getBoundingClientRect().top + 6, { up: false });
      out.cancelled = layout() === before;
      // touch: slowed on purpose — it lifts only after a short hold, even if the finger's moving
      const tg = bar('three').querySelector('.bgrip'), tp = mid(tg);
      pointer('pointerdown', tg, tp, 'touch');
      pointer('pointermove', document, { x: tp.x, y: tp.y + 30 }, 'touch');
      await sleep(60);
      out.touchEarly = !!document.querySelector('.bghost');
      await sleep(300);
      out.touchLifted = !!document.querySelector('.bghost');
      pointer('pointercancel', document, { x: tp.x, y: tp.y + 30 }, 'touch'); await sleep(300);
      out.touchCancelled = layout() === before && !document.querySelector('.bghost');
      return out;
    },
    check(r, assert) {
      assert.equal(r.grips, 5, 'every bar has a handle');
      assert.ok(r.ghost && r.dimmed && r.markShown, 'the bar lifts, its place dims, a line shows where it lands');
      assert.equal(r.leftovers, 0);
      assert.equal(r.moved, '#Verse two three one #Hook hook line');
      assert.equal(r.toast, 'Bar movedUndo');
      assert.equal(r.undone, '#Verse one two three #Hook hook line');
      assert.equal(r.across, '#Verse line one two three #Hook hook');
      assert.equal(r.acrossToast, 'Bar moved into VerseUndo');
      assert.ok(r.markStill, 'no line where nothing would change');
      assert.ok(r.still);
      assert.ok(r.cancelled);
      assert.ok(!r.touchEarly && r.touchLifted, 'a touch lifts the bar after a hold, not at once');
      assert.ok(r.touchCancelled);
    },
  },

  {
    name: 'template, rhyme, fill: a bar’s stress shape held for 4 bars, rhyme slot first, beats filled by shape, checks, phrases, yours only',
    async run() {
      const { sleep, bars, barRow, menu, until } = E2E;
      const METHOD = ['for-', 'get-', 'ting', '', 'sleep', 'I', 'stay', '', 'up', 'till', 'it’s', '', 'dawn', '', '', ''];
      await E2E.songWith('Dawn', [{ type: 'label', text: 'Verse' }, { type: 'bar', cells: METHOD, pat: null }, barRow(''), barRow('')]);
      const out = {};
      const sheetH = () => document.querySelector('.sheet-wrap.open:last-child .sheet-h h2')?.textContent;
      const top = () => [...document.querySelectorAll('.sheet-wrap.open')].pop();
      const click = async (sel, root) => { (root || top()).querySelector(sel).click(); await sleep(350); };
      const cellsOf = (i) => S.cur.sheet.filter((x) => x.type === 'bar')[i].cells;
      // bar 1's template button → Save (a written bar without a template opens there) → its own shape
      out.icons = [...bars()[0].querySelectorAll('.bi-ic')].map((b) => b.dataset.a);
      bars()[0].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      out.barMenu = [...document.querySelectorAll('.sheet-wrap.open .menu-i > span')].map((x) => x.textContent);
      closeAllSheets(); await sleep(350);
      bars()[0].querySelector('[data-a="bar-tpl"]').click(); await sleep(400);
      out.tplTitle = sheetH();
      out.tab = top().querySelector('.tpl-tabs .on').textContent;
      out.own = top().querySelector('.tpl-own .tstrip').getAttribute('aria-label');
      await click('#tkeep [data-n="2"]');
      out.keepNote = top().querySelector('.tpl-own .sub')?.textContent;
      await click('#tkeep [data-n="1"]');
      await click('[data-a="tsave"]'); await sleep(100);
      out.lyrics1 = barView(METHOD).text;
      out.savedToast = document.querySelector('#toast').textContent;
      // then Use: yours first, then the starters; over 4 bars
      bars()[0].querySelector('[data-a="bar-tpl"]').click(); await sleep(400);
      await click('[data-tab="use"]');
      out.starters = [...top().querySelectorAll('.tpl-nm')].map((x) => x.textContent).slice(0, 4);
      out.span = top().querySelector('#tspan .on').textContent;
      top().querySelector('[data-ti="0"]').click(); await sleep(500);
      out.toast = document.querySelector('#toast').textContent;
      out.shapes = S.cur.sheet.filter((x) => x.type === 'bar').map((x) => x.shape || '');
      out.buildTitle = sheetH();
      out.buildStatus = top().querySelector('.bld-st').textContent;
      out.chip1 = bars()[0].querySelector('.bx .tp')?.textContent;
      // next bar: an empty templated bar, opened on its rhyme slot, ghost letters on its steps
      await click('[data-a="bnext"]');
      out.buildTitle2 = sheetH();
      out.cursorOnRhyme = document.querySelector('.blk.bar.cur .cell.act')?.dataset.k;
      out.ghosts = bars()[1].querySelectorAll('.cell .gh').length;
      out.rhymeCell = bars()[1].querySelectorAll('.cell')[12].className.includes('tR');
      // the rhyme slot: what it wants, then a word typed in
      await click('[data-a="brhyme"]');
      out.rhymeTitle = sheetH();
      out.rhymeMsg = top().querySelector('.msg').textContent.slice(0, 30);
      out.rhymeModes = [...top().querySelectorAll('#rmode button')].map((b) => b.textContent);
      top().querySelector('#rtq').value = 'gone';
      top().querySelector('#rtf').dispatchEvent(new Event('submit', { cancelable: true })); await sleep(400);
      out.rhymePut = cellsOf(1)[12];
      // beat by beat: a phrase from this song offered for beat 1, typed phrases checked
      const beat = async (b, phrase) => {
        await click(`[data-a="bbeat"][data-b="${b}"]`);
        const s = top(), q = s.querySelector('#bpq');
        const offered = [...s.querySelectorAll('[data-p]')].map((x) => x.dataset.p);
        q.value = phrase; q.dispatchEvent(new Event('input')); await sleep(50);
        const ok = s.querySelector('#bpok').textContent;
        s.querySelector('#bpf').dispatchEvent(new Event('submit', { cancelable: true })); await sleep(400);
        return { offered, ok };
      };
      const b1 = await beat(0, 'remember');
      out.offeredSong = b1.offered.includes('forgetting');
      out.ok1 = b1.ok;
      await click('[data-a="bbeat"][data-b="1"]');
      const q2 = top().querySelector('#bpq'); q2.value = 'the night'; q2.dispatchEvent(new Event('input')); await sleep(50);
      out.bad2 = top().querySelector('#bpok').textContent;
      top().querySelector('[data-close]').click(); await sleep(300);
      await beat(1, 'night I ride');
      await beat(2, 'out till the');
      out.bar2 = cellsOf(1).map((c) => c || '.').join(' ');
      out.buildStatus2 = top().querySelector('.bld-st').textContent;
      out.chip2 = bars()[1].querySelector('.bx .tp')?.textContent;
      // phrases saved from the bar, filed by shape
      await click('[data-a="bsave"]');
      out.saveToast = document.querySelector('#toast').textContent;
      out.phrases = S.phrases.map((p) => `${p.text}:${p.shape}`);
      // inner rhyme spots, from the builder
      await click('[data-a="binner"]');
      out.inner = bars()[0].querySelectorAll('.cell.inr').length;
      // Template from the builder: just your templates — no variations, no starters
      await click('[data-a="btpl"]');
      out.heads = [...top().querySelectorAll('.sec-h')].map((h) => h.textContent);
      out.vars = top().querySelectorAll('[data-tv]').length;
      document.querySelectorAll('.sheet-wrap.open [data-close]').forEach((b) => b.click()); await sleep(400);
      // a stress on a weak slot: marked, and counted in the chip; little words on an empty weak slot
      bars()[2].querySelectorAll('.cell')[0].click(); await sleep(200);
      await E2E.type('night'); await sleep(400);
      out.miss = bars()[2].querySelectorAll('.cell.tmiss').length;
      out.chip3 = bars()[2].querySelector('.bx .tp')?.textContent;
      bars()[2].querySelectorAll('.cell')[2].click(); await sleep(400);
      out.small = [...document.querySelectorAll('.strip .chip.sw')].map((c) => c.textContent).slice(0, 4);
      out.noRhyme = !!bars()[2].querySelector('.bx .er');
      out.chain = document.querySelector('.blk.label .rch')?.textContent || '';
      // the chip sheet says what's off and opens the builder
      bars()[2].querySelector('.bx').click(); await sleep(350);
      out.info = [...top().querySelectorAll('.bi-t')].map((x) => x.textContent);
      top().querySelector('[data-a="bi-build"]').click(); await sleep(400);
      out.fromInfo = sheetH();
      document.querySelectorAll('.sheet-wrap.open [data-close]').forEach((b) => b.click()); await sleep(300);
      // a section by template: every bar
      await E2E.songWith('Hook first', [{ type: 'label', text: 'Hook' }, barRow('')]);
      document.querySelector('.blk.label').click(); await sleep(300);
      menu(/^Write by template/).click(); await sleep(400);
      out.secTitle = sheetH();
      top().querySelector('[data-ti="0"]').click(); await sleep(500);
      out.secShapes = S.cur.sheet.filter((x) => x.type === 'bar').map((x) => x.shape);
      document.querySelectorAll('.sheet-wrap.open [data-close]').forEach((b) => b.click()); await sleep(300);
      // 2–4-bar templates: save bars 1–2 as one, use it over 4 bars — in order, round again
      await E2E.songWith('Two bar', [{ type: 'label', text: 'Verse' }, barRow('I been on the road all night'), barRow('never stop until the light'), barRow('keep it moving'), barRow('on the go'), barRow('every day'), barRow('we roll')]);
      bars()[0].querySelector('[data-a="bar-tpl"]').click(); await sleep(400);
      await click('#tkeep [data-n="2"]');
      out.keep2 = top().querySelectorAll('.tpl-own .tstrip').length;
      await click('[data-a="tsave"]'); await sleep(100);
      out.name2 = S.templates[0].name;
      const two = S.templates[0].shapes || [];
      out.saved2 = two.length;
      bars()[2].querySelector('[data-a="bar-tpl"]').click(); await sleep(400);
      out.saveTab = top().querySelector('.tpl-tabs .on').textContent;
      await click('[data-tab="use"]');
      out.twoTag = top().querySelector('[data-ti="0"] .tn')?.textContent;
      await click('#tspan [data-n="4"]');
      top().querySelector('[data-ti="0"]').click(); await sleep(500);
      const sh = S.cur.sheet.filter((x) => x.type === 'bar').map((x) => x.shape || '');
      out.multi = [sh[2] === two[0], sh[3] === two[1], sh[4] === two[0], sh[5] === two[1], !sh[0]];
      document.querySelectorAll('.sheet-wrap.open [data-close]').forEach((b) => b.click()); await sleep(300);
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.icons, ['bar-bank', 'bar-tpl'], 'each bar: a bank button and a template button');
      assert.deepEqual(r.barMenu, ['Clear bar', 'Delete bar'], 'the ⋯ menu: just clear and delete');
      assert.equal(r.tplTitle, 'Template · bar 1');
      assert.equal(r.tab, 'Save');
      assert.equal(r.own, 'w S w · | S w S · | S w w · | R · · ·');
      assert.equal(r.keepNote, 'Only 1 bar here has words or a template.');
      assert.match(r.savedToast, /Saved/);
      assert.deepEqual(r.starters, [r.lyrics1], 'yours only, named by its lyrics: no starters');
      assert.equal(r.name2, 'I been on the road all night / never stop until the light', 'a 2-bar one: both bars’ lyrics');
      assert.equal(r.span, '4');
      assert.equal(r.toast, 'Template on bars 1–4 · rhyme firstUndo');
      assert.deepEqual(r.shapes, ['wSw·SwS·Sww·R···', 'wSw·SwS·Sww·R···', 'wSw·SwS·Sww·R···', 'wSw·SwS·Sww·R···'], 'held for a 4-bar block (a bar added)');
      assert.equal(r.buildTitle, 'Build bar 1');
      assert.equal(r.buildStatus, '✓ On the template');
      assert.equal(r.chip1, '✓ · 1/4');
      assert.equal(r.buildTitle2, 'Build bar 2');
      assert.equal(r.cursorOnRhyme, '12', 'rhyme first');
      assert.equal(r.ghosts, 10);
      assert.ok(r.rhymeCell);
      assert.equal(r.rhymeTitle, 'The rhyme');
      assert.equal(r.rhymeMsg, 'Step 13: one stressed syllable');
      assert.deepEqual(r.rhymeModes, ['Rhymes with “dawn” aw', 'A new sound']);
      assert.equal(r.rhymePut, 'gone');
      assert.ok(r.offeredSong, 'a phrase from the song’s own bars fits beat 1');
      assert.equal(r.ok1, '✓ Fits: w S w');
      assert.equal(r.bad2, '✗ w S doesn’t fit S w S ·');
      assert.equal(r.bar2, 're- mem- ber . night I ride . out till the . gone . . .');
      assert.equal(r.buildStatus2, '✓ On the template');
      assert.equal(r.chip2, '✓ · 2/4');
      assert.equal(r.saveToast, '4 phrases saved, filed by shape');
      assert.deepEqual(r.phrases, ['remember:wSw·', 'night I ride:SwS·', 'out till the:Sww·', 'gone:S···']);
      assert.ok(r.inner > 0, 'stressed steps that could take an inner rhyme are marked');
      assert.deepEqual(r.heads, ['Your templates']);
      assert.equal(r.vars, 0);
      assert.equal(r.miss, 1);
      assert.equal(r.chip3, '1 off · 3/4');
      assert.deepEqual(r.small, ['the', 'I', 'to', 'it’s']);
      assert.ok(r.noRhyme, 'a templated bar that rhymes with neither neighbour is flagged');
      assert.ok(/^[A-Z]+$/.test(r.chain) && r.chain.length >= 3, `the section shows its rhyme chain (${r.chain})`);
      assert.ok(r.info.includes('1 step off the template') && r.info.includes('No end rhyme'), r.info.join(' | '));
      assert.equal(r.fromInfo, 'Build bar 3');
      assert.equal(r.secTitle, 'Write by template');
      assert.equal(r.secShapes.length, 4);
      assert.ok(r.secShapes.every((x) => x === 'wSw·SwS·Sww·R···'));
      assert.equal(r.keep2, 2);
      assert.equal(r.saved2, 2, 'a 2-bar template');
      assert.equal(r.saveTab, 'Save', 'a written bar without a template opens on Save');
      assert.equal(r.twoTag, '2 bars');
      assert.deepEqual(r.multi, [true, true, true, true, true], 'its two bars in order over 4 bars, the bars before left alone');
    },
  },

  {
    name: 'templates kept your way: pin, rename, reorder, delete with undo, last used on top, a banked bar saved as a template, Alt+B / Alt+T',
    async run() {
      const { sleep, bars, barRow, menu } = E2E;
      S.templates = [
        { id: 't-a', name: 'Alpha', shape: 'S···S···S···R···', user: true },
        { id: 't-b', name: 'Bravo', shape: 'wSwSwSwSwSwSwR··', user: true },
        { id: 't-c', name: 'Charlie', shape: '··Sw··Sw··Sw··R·', user: true },
      ];
      delete S.settings.tplLast;
      await E2E.songWith('Kept', [{ type: 'label', text: 'Verse' }, barRow('I been on the road all night'), barRow('never stop until the light'), barRow('keep it moving')]);
      const out = {};
      const top = () => [...document.querySelectorAll('.sheet-wrap.open')].pop();
      const names = () => [...top().querySelectorAll('.tpl-i .tpl-nm')].map((x) => x.textContent);
      const openUse = async () => { bars()[0].querySelector('[data-a="bar-tpl"]').click(); await sleep(400); top().querySelector('[data-tab="use"]')?.click(); await sleep(300); };
      const man = async (name, re) => {
        const it = [...top().querySelectorAll('.tpl-i')].filter((x) => x.querySelector('.tpl-nm').textContent.startsWith(name)).pop();
        it.querySelector('[data-tman]').click(); await sleep(350);
        const items = [...top().querySelectorAll('.menu-i > span')].map((x) => x.textContent);
        if (re) { [...top().querySelectorAll('.menu-i')].find((m) => re.test(m.textContent)).click(); await sleep(400); }
        return items;
      };
      await openUse();
      out.first = names();
      out.noLast = !top().querySelector('.tpl-last');
      out.menuA = await man('Alpha');
      closeAllSheets(); await sleep(350);
      await openUse();
      await man('Charlie', /^Pin to the top/);
      out.pinned = names();
      await man('Bravo', /^Move up/);
      out.moved = names();
      await man('Alpha', /^Rename/);
      top().querySelector('input').value = 'Alpha two';
      top().querySelector('form').requestSubmit(); await sleep(400);
      out.renamed = names();
      await man('Bravo', /^Delete/);
      out.deleted = names();
      document.querySelector('#toast .toast-act').click(); await sleep(300);
      out.undone = S.templates.map((t) => t.name);
      out.stored = ((await FP.db.get('kv', 'templates')) || {}).list.map((t) => `${t.name}${t.pin ? '*' : ''}`);
      // use one: next time it's on top as Last used
      top().querySelector('#tspan [data-n="1"]').click(); await sleep(300);
      [...top().querySelectorAll('[data-ti]')].find((b) => /Alpha two/.test(b.textContent)).click(); await sleep(500);
      closeAllSheets(); await sleep(350);
      out.shape0 = S.cur.sheet.filter((x) => x.type === 'bar')[0].shape;
      await openUse();
      out.last = [...top().querySelectorAll('.tpl-last .tpl-nm')].map((x) => x.textContent);
      out.heads = [...top().querySelectorAll('.sec-h')].map((h) => h.textContent);
      closeAllSheets(); await sleep(350);
      // keyboard: in a step, Alt+T opens the template sheet, Alt+B the bank button's sheet
      bars()[1].querySelectorAll('.cell')[0].click(); await sleep(250);
      document.querySelector('#cin').dispatchEvent(new KeyboardEvent('keydown', { key: 't', code: 'KeyT', altKey: true, bubbles: true, cancelable: true })); await sleep(400);
      out.altT = top()?.querySelector('.sheet-h h2')?.textContent;
      closeAllSheets(); await sleep(350);
      bars()[1].querySelectorAll('.cell')[0].click(); await sleep(250);
      document.querySelector('#cin').dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB', altKey: true, bubbles: true, cancelable: true })); await sleep(400);
      out.altB = { title: top()?.querySelector('.sheet-h h2')?.textContent, items: [...top().querySelectorAll('.menu-i > span')].map((x) => x.textContent).slice(0, 2) };
      closeAllSheets(); await sleep(350);
      out.titles = [...bars()[0].querySelectorAll('.bi-ic')].map((b) => b.title);
      // a banked bar → Save as template
      await bankAdd(SH.spreadCells('city lights glow all night', 'even'), S.cur);
      location.hash = '#/b'; await sleep(400);
      // typed straight into the bank: banked, listed, said so
      GA.bknew(); await sleep(350);
      top().querySelector('input').value = 'typed in by hand';
      top().querySelector('form').requestSubmit(); await sleep(500);
      out.typed = { toast: document.querySelector('#toast').textContent, listed: [...document.querySelectorAll('#bl .row')].some((r) => /typed in by hand/.test(r.textContent)) };
      [...document.querySelectorAll('#bl .row')].find((r) => /city lights/.test(r.textContent)).click(); await sleep(350);
      menu(/^Save as template/).click(); await sleep(350);
      out.noAsk = !top()?.querySelector('form input');
      for (let i = 0; i < 40 && !/Saved as a template/.test(document.querySelector('#toast').textContent); i++) await sleep(100);
      out.bankToast = document.querySelector('#toast').textContent;
      const t = S.templates.find((x) => x.name === 'city lights glow all night');
      out.fromBank = t && { name: t.name, at: S.templates.indexOf(t), len: t.shape.length, rhyme: t.shape.includes('R') };
      closeAllSheets(); await sleep(300);
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.first, ['Alpha', 'Bravo', 'Charlie']);
      assert.ok(r.noLast, 'nothing used yet: no Last used');
      assert.deepEqual(r.menuA, ['Pin to the top', 'Rename', 'Move down', 'Delete'], 'the first one can’t move up');
      assert.deepEqual(r.pinned, ['Charlie pinned', 'Alpha', 'Bravo']);
      assert.deepEqual(r.moved, ['Charlie pinned', 'Bravo', 'Alpha']);
      assert.deepEqual(r.renamed, ['Charlie pinned', 'Bravo', 'Alpha two']);
      assert.deepEqual(r.deleted, ['Charlie pinned', 'Alpha two']);
      assert.deepEqual(r.undone, ['Charlie', 'Bravo', 'Alpha two'], 'Undo puts it back where it was');
      assert.deepEqual(r.stored, ['Charlie*', 'Bravo', 'Alpha two'], 'kept');
      assert.equal(r.shape0, 'S···S···S···R···');
      assert.deepEqual(r.last, ['Alpha two']);
      assert.deepEqual(r.heads, ['Last used', 'Your templates']);
      assert.match(r.altT, /^Template · bar 2$/);
      assert.deepEqual(r.altB, { title: 'Bar 2 · bar bank', items: ['Move to bar bank', 'Copy to bar bank'] });
      assert.deepEqual(r.titles, ['Move or copy to the bar bank (Alt+B)', 'Use or save a template (Alt+T)']);
      assert.deepEqual(r.typed, { toast: 'Banked', listed: true }, 'Type a bar in: banked and listed');
      assert.ok(r.noAsk, 'no name to type: it takes the bar’s lyrics');
      assert.match(r.bankToast, /^Saved as a template/);
      assert.deepEqual(r.fromBank, { name: 'city lights glow all night', at: 1, len: 16, rhyme: true }, 'after the pinned one');
    },
  },

  {
    name: 'no repeats in the bank, keys for everything, storage kept: a line you nearly have asks first, Alt+H / R / P, the ? sheet, storage protection in Settings',
    async run() {
      const { sleep, bars, barRow, menu } = E2E;
      S.bars = []; await FP.db.clear?.('bars');
      await bankAdd(SH.spreadCells('i been on the road, all night!', 'even'), null);
      await bankAdd(SH.spreadCells('never stop until the lights', 'even'), null);
      await E2E.songWith('Twins', [{ type: 'label', text: 'Verse' }, barRow('I been on the road all night'), barRow('never stop until the light'), barRow('keep it moving on')]);
      const out = {};
      const top = () => [...document.querySelectorAll('.sheet-wrap.open')].pop();
      const n0 = S.bars.length;
      // Copy, same words: asks; closing it does nothing; Keep both banks it
      bars()[0].querySelector('[data-a="bar-bank"]').click(); await sleep(350);
      menu(/^Copy to bar bank/).click(); await sleep(400);
      out.sameTitle = top().querySelector('.sheet-h h2').textContent;
      out.sameQuotes = top().querySelectorAll('.twin-l').length;
      top().querySelector('[data-close]').click(); await sleep(400);
      out.afterClose = S.bars.length - n0;
      bars()[0].querySelector('[data-a="bar-bank"]').click(); await sleep(350);
      menu(/^Copy to bar bank/).click(); await sleep(400);
      top().querySelector('[data-a="twboth"]').click(); await sleep(500);
      out.afterBoth = S.bars.length - n0;
      // Move, nearly the same: take it out of the song only
      bars()[1].querySelector('[data-a="bar-bank"]').click(); await sleep(350);
      menu(/^Move to bar bank/).click(); await sleep(400);
      out.nearTitle = top().querySelector('.sheet-h h2').textContent;
      out.nearQuotes = [...top().querySelectorAll('.twin-l')].map((x) => x.textContent);
      out.nearOpts = [...top().querySelectorAll('.twin-a .menu-i > span')].map((x) => x.textContent);
      top().querySelector('[data-a="twskip"]').click(); await sleep(500);
      out.moved = { banked: S.bars.length - n0, bars: S.cur.sheet.filter((x) => x.type === 'bar').length, toast: document.querySelector('#toast').firstChild.textContent };
      document.querySelector('#toast .toast-act').click(); await sleep(400);
      out.undone = S.cur.sheet.filter((x) => x.type === 'bar').length;
      // a different line goes straight in
      bars()[2].querySelector('[data-a="bar-bank"]').click(); await sleep(350);
      menu(/^Copy to bar bank/).click(); await sleep(500);
      out.newLine = { banked: S.bars.length - n0, sheet: !!document.querySelector('.sheet-wrap.open .twin') };
      // keys: in a step
      bars()[0].querySelectorAll('.cell')[0].click(); await sleep(250);
      const alt = async (code) => { document.querySelector('#cin').dispatchEvent(new KeyboardEvent('keydown', { key: code.slice(3).toLowerCase(), code, altKey: true, bubbles: true, cancelable: true })); await sleep(400); };
      await alt('KeyR');
      out.altR = S.panel;
      await alt('KeyR');
      // playback only where the audio clock runs (some CI machines have no audio output)
      out.audio = await E2E.audioRuns();
      if (out.audio) {
        bars()[0].querySelectorAll('.cell')[0].click(); await sleep(250);
        const playing = (want) => E2E.until(() => FP.audio.state().playing === want, 8000).then((v) => !!v);
        await alt('KeyP');
        out.altP = await playing(true);
        await alt('KeyP');
        out.altP2 = !(await playing(false));
        await alt('KeyH');
        out.altH = await playing(true);
      }
      FP.audio.stop(); await sleep(200);
      document.querySelector('#cin').blur(); await sleep(150);
      // ? lists them all
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true, cancelable: true })); await sleep(400);
      out.help = { title: top()?.querySelector('.sheet-h h2')?.textContent, heads: [...top().querySelectorAll('.sec-h')].map((h) => h.textContent), keys: [...top().querySelectorAll('kbd')].map((k) => k.textContent) };
      closeAllSheets(); await sleep(350);
      // typed into the bank: a near repeat, not banked
      location.hash = '#/b'; await sleep(400);
      const nb = S.bars.length;
      GA.bknew(); await sleep(350);
      top().querySelector('input').value = 'keep it movin on!';
      top().querySelector('form').requestSubmit(); await sleep(500);
      out.typedTitle = top()?.querySelector('.sheet-h h2')?.textContent;
      top().querySelector('[data-a="twskip"]').click(); await sleep(400);
      out.typedSkipped = S.bars.length === nb;
      // Settings: shortcuts and storage protection
      location.hash = '#/'; await sleep(300);
      document.querySelector('[data-a="settings"]').click(); await sleep(400);
      out.prot = document.querySelector('#protv')?.textContent;
      const k = document.querySelector('#keys');
      if (k) { k.click(); await sleep(350); out.keysFromSettings = top().querySelector('.sheet-h h2').textContent; }
      closeAllSheets(); await sleep(300);
      return out;
    },
    check(r, assert) {
      assert.equal(r.sameTitle, 'Already in your bank');
      assert.equal(r.sameQuotes, 1, 'the same line: shown once');
      assert.equal(r.afterClose, 0, 'closed: nothing banked');
      assert.equal(r.afterBoth, 1, 'Keep both: banked');
      assert.equal(r.nearTitle, 'Nearly in your bank');
      assert.deepEqual(r.nearQuotes, ['“never stop until the lights”', '“never stop until the light”']);
      assert.deepEqual(r.nearOpts, ['Keep both', 'Just take it out of the song']);
      assert.deepEqual(r.moved, { banked: 1, bars: 2, toast: 'Taken out of the song — it’s in the bank already' });
      assert.equal(r.undone, 3);
      assert.deepEqual(r.newLine, { banked: 2, sheet: false }, 'a new line: no question');
      assert.equal(r.altR, 'rhymes');
      if (r.audio) {
        assert.equal(r.altP, true);
        assert.equal(r.altP2, false);
        assert.equal(r.altH, true, 'Alt+H hears the bar');
      }
      assert.equal(r.help.title, 'Keyboard shortcuts');
      assert.deepEqual(r.help.heads, ['Writing in a step', 'The bar you’re in', 'The song']);
      for (const k of ['Alt+B', 'Alt+T', 'Alt+H', 'Alt+P', 'Alt+R', 'Alt+↑', '?']) assert.ok(r.help.keys.includes(k), k);
      assert.equal(r.typedTitle, 'Nearly in your bank');
      assert.ok(r.typedSkipped);
      assert.match(r.prot, /^(On|Off|Not available)/);
      if (r.keysFromSettings) assert.equal(r.keysFromSettings, 'Keyboard shortcuts');
    },
  },

  {
    name: 'teleprompter: the whole song big with its sections, played once from a count-in, pause, size, mirror, tap a line to start there',
    audio: true,
    async run() {
      const { sleep, menu, until } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      await E2E.songWith('Prompt', [{ type: 'label', text: 'Verse' }, E2E.barRow('I been on the road all night'), E2E.barRow('never stop until the light'), { type: 'label', text: 'Hook' }, E2E.barRow('we ride we ride')], 120);
      const out = {};
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      menu(/^Teleprompter/).click();
      await until(() => document.querySelector('.prm .rh-l.now'), 8000);
      const P = () => document.querySelector('.prm');
      out.open = { secs: [...P().querySelectorAll('.pm-sec')].map((x) => x.textContent), lines: P().querySelectorAll('.rh-l').length, now: !!P().querySelector('.rh-l.now'), playing: FP.audio.state().playing, btn: P().querySelector('#pmplay').textContent };
      const sz = S.settings.promptSize || 34;
      P().querySelector('#pmup').click(); await sleep(100);
      out.bigger = (S.settings.promptSize || 34) - sz;
      P().querySelector('#pmmir').click(); await sleep(100);
      out.mirror = P().classList.contains('mir');
      P().querySelector('#pmmir').click(); await sleep(100);
      P().querySelector('#pmplay').click();
      out.paused = { btn: P().querySelector('#pmplay').textContent, stopped: !!(await until(() => !FP.audio.state().playing, 4000)) };
      // tap the hook's line: it starts there
      const hook = [...P().querySelectorAll('.rh-l')].pop();
      hook.click();
      out.fromHook = !!(await until(() => hook.classList.contains('now'), 8000)) && [...P().querySelectorAll('.rh-l.done')].length === 2;
      P().querySelector('#pmdone').click(); await sleep(300);
      out.closed = !document.querySelector('.prm') && !FP.audio.state().playing;
      out.rehearsed = !!(S.cur.finish && S.cur.finish.rehearsed);
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.open, { secs: ['Verse', 'Hook'], lines: 3, now: true, playing: true, btn: 'Pause' });
      assert.equal(r.bigger, 4);
      assert.ok(r.mirror);
      assert.deepEqual(r.paused, { btn: 'Play', stopped: true });
      assert.ok(r.fromHook, 'a tapped line starts there, the lines before it marked done');
      assert.ok(r.closed);
      assert.ok(r.rehearsed, 'counts as rehearsing');
    },
  },

  {
    name: 'finishing tools: Stuck? on an empty bar, due dates on rows, search everything, stats, timed exports and the PDF options, the tour',
    async run() {
      const { sleep, bars, barRow, menu, until } = E2E;
      const out = { tourCard: !!document.querySelector('.tourc') };
      S.templates = [{ id: 't-z', name: 'Zigzag flow', shape: 'S···S···S···R···', user: true }];
      const f = await E2E.songWith('Hometown', [{ type: 'label', text: 'Verse' }, barRow('I been on the road all night'), barRow('')], 90, { brief: { topic: 'Leaving my hometown', words: ['highway'] } });
      const top = () => [...document.querySelectorAll('.sheet-wrap.open')].pop();
      // Stuck? on the empty bar
      bars()[1].querySelectorAll('.cell')[0].click(); await sleep(400);
      out.stuckChip = !!document.querySelector('.strip [data-a="stuck"]');
      document.querySelector('.strip [data-a="stuck"]').click(); await sleep(400);
      out.stuck = { title: top().querySelector('.sheet-h h2').textContent, heads: [...top().querySelectorAll('.sec-h')].map((h) => h.textContent), items: [...top().querySelectorAll('.menu-i > span')].map((x) => x.textContent) };
      top().querySelector('[data-sw="highway"]').click(); await sleep(400);
      out.stuckPut = barView(S.cur.sheet.filter((x) => x.type === 'bar')[1].cells).text;
      // a due date, from the song's menu
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      menu(/^Due date/).click(); await sleep(300);
      [...top().querySelectorAll('[data-due]')].find((b) => b.textContent === 'Tomorrow').click(); await sleep(300);
      out.due = { set: f.due === addDays(dayKey(), 1), toast: document.querySelector('#toast').textContent };
      // timed exports and the PDF sheet
      const files = [];
      window.download = (name, blob) => files.push({ name, blob });
      window.print = () => {};
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      menu(/^Share & export/).click(); await sleep(300);
      out.exports = [...top().querySelectorAll('.menu-i > span')].map((x) => x.textContent);
      menu(/^Text with timings/).click(); await sleep(500);
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      menu(/^Share & export/).click(); await sleep(300);
      menu(/^Timed lyrics/).click(); await sleep(500);
      out.timed = await files[0].blob.text();
      out.lrc = await files[1].blob.text();
      out.names = files.map((x) => x.name);
      printSheet(f); await sleep(300);
      const nums = top().querySelector('[data-po="nums"]');
      if (!nums.checked) { nums.click(); await sleep(50); }
      top().querySelector('[data-a="pgo"]').click(); await sleep(300);
      out.pdf = { h2: [...document.querySelectorAll('#print h2')].map((h) => h.textContent), nums: [...document.querySelectorAll('#print .pn')].map((x) => x.textContent), meta: document.querySelector('#print .pmeta').textContent };
      document.querySelector('#print')?.remove();
      // home: the row counts down; then late (the exports above finished the song: a done song has no due date, so not done again)
      delete f.finish.exported; await saveNow('files', f);
      location.hash = '#/'; await sleep(500);
      const rowOf = () => [...document.querySelectorAll('.row')].find((x) => /Hometown/.test(x.querySelector('.row-t')?.textContent || ''))?.querySelector('.row-s')?.textContent || '';
      out.rowDue = rowOf();
      f.due = addDays(dayKey(), -2); rerender(); await sleep(300);
      out.rowLate = rowOf();
      // search everything
      const q = document.querySelector('#q');
      const search = async (v) => { q.value = v; q.dispatchEvent(new Event('input', { bubbles: true })); await sleep(400); return [...document.querySelectorAll('#results .sec-h')].map((h) => h.firstChild.textContent.trim()); };
      out.sTpl = await search('zigzag');
      document.querySelector('#results [data-a="tplhit"]').click(); await sleep(300);
      out.tplSheet = { title: top().querySelector('.sheet-h h2').textContent, shape: top().querySelector('.tpl-shape')?.textContent };
      closeAllSheets(); await sleep(300);
      out.sPlace = await search('songs');
      await search('');
      // stats
      location.hash = '#/stats'; await sleep(500);
      out.stats = { title: document.querySelector('.tb-t')?.textContent, tiles: document.querySelectorAll('.st-tile').length, charts: document.querySelectorAll('.stc, .st-none').length, weeks: document.querySelectorAll('#stw .stc-col').length, ref: document.querySelector('#std .stc-ref span')?.textContent, table: document.querySelectorAll('#stw tr').length };
      const col = [...document.querySelectorAll('#stw .stc-col')].pop();
      col.click(); await sleep(50);
      out.stats.cap = document.querySelector('#stw .stc-cap').textContent === col.dataset.cap;
      const after = (re) => [...document.querySelectorAll('.st-h')].find((h) => re.test(h.textContent))?.nextElementSibling;
      out.stats.sounds = after(/Sounds/).querySelectorAll('li').length > 0;
      out.stats.tpl = after(/Templates/).textContent.slice(0, 30);
      // the tour, from Settings
      location.hash = '#/'; await sleep(400);
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      document.querySelector('#retour').click(); await sleep(400);
      const card = () => document.querySelector('.tour-card b')?.textContent;
      out.tour = [card()];
      document.querySelector('.tour-card [data-t="next"]').click();
      await until(() => /Write a bar/.test(card() || ''), 8000);
      out.tour.push(card(), S.cur && S.cur.title, !document.querySelector('.tour-ring').hidden);
      bars()[0].querySelectorAll('.cell')[0].click(); await sleep(250);
      await E2E.type('hello there '); await sleep(300);
      await until(() => /Bank it/.test(card() || ''), 5000);
      out.tour.push(card());
      for (let i = 0; i < 3; i++) { document.querySelector('.tour-card [data-t="next"]').click(); await sleep(250); out.tour.push(card()); }
      document.querySelector('.tour-card [data-t="next"]').click(); await sleep(250);
      out.tourGone = !document.querySelector('.tour') && S.settings.toured === true;
      return out;
    },
    check(r, assert) {
      assert.ok(r.tourCard, 'new here: the tour is offered on the home screen');
      assert.ok(r.stuckChip, 'Stuck? on an empty bar');
      assert.equal(r.stuck.title, 'Stuck on bar 2?');
      assert.ok(r.stuck.heads.includes('End on a rhyme for “night”') && r.stuck.heads.includes('Words from your brief you haven’t used'), r.stuck.heads.join(' | '));
      assert.ok(r.stuck.items.includes('Write into “Zigzag flow”') && r.stuck.items.includes('Freewrite Verse in Flow'), r.stuck.items.join(' | '));
      assert.equal(r.stuckPut, 'highway');
      assert.deepEqual(r.due, { set: true, toast: '“Hometown” due tomorrow' });
      for (const x of ['PDF lyric sheet…', 'Download as text', 'Text with timings', 'Timed lyrics (.lrc)']) assert.ok(r.exports.includes(x), x);
      assert.match(r.timed, /^Hometown\n90 BPM · 2 bars · 0:05\.3\n\n\[Verse\]  0:00\.0\n 0:00\.0  I been on the road all night\n 0:02\.7  highway\n$/, r.timed);
      assert.match(r.lrc, /\[ti:Hometown\]\n\[length:00:05\]\n\[re:LosSoulx FlowPad\]\n\[00:00\.00\]I been on the road all night\n\[00:02\.67\]highway\n\[00:05\.33\]\n/, r.lrc);
      assert.deepEqual(r.names, ['Hometown (timed).txt', 'Hometown.lrc']);
      assert.deepEqual(r.pdf.h2, ['Verse 2 bars']);
      assert.deepEqual(r.pdf.nums, ['1', '2']);
      assert.match(r.pdf.meta, /90 BPM · 2 bars · 0:05/);
      assert.match(r.rowDue, /^due tomorrow · /);
      assert.match(r.rowLate, /^2 days late · /);
      assert.deepEqual(r.sTpl, ['Templates']);
      assert.deepEqual(r.tplSheet, { title: 'Zigzag flow', shape: 'S · · · | S · · · | S · · · | R · · ·' });
      assert.ok(r.sPlace.includes('Projects and folders'), r.sPlace.join(' | '));
      assert.deepEqual(r.stats, { title: 'Stats', tiles: 4, charts: 3, weeks: 12, ref: '2 a week', table: 12, cap: true, sounds: true, tpl: 'Templates on your bars show up' }, 'no template on a bar yet: says how');
      assert.deepEqual(r.tour, ['Welcome to FlowPad', '1 · Write a bar', 'Practice song', true, '2 · Bank it', '3 · Save its rhythm', '4 · Finish it', 'That’s the loop']);
      assert.ok(r.tourGone);
    },
  },

  {
    name: 'vowel sounds: the strip and the Rhymes panel show the sound you rhyme on, near rhymes their own, a Vowels tab of same-vowel words',
    async run() {
      const { sleep, bars, barRow, until } = E2E;
      await E2E.songWith('Vowels', [barRow('I stay up till dawn'), barRow('')]);
      const out = {};
      // on the word "dawn": the strip says its sound
      const cells = bars()[0].querySelectorAll('.cell');
      [...cells].filter((c) => c.textContent.trim()).pop().click(); await sleep(300);
      bars()[1].querySelectorAll('.cell')[0].click(); await sleep(600);
      out.stripHead = (await until(() => document.querySelector('#strip [data-a="rhymes-open"] .vw'), 5000))?.textContent;
      // the Rhymes panel, for dawn
      E2E.dock(/Rhymes/).click(); await sleep(400);
      const q = document.querySelector('#rq'); q.value = 'dawn'; q.dispatchEvent(new Event('input')); await sleep(100);
      document.querySelector('#rf').dispatchEvent(new Event('submit', { cancelable: true }));
      await until(() => !document.querySelector('#rres .loading') || /Nothing/.test(document.querySelector('#rres').textContent), 15000);
      out.tabs = [...document.querySelectorAll('#rk button')].map((b) => b.textContent);
      out.head = document.querySelector('#rres .vw-h')?.textContent;
      out.perfectTags = document.querySelectorAll('#rres .chip .vw').length;
      document.querySelector('#rk [data-k="near"]').click();
      await until(() => document.querySelector('#rres .vw-h') && !document.querySelector('#rres .loading'), 15000); await sleep(200);
      const near = [...document.querySelectorAll('#rres .chip')];
      out.nearTagged = near.length === 0 || near.every((c) => c.querySelector('.vw') || !FP.syl.sound(c.dataset.w));
      document.querySelector('#rk [data-k="vowel"]').click();
      await until(() => document.querySelector('#rres .vw-h') && !document.querySelector('#rres .loading'), 15000); await sleep(200);
      out.vowelHead = document.querySelector('#rres .vw-h')?.textContent;
      out.vowelWords = [...document.querySelectorAll('#rres .chip')].map((c) => c.dataset.w);
      out.talk = out.vowelWords.includes('talk') && out.vowelWords.includes('call');
      out.noPerfect = !out.vowelWords.some((w) => ['yawn', 'gone', 'fawn', 'lawn', 'drawn'].includes(w));
      return out;
    },
    check(r, assert) {
      assert.equal(r.stripHead, 'aw');
      assert.deepEqual(r.tabs, ['Perfect', 'Near', 'Vowels', 'Multis', 'Sounds']);
      assert.equal(r.head, 'dawn · vowel sound aw');
      assert.equal(r.perfectTags, 0, 'perfect rhymes all share it: no tags');
      assert.ok(r.nearTagged, 'near rhymes show their own vowel sound');
      assert.equal(r.vowelHead, 'dawn · vowel sound aw — the same vowels, other consonants');
      assert.ok(r.vowelWords.length >= 3, r.vowelWords.join());
      assert.ok(r.talk, r.vowelWords.join());
      assert.ok(r.noPerfect, 'perfect rhymes stay in Perfect');
    },
  },

  {
    name: 'writing help: syllable target marks bars, stats, the bar’s ⋯ is clear and delete, saved rhythms kept as templates',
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
      // the bar's ⋯: clear it (Undo brings it back) or delete it
      const before = steps(bars()[0]);
      bars()[0].querySelector('[data-a="bar-menu"]').click(); await sleep(300);
      out.barMenu = [...document.querySelectorAll('.menu-i span')].map((x) => x.textContent);
      E2E.menu(/^Clear bar/).click(); await sleep(300);
      out.cleared = steps(bars()[0]).replace(/[·\s]/g, '');
      out.toast = document.querySelector('#toast').textContent;
      E2E.toastAct().click(); await sleep(250);
      out.undone = steps(bars()[0]) === before;
      // rhythms saved before Rhythm went come back as templates: hits as stresses, the last the rhyme
      out.kept = flowsAsTemplates([{ id: 'x', name: 'My flow', steps: [0, 4, 8, 12], n: 16 }]).map((t) => `${t.name}:${t.shape}`);
      return out;
    },
    check(r, assert) {
      assert.equal(r.tiles[0], '6');
      assert.deepEqual(r.sections, ['Verse 1', 'Hook']);
      assert.equal(r.target, '10');
      assert.deepEqual(r.marks.slice(0, 3), ['8 syl −2', '13 syl +3', '10 syl']);
      assert.deepEqual(r.barMenu, ['Clear bar', 'Delete bar']);
      assert.equal(r.cleared, '');
      assert.equal(r.toast, 'Bar clearedUndo');
      assert.ok(r.undone);
      assert.deepEqual(r.kept, ['My flow:S···S···S···R···']);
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
      // a template over a whole section keeps a version first
      S.templates = [{ id: 't-v', name: 'Mine', shape: 'S···S···S···R···', user: true }, ...S.templates];
      document.querySelector('.blk.label').click(); await sleep(300);
      menu(/^Write by template/).click(); await sleep(400);
      document.querySelector('.sheet-wrap.open [data-ti="0"]').click(); await sleep(600);
      closeAllSheets(); await sleep(200);
      out.beforeFlow = (await versions()).some((v) => v.reason === 'Before a template over a section');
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
    name: 'simple UI: New song first, no Flow or beat chip in songs, no recording anywhere',
    async run() {
      const { sleep, menu } = E2E;
      const out = {};
      document.querySelector('[data-a="add"]').click(); await sleep(300);
      out.create = [...document.querySelectorAll('.sheet .menu-i span')].map((x) => x.textContent);
      document.querySelector('.sheet [data-close]').click(); await sleep(300);
      out.rowSub = [...document.querySelectorAll('.list .row-s')].map((x) => x.textContent).find((x) => /folder/.test(x));
      await E2E.openSong(); await sleep(200);
      out.noChips = !document.querySelector('.write-meta [data-a="flow"], .write-meta [data-a="fdef"]');
      E2E.dock(/Beat/).click(); await sleep(400);
      out.beatPanel = document.querySelector('.dk-p.on')?.textContent.trim();
      out.dock = [...document.querySelectorAll('.dockbar .dk .dk-l')].map((x) => x.textContent);
      out.noRec = !document.querySelector('#drec') && !document.querySelector('[data-v="takes"]');
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      out.songMenu = [...document.querySelectorAll('.sheet .menu-i span')].map((x) => x.textContent);
      document.querySelector('.sheet [data-close]').click(); await sleep(300);
      location.hash = '#/'; await sleep(500);
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      out.sections = [...document.querySelectorAll('.sheet .set-sec')].map((x) => x.textContent);
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.create, ['New song', 'Freewrite', 'New project']);
      assert.match(r.rowSub || '', /1 song/);
      assert.equal(r.beatPanel, 'Beat');
      assert.ok(r.noChips, 'no Flow or beat chip by undo / redo');
      assert.deepEqual(r.dock, ['Play', 'Rhymes', 'Beat', 'Bar bank']);
      assert.ok(r.noRec, 'no Rec button, no Takes panel');
      assert.deepEqual(r.songMenu, ['Steps', 'Back into this week', 'Song brief', 'Due date', 'Rehearse the song', 'Teleprompter', 'Share & export…', 'Move to…', 'More…', 'Delete song']);
      assert.deepEqual(r.sections, ['General', 'Writing', 'Sound', 'Your data', 'About']);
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
      menu(/New song/).click(); await sleep(500);
      document.querySelector('#dms [data-shape="blank"]').click(); await sleep(100);
      document.querySelector('[data-a="dmgo"]').click(); await sleep(300);
      document.querySelector('.sheet form').requestSubmit(); await sleep(900);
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
      out.offByDefault = !document.querySelector('.reps');
      S.settings.repsOnHome = true; rerender(); await sleep(300);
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
      // the bar's bank button: move it or copy it (nothing to fill from while the bank's empty)
      bars()[0].querySelector('[data-a="bar-bank"]').click(); await sleep(300);
      out.menuHas = !!menu(/Move to bar bank/) && !!menu(/Copy to bar bank/) && !menu(/^Fill below/);
      menu(/Move to bar bank/).click(); await sleep(400);
      out.moved = { bank: S.bars.length, text: S.bars[0] && S.bars[0].text.toLowerCase(), bars: bars().length, toast: document.querySelector('#toast').textContent };
      E2E.toastAct().click(); await sleep(400);
      out.undone = { bank: S.bars.length, bars: bars().length, first: first() };
      // copy keeps it in the song too, and lights the button; Undo takes it out of the bank
      bars()[0].querySelector('[data-a="bar-bank"]').click(); await sleep(300);
      menu(/Copy to bar bank/).click(); await sleep(400);
      out.copied = { bank: S.bars.length, bars: bars().length, lit: bars()[0].querySelector('[data-a="bar-bank"]').classList.contains('on') };
      E2E.toastAct().click(); await sleep(400);
      out.copyUndone = S.bars.length;
      bars()[0].querySelector('[data-a="bar-bank"]').click(); await sleep(300);
      menu(/Move to bar bank/).click(); await sleep(400);
      // and back in, below the last bar: still in the bank, and not counted again
      const nb = bars().length;
      bars()[nb - 1].querySelector('[data-a="bar-bank"]').click(); await sleep(300); // empty: straight to Fill
      document.querySelector('.sheet [data-a="fall"]').click(); await sleep(300);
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
      assert.ok(r.offByDefault, 'the rule of 100 is off the home screen until you turn it on');
      assert.equal(r.card0, '0 / 100 bars today');
      assert.deepEqual(r.order, ['Recent', 'Your writing', 'Projects']);
      assert.equal(r.grid, 100);
      assert.equal(r.today0, 0, 'bars already there don’t count');
      assert.equal(r.today1, 2, 'two new bars, two reps');
      assert.ok(r.menuHas, 'Move to bar bank, Copy to bar bank; nothing to insert from an empty bank');
      assert.equal(r.copied.bank, 1);
      assert.equal(r.copied.bars, r.undone.bars, 'a copy stays in the song');
      assert.ok(r.copied.lit, 'the bank button lights up for a bar that’s in the bank');
      assert.equal(r.copyUndone, 0);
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
    name: 'workflow: continue where you were, status filter, done by exporting the lyrics, rehearse, bank tags, freewrite setup, bars left today, bank rhymes, harvest fitted, the week',
    audio: true,
    async run() {
      const { sleep, menu } = E2E;
      if (!(await E2E.audioRuns())) return { skipped: 'audio clock does not run here' };
      const out = {};
      const song = S.files.find((f) => f.title === 'Late Night');
      out.cont0 = !!document.querySelector('.cont');
      S.settings.repsOnHome = true;
      // open a song, go back: Continue takes you there
      await E2E.openSong(); await sleep(200);
      location.hash = '#/'; await sleep(400);
      out.cont = document.querySelector('.cont')?.textContent.replace(/\s+/g, ' ').trim();
      document.querySelector('.cont').click(); await sleep(600);
      out.contOpen = location.hash === `#/e/${song.id}`;
      // status: worked out from the steps — every section written, so exporting the lyrics makes it Done
      out.status0 = statusOf(song);
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      menu(/^Share & export/).click(); await sleep(300);
      menu(/^Download as text/).click(); await sleep(700);
      out.status = statusOf(song);
      out.doneToast = document.querySelector('#toast').textContent;
      out.weekDone = weekDone().length;
      // rehearse the first section: the words light up as the beat reaches them
      [...document.querySelectorAll('.blk.label')][0].click(); await sleep(300);
      menu(/^Rehearse/).click(); await sleep(2600);
      out.rehearse = { open: !!document.querySelector('.rehm'), lines: document.querySelectorAll('.rh-l').length, now: !!document.querySelector('.rh-l.now'), lit: document.querySelectorAll('.rh-l.now span.sung, .rh-l.now span.on').length > 0, playing: FP.audio.state().playing };
      document.querySelector('#rhdone').click(); await sleep(300);
      out.rehearseClosed = !document.querySelector('.rehm') && !FP.audio.state().playing;
      location.hash = '#/'; await sleep(400);
      out.pill = [...document.querySelectorAll('#songl .row-t')].map((x) => x.textContent);
      document.querySelector('#stf [data-st="done"]').click(); await sleep(200);
      out.done = document.querySelectorAll('#songl .row').length;
      document.querySelector('#stf [data-st="idea"]').click(); await sleep(200);
      out.ideas = document.querySelector('#songl .empty h3')?.textContent;
      document.querySelector('#stf [data-st="idea"]').click(); await sleep(200);
      // the bank: a bar — tapped, its one sheet: grid, hear, into a song, tags…; tagged, the tag filters
      await bankAdd(SH.spreadCells('city lights glow', 'even'), song);
      location.hash = '#/b'; await sleep(400);
      document.querySelector('#bl .row').click(); await sleep(300);
      out.bankSheet = { grid: !!document.querySelector('.sheet #bkgg .bgrid'), acts: [...document.querySelectorAll('.sheet .sheet-actions .btn')].map((b) => b.textContent.trim()), more: [...document.querySelectorAll('.sheet .bkg-more .menu-i > span')].map((x) => x.textContent) };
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
      write('cold wind blow'); await E2E.until(() => document.querySelector('#fmrhy .fm-bk'), 8000);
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
      assert.equal(r.status0, 'draft');
      assert.equal(r.status, 'done', 'the lyrics exported with every section written: done, by itself');
      assert.match(r.doneToast, /is done ✓/);
      assert.equal(r.weekDone, 1);
      assert.deepEqual(r.rehearse, { open: true, lines: 4, now: true, lit: true, playing: true });
      assert.ok(r.rehearseClosed, 'Done stops the loop');
      assert.deepEqual(r.bankSheet, { grid: true, acts: ['Hear it', 'Into a song'], more: ['Tags', 'Save as template', 'Edit words', 'Copy words', 'Delete'] });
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
      // a new song: + → New song, the shape, the hooks from the bank
      location.hash = '#/'; await sleep(400);
      document.querySelector('.fab[data-a="add"]').click(); await sleep(300);
      menu(/^New song/).click(); await sleep(500);
      out.setup = { title: document.querySelector('.sheet h2')?.textContent, shapes: document.querySelectorAll('#dms [data-shape]').length, hook: !!document.querySelector('#dmhook')?.checked };
      document.querySelector('#dms [data-shape="vhvh"]').click(); await sleep(100);
      out.parts = document.querySelector('#dmp').textContent;
      document.querySelector('[data-a="dmgo"]').click(); await sleep(300);
      document.querySelector('.sheet form input').value = 'Demo';
      document.querySelector('.sheet form').requestSubmit(); await sleep(1000);
      const df = S.files.find((x) => x.id === location.hash.split('/')[2]);
      out.inWeek = inWeek(df);
      const labelAt = (name, k = 1) => df.sheet.map((r, i) => (r.type === 'label' && r.text === name ? i : -1)).filter((i) => i >= 0)[k - 1];
      const sec = (name, k) => { const a = labelAt(name, k); let z = a + 1; while (z < df.sheet.length && df.sheet[z].type !== 'label') z++; return texts(df, a + 1, z); };
      out.demo = { title: df.title, status: df.status, labels: df.sheet.filter((r) => r.type === 'label').map((r) => r.text), bars: df.sheet.filter((r) => r.type === 'bar').length, hook1: sec('Hook', 1), hook2: sec('Hook', 2), verse1: sec('Verse 1').filter(Boolean).length };
      // Verse 1 → Fill… → its empty bars: the unused bars left, rhyming pairs first
      [...document.querySelectorAll('.blk.label')][0].click(); await sleep(300);
      menu(/^Fill…/).click(); await sleep(400);
      out.fillSheet = [...document.querySelectorAll('.sheet .menu-i span')].map((x) => x.textContent);
      document.querySelector('.sheet [data-a="fsec"]').click(); await sleep(500);
      out.filled = sec('Verse 1').filter(Boolean);
      // Insert from bar bank below "…sky" (or "…fly"): the rhyme for it comes first, under Fits here
      const a = labelAt('Verse 1');
      const r2 = df.sheet.findIndex((r, i) => i > a && r.type === 'bar' && /(sky|fly)$/.test(barView(r.cells).text));
      const pair = /sky$/.test(barView(df.sheet[r2].cells).text) ? 'fly' : 'sky';
      const blk = [...document.querySelectorAll('.blk')].find((b) => +b.dataset.r === r2) || document.querySelectorAll('.blk.bar')[r2 - a - 1];
      blk.querySelector('[data-a="bar-bank"]').click(); await sleep(300);
      menu(/^Fill below/).click(); await sleep(300);
      document.querySelector('.sheet [data-a="fall"]').click(); await sleep(400);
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
      assert.deepEqual(r.setup, { title: 'New song', shapes: 5, hook: true });
      assert.equal(r.parts, 'Verse 1 16 · Hook 8 · Verse 2 16 · Hook 8 — 48 bars, about 2:08 at 90 BPM');
      assert.ok(r.inWeek, 'a new song goes into this week');
      assert.deepEqual(r.fillSheet, ['Fill Verse 1’s 16 empty bars', 'Pick from the whole bank…']);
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
      assert.match(r.row || '', /^2 of 7 steps · next: brief · /, 'beat, brief, the hook (linked: one step), the verses, rehearse, export');
    },
  },
  {
    name: 'song workflow: linked hooks, Flow into a section, harvest into a section, the steps, the week card’s next step and Fill…, bank views / order / select, the week',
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
      menu(/^New song/).click(); await sleep(500);
      document.querySelector('#dms [data-shape="vhvh"]').click(); await sleep(100);
      document.querySelector('[data-a="dmgo"]').click(); await sleep(300);
      document.querySelector('.sheet form input').value = 'Demo';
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
      // the steps: beat, brief, each section (hooks first: unlinked now, so two), rehearse, export
      document.querySelector('[data-a="fmenu"]').click(); await sleep(300);
      out.finHint = menu(/^Steps/)?.textContent;
      menu(/^Steps/).click(); await sleep(300);
      out.fin = { steps: [...document.querySelectorAll('.fin .row-t')].map((x) => x.textContent), done: document.querySelectorAll('.fin .row.on').length };
      document.querySelector('[data-fin="export"]').click(); await sleep(500);
      out.exportStep = [...document.querySelectorAll('.sheet-wrap.open .menu-i > span')].map((x) => x.textContent);
      closeAllSheets(); await sleep(200);
      // no recording on a section
      labelEl('Verse 2').click(); await sleep(300);
      out.recItem = !!menu(/^Record this section/);
      closeAllSheets(); await sleep(200);
      // the hooks written (and a brief): home's week card says what's next — Verse 1 — and fills it from the bank
      for (const at of labels().filter((i) => df.sheet[i].text === 'Hook')) for (let i = at + 1; i < df.sheet.length && df.sheet[i].type !== 'label'; i++) if (df.sheet[i].type === 'bar' && !df.sheet[i].cells.some((c) => c.trim())) df.sheet[i].cells = SH.spreadCells('money on my mind', 'even', 16);
      df.brief = { topic: 'The grind' };
      syncSheet(df); await saveNow('files', df);
      location.hash = '#/'; await sleep(500);
      const slot = () => [...document.querySelectorAll('.wks')].find((x) => x.dataset.id === df.id);
      out.next = slot()?.querySelector('.wks-row .grow').textContent.replace(/\s+/g, ' ').trim();
      out.today = { week: document.querySelector('.wk2-n')?.textContent, cont: !!document.querySelector('.cont'), write: slot()?.querySelector('[data-a="snext"]').textContent.trim() };
      slot().querySelector('[data-a="cfill"]').click(); await sleep(1000);
      document.querySelector('.sheet [data-a="fsec"]').click(); await sleep(600);
      out.filled = sec('Verse 1').filter(Boolean).length;
      // one tap from home: the next step — Flow into Verse 1, its empty bars the goal
      location.hash = '#/'; await sleep(500);
      slot().querySelector('[data-a="snext"]').click(); await sleep(1000);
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
      document.querySelector('#bl .row').click(); await sleep(400); // a tap opens its grid sheet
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
      assert.ok(r.menu.includes('Write in Flow') && !r.menu.includes('Record this section') && r.menu.includes('Unlink'), r.menu.join(', '));
      assert.equal(r.unlinked, 0);
      assert.equal(r.flowIntro, 'Into Verse 1:');
      assert.deepEqual(r.verse1, ['pen to the paper every night', 'turning all the dark into light', '']);
      assert.deepEqual(r.verse2, ['pen to the paper every night', 'turning all the dark into light', '']);
      assert.match(r.intoToast, /^2 bars into “Verse 2”, fitted to the beatUndo$/);
      assert.match(r.finHint || '', /Next: Brief · 48 bars · 2:08 at 90 BPM/);
      assert.deepEqual(r.fin, { steps: ['Beat', 'Brief', 'Hook', 'Hook', 'Verse 1', 'Verse 2', 'Rehearse', 'Export'], done: 1 });
      assert.ok(r.exportStep.includes('Copy lyrics') && r.exportStep.includes('PDF lyric sheet…'), `Export is the lyrics: ${r.exportStep}`);
      assert.ok(!r.recItem);
      assert.match(r.next || '', /^Next: Verse 1 · 14 bars to write/);
      assert.equal(r.filled, 4, 'two lines from Flow, two bars from the bank');
      assert.deepEqual(r.today, { week: '0 / 2 songs', cont: false, write: 'Write Verse 1' });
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
      assert.match(r.week || '', /of 48 bars · up \d+ this week/);
    },
  },
  {
    name: 'this week: two songs, each with its next step — a third asks to park one, back into the week, carried over, done by exporting, hook first, the default shape, projects folded',
    async run() {
      const { sleep, until, menu } = E2E;
      const out = {};
      location.hash = '#/'; await sleep(400);
      out.empty = { n: document.querySelector('.wk2-n')?.textContent, slot: document.querySelector('.wks.empty .grow')?.textContent, pick: !!document.querySelector('.wks.empty [data-a="wpick"]') };
      // a draft you've started, into the week
      document.querySelector('.wks.empty [data-a="wpick"]').click(); await sleep(300);
      out.pickList = [...document.querySelectorAll('.sheet .menu-i span')].map((x) => x.textContent);
      menu(/^Late Night/).click(); await sleep(500);
      out.picked = weekState().ids.length;
      // New song from the card: the setup, hook first by default, its length
      document.querySelector('.wks.empty [data-a="demo"]').click(); await sleep(500);
      out.setup = { title: document.querySelector('.sheet h2')?.textContent, shape: document.querySelector('#dms .chip.on')?.textContent, parts: document.querySelector('#dmp').textContent };
      document.querySelector('[data-a="dmgo"]').click(); await sleep(300);
      document.querySelector('.sheet form input').value = 'Song A';
      document.querySelector('.sheet form').requestSubmit(); await sleep(1000);
      const a = S.cur;
      out.stages = songStages(a).map((x) => x.label);
      out.next = stageNext(a).label;
      // a third song: two on the go, so it asks to park one
      location.hash = '#/'; await sleep(400);
      out.slots = [...document.querySelectorAll('.wks:not(.empty) .wks-h b')].map((x) => x.textContent);
      out.freeSlot = !!document.querySelector('.wks.empty');
      document.querySelector('.fab[data-a="add"]').click(); await sleep(300);
      menu(/^New song/).click(); await sleep(400);
      out.park = { title: document.querySelector('.sheet h2')?.textContent, rows: [...document.querySelectorAll('.sheet [data-park] .row-t')].map((x) => x.textContent) };
      document.querySelector('.sheet .btn[data-close]').click(); await sleep(300);
      out.kept = { sheets: document.querySelectorAll('.sheet-wrap.open').length, ids: weekState().ids.length };
      document.querySelector('.fab[data-a="add"]').click(); await sleep(300);
      menu(/^New song/).click(); await sleep(400);
      document.querySelector('.sheet [data-park]').click(); await sleep(500);
      out.afterPark = { setup: document.querySelector('.sheet h2')?.textContent, ids: weekState().ids.map((id) => file(id).title) };
      closeAllSheets(); await sleep(300);
      // ⋯ on the parked one: back into this week — which asks again, the week being full
      const late = S.files.find((f) => f.title === 'Late Night' && !inWeek(f));
      await newDemo({ title: 'Song B', pat: 'p-trap', bpm: 140, shape: demoShape('vhvh'), hook: [] }); await sleep(800);
      location.hash = '#/'; await sleep(400);
      fileMenu(late); await sleep(300);
      out.backItem = !!menu(/^Back into this week/);
      menu(/^Back into this week/).click(); await sleep(400);
      out.askedAgain = document.querySelectorAll('.sheet [data-park]').length;
      closeAllSheets(); await sleep(300);
      // a new week: the unfinished ones carry over
      S.settings.week.start = addDays(weekStart(), -7);
      out.carried = weekState().ids.map((id) => file(id).title);
      out.weekStart = weekState().start === weekStart();
      // done by exporting, every section written: the count goes up and the slot says so
      const b = S.files.find((f) => f.title === 'Song B');
      b.sheet.forEach((r) => { if (r.type === 'bar') r.cells = SH.spreadCells('money on my mind', 'even', 16); });
      syncSheet(b);
      out.bBefore = statusOf(b);
      finishMark(b, 'exported'); await saveNow('files', b);
      out.bAfter = statusOf(b);
      rerender(); await sleep(400);
      out.card = { n: document.querySelector('.wk2-n').textContent, done: [...document.querySelectorAll('.wks.done .row-t')].map((x) => x.textContent), bar: document.querySelector('.wk2 > .reps-bar i').style.width };
      // the slot's next step: Song A's brief, a sheet right there
      const slotA = [...document.querySelectorAll('.wks')].find((x) => x.dataset.id === a.id);
      out.slotA = { next: slotA.querySelector('.wks-row .grow').textContent.replace(/\s+/g, ' ').trim(), verb: slotA.querySelector('[data-a="snext"]').textContent, dots: slotA.querySelectorAll('.wks-dots i').length };
      slotA.querySelector('[data-a="snext"]').click(); await sleep(400);
      out.briefSheet = document.querySelector('.sheet h2')?.textContent;
      closeAllSheets(); await sleep(300);
      // settings: the shape new songs start in
      document.querySelector('[data-a="settings"]').click(); await sleep(300);
      document.querySelector('#shp [data-v="vhvh"]').click(); await sleep(100);
      out.shapeSetting = { saved: S.settings.songShape, sub: document.querySelector('#shps').textContent };
      closeAllSheets(); await sleep(300);
      // projects: folded at the bottom, a tap opens them
      out.projFolded = document.querySelector('#projl')?.hidden;
      document.querySelector('#projt').click(); await sleep(300);
      out.projOpen = !document.querySelector('#projl').hidden && S.settings.projOpen;
      out.lastSec = [...document.querySelectorAll('#home-main .sec-h')].map((h) => h.firstChild.textContent.trim()).pop();
      S.settings.songShape = null; S.settings.projOpen = false;
      return out;
    },
    check(r, assert) {
      assert.deepEqual(r.empty, { n: '0 / 2 songs', slot: 'Your first song', pick: true });
      assert.ok(r.pickList.includes('Late Night'), r.pickList.join(', '));
      assert.equal(r.picked, 1);
      assert.deepEqual(r.setup, { title: 'New song', shape: 'Hook first', parts: r.setup.parts });
      assert.match(r.setup.parts, /^Intro 4 · Hook 8 · Verse 1 16 · Hook 8 · Verse 2 16 · Hook 8 — 60 bars, about \d:\d\d at \d+ BPM$/);
      assert.deepEqual(r.stages, ['Beat', 'Brief', 'Hook', 'Verse 1', 'Verse 2', 'Intro', 'Rehearse', 'Export'], 'hook first, verses next, the intro last');
      assert.equal(r.next, 'Brief');
      assert.deepEqual(r.slots, ['Late Night', 'Song A']);
      assert.ok(!r.freeSlot);
      assert.deepEqual(r.park, { title: 'Two songs on the go', rows: ['Park “Late Night”', 'Park “Song A”'] });
      assert.deepEqual(r.kept, { sheets: 0, ids: 2 }, 'keep going: nothing parked, no new song');
      assert.deepEqual(r.afterPark, { setup: 'New song', ids: ['Song A'] });
      assert.ok(r.backItem);
      assert.equal(r.askedAgain, 2);
      assert.deepEqual(r.carried, ['Song A', 'Song B']);
      assert.ok(r.weekStart);
      assert.deepEqual([r.bBefore, r.bAfter], ['draft', 'done']);
      assert.deepEqual(r.card, { n: '1 / 2 songs', done: ['Song B'], bar: '50%' });
      assert.deepEqual(r.slotA, { next: 'Next: Brief · What it’s about, the mood, the hook, key words', verb: 'Write the brief', dots: 8 });
      assert.equal(r.briefSheet, 'Song brief');
      assert.deepEqual(r.shapeSetting, { saved: 'vhvh', sub: 'Verse 1 16 · Hook 8 · Verse 2 16 · Hook 8' });
      assert.ok(r.projFolded && r.projOpen);
      assert.equal(r.lastSec, 'Projects');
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
      row(/Late Loop/).querySelector('[data-a="btplay"]').click();
      out.playing = !!(await E2E.until(() => row(/Late Loop/).classList.contains('playing'), 8000).catch(() => false));
      row(/Late Loop/).querySelector('[data-a="btplay"]').click();
      out.stopped = !!(await E2E.until(() => !row(/Late Loop/).classList.contains('playing'), 5000).catch(() => false));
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
      menu(/^New song on this beat/).click(); await until(() => document.querySelector('#dmb .chip.on'));
      out.picked = document.querySelector('#dmb .chip.on').textContent;
      document.querySelector('[data-a="dmgo"]').click(); await sleep(300);
      document.querySelector('.sheet form').requestSubmit();
      await until(() => document.body.classList.contains('ed') && document.querySelector('.blk'));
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
    name: 'beats everywhere: a new song on a beat from the library, a random beat to freewrite on',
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
      for (const id of ['bx1', 'bx2']) await FP.db.del('beats', id);
      S.beatsLite = [];
      return out;
    },
    check(r, assert) {
      assert.match(r.demoPick, /^Mid One/);
      assert.equal(r.demoBpm, '92');
      assert.ok(['bx1', 'bx2'].includes(r.random));
    },
  },

  {
    name: 'song brief: the invite on a new song, the sheet, its rhymes first in the strip and panel, a prompt when Flow stalls',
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
      out.panel = { head: document.querySelector('#rres .grp-h')?.textContent, words: [...(document.querySelector('#rres .grp')?.querySelectorAll('.chip') || [])].map((c) => c.textContent) };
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
      assert.match(r.menu, /Song brief.*money · Hungry/);
      assert.equal(r.about, 'money · Hungry · “paper on my mind”');
      assert.equal(r.before, false);
      assert.equal(r.prompt, 'About: money');
      assert.ok(r.hidden, 'typing hides the prompt');
    },
  },

  {
    name: 'bar bank panel: in the dock instead of words, what fits the bar first, tap one in, search, the strip’s Bars',
    async run() {
      const { sleep, bars, barRow, dock, until } = E2E;
      S.bars.length = 0;
      await bankAdd(SH.spreadCells('money on my mind all the time', 'even'), null);
      await bankAdd(SH.spreadCells('city lights glow all night', 'even'), null);
      await E2E.songWith('Panel', [{ type: 'label', text: 'Verse' }, barRow('I been on the road all day'), barRow('')]);
      const out = {};
      bars()[1].querySelectorAll('.cell')[0].click(); await sleep(250);
      dock(/Bar bank/).click(); await sleep(400);
      out.head = document.querySelector('#panel .ph-t')?.textContent;
      out.count = document.querySelector('#bc')?.textContent;
      out.rows = [...document.querySelectorAll('#bkl .row .row-t')].map((x) => x.textContent);
      out.src = document.querySelector('#bkl .src')?.textContent;
      const q = document.querySelector('#bkq'); q.value = 'city'; q.dispatchEvent(new Event('input', { bubbles: true })); await sleep(200);
      out.search = [...document.querySelectorAll('#bkl .row .row-t')].map((x) => x.textContent);
      document.querySelector('#bkl .row[data-a="bkins"]').click(); await sleep(400);
      out.bar2 = barView(S.cur.sheet.filter((x) => x.type === 'bar')[1].cells).text;
      out.toast = document.querySelector('#toast').textContent;
      q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true }));
      dock(/Bar bank/).click(); await sleep(300);
      // the strip: Rhymes ↔ Bars
      bars()[0].querySelectorAll('.cell')[0].click(); await sleep(300);
      if (!/Bars/.test(document.querySelector('[data-a="strip-mode"]').textContent)) document.querySelector('[data-a="strip-mode"]').click();
      await until(() => document.querySelector('#strip .bkc'), 3000);
      out.strip = { mode: document.querySelector('[data-a="strip-mode"]').textContent, chips: [...document.querySelectorAll('#strip .bkc')].map((c) => c.textContent) };
      document.querySelector('[data-a="strip-mode"]').click(); await sleep(200);
      out.noWords = !document.querySelector('#addw, #assoc, #seed');
      return out;
    },
    check(r, assert) {
      assert.equal(r.head, 'Bar bank');
      assert.equal(r.count, '2');
      assert.deepEqual([...r.rows].sort(), ['city lights glow all night', 'money on my mind all the time']);
      assert.match(r.src, /^Tap one to put it into bar 2/);
      assert.deepEqual(r.search, ['city lights glow all night']);
      assert.equal(r.bar2, 'city lights glow all night');
      assert.match(r.toast, /^Bar added from the bank/);
      assert.equal(r.strip.mode, 'Bars');
      assert.deepEqual([...r.strip.chips].sort(), ['city lights glow all night', 'money on my mind all the time']);
      assert.ok(r.noWords, 'no saved words, no associations');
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
      // an empty bar's bank button opens Fill straight away
      empty().querySelector('[data-a="bar-bank"]').click(); await sleep(400);
      out.item = document.querySelector('.sheet-wrap.open .sheet-h h2')?.textContent === 'Fill';
      out.head = document.querySelector('.sheet .sec-h')?.textContent;
      out.list = [...document.querySelectorAll('.sheet [data-fill] .row-t')].map((x) => x.textContent);
      out.why = [...document.querySelectorAll('.sheet [data-fill]')][0].querySelectorAll('.tag.fit').length
        ? [...[...document.querySelectorAll('.sheet [data-fill]')][0].querySelectorAll('.tag.fit')].map((x) => x.textContent) : [];
      closeAllSheets(); await sleep(200);
      // the strip on that bar: the rhyming banked bars, best first
      empty().querySelector('[data-a="bar-go"]').click(); await sleep(900);
      out.strip = [...document.querySelectorAll('#strip .bkc')].map((x) => x.textContent);
      // a written bar's Fill…: no best fits for it, the whole bank to put one below
      [...document.querySelectorAll('.blk.bar')][0].querySelector('[data-a="bar-bank"]').click(); await sleep(300);
      menu(/^Fill below/).click(); await sleep(300);
      out.writtenFill = { fits: document.querySelectorAll('.sheet [data-fill]').length, all: document.querySelector('.sheet [data-a="fall"] small')?.textContent };
      closeAllSheets(); await sleep(200);
      empty().querySelector('[data-a="bar-bank"]').click(); await sleep(400);
      document.querySelector('.sheet [data-fill="0"]').click(); await sleep(400);
      out.after = f.sheet.filter((r) => r.type === 'bar').map((r) => barView(r.cells).text);
      return out;
    },
    check(r, assert) {
      assert.ok(r.item);
      assert.equal(r.head, 'Best fit for bar 2');
      assert.deepEqual(r.writtenFill, { fits: 0, all: 'Below this bar · search, unused only' });
      assert.deepEqual(r.list.slice(0, 2), ['stacking up the bread', 'counting all the cash instead']);
      assert.deepEqual(r.why.slice(0, 1), ['rhymes with “head”']);
      assert.ok(r.why.includes('on your brief: bread'), JSON.stringify(r.why));
      assert.deepEqual(r.strip, ['stacking up the bread', 'counting all the cash instead']);
      assert.deepEqual(r.after, ['I keep the money in my head', 'stacking up the bread']);
    },
  },
];
