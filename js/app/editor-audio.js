/* LosSoulx FlowPad — the editor's audio side: the Beat panel (drum patterns, an imported beat and
 * its structure), the recorder and takes (words into steps, playback in time with the beat), and
 * the transport that plays it all. Editor() hands it the open song as `ed`.
 */
'use strict';

/**
 * Beat files the picker offers. iPhones grey out MP3s for a bare "audio/*", so the types are spelled
 * out — and videos are in, since a beat sometimes comes as one.
 */
const BEAT_TYPES = 'audio/*,audio/mpeg,audio/mp3,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/x-wav,audio/aiff,audio/x-aiff,audio/flac,audio/ogg,video/mp4,video/quicktime,.mp3,.m4a,.aac,.wav,.aif,.aiff,.flac,.ogg,.oga,.opus,.mp4,.m4v,.mov';

function editorAudio(ed) {
  const { f, rows, panel, stripEl, closeBtn, inp, commit, paintAll, blkEl, updateStrip, beatChanged } = ed;
  const activate = (r, k) => ed.activate(r, k);

  // ----- Beat panel: the song beat's step sequencer -----
  const songPat = () => pattern(f.beat.def) || patternsSorted()[0];
  function PBeat() {
    const pat = songPat();
    const tk = trackReady();
    const trackHTML = f.track
      ? `<div class="trackbox">${icon('rhyme')}<div class="grow"><b>${esc(tk ? tk.rec.name : 'Loading your beat…')}</b><span class="tsub">${tk ? [`${tk.rec.bpm} BPM${tk.rec.verified ? ' ✓' : ''}`, beatKey(tk.rec), beatFeel(tk.rec), `${tk.rec.bars}-bar loop`, f.bpm !== tk.rec.bpm ? `playing at ${f.bpm}` : ''].filter(Boolean).map(esc).join(' · ') : ''}</span>${tk && tempoCheck(tk.rec) ? '<button class="tg warn" data-a="tcheck">Check tempo</button>' : ''}</div><label class="mini"><span>Drums</span><input type="checkbox" class="switch" id="tdrums" ${f.track.drums ? 'checked' : ''} aria-label="Play the drum patterns over the beat"></label><button class="icon-btn muted" data-a="tmenu" aria-label="Beat options">${icon('more')}</button></div>`
      : `<button class="btn block" data-a="timport">${icon('upload', 'sm')}Import your beat (MP3, WAV…)</button>`;
    const named = tk && partsOf(tk).some((x) => x.name);
    const structHTML = !tk ? '' : timelineHTML(tk) + (named
      ? `<div class="struct-act"><button class="chip sm" data-a="sedit">${icon('edit', 'sm')}Edit as a list</button><button class="chip sm" data-a="slayout">${icon('project', 'sm')}Lay out song to match</button></div>`
      : '') + drumsHTML(tk);
    panel.innerHTML = `<div class="ph"><div class="chips scroll grow">${patternsSorted().map((p) => `<button class="chip sm ${p.id === pat.id ? 'on' : ''}" data-a="bpick" data-id="${p.id}">${esc(p.name)}</button>`).join('')}<button class="chip sm ghost" data-a="bnew">${icon('plus', 'sm')}New</button></div><button class="icon-btn muted" data-a="bmore" aria-label="Pattern options">${icon('more')}</button>${closeBtn}</div>
      ${trackHTML}${structHTML}<input type="file" id="tfile" accept="${BEAT_TYPES}" hidden>
      <div class="seq" id="seq">${[0, 1].map((h) => `<div class="half">${TRACKS.map((t) => `<div class="trk"><span class="tl">${t.name}</span>${range(8).map((j) => { const k = h * 8 + j; const on = !!pat.steps[t.id][k]; return `<button class="st ${on ? 'on' : ''} ${k % 4 === 0 ? 'b' : ''}" data-a="step" data-t="${t.id}" data-k="${k}" aria-label="${t.name} step ${k + 1}" aria-pressed="${on}"></button>`; }).join('')}</div>`).join('')}</div>`).join('')}</div>
      <div class="beat-ctl">${bpmCtl(f.bpm)}
        <label class="mini"><span>Swing</span><input type="range" class="range" id="swing" min="0" max="40" value="${Math.round(f.swing * 100)}"></label>
        <label class="mini"><span>Click</span><input type="checkbox" class="switch" id="bclick" ${T.click ? 'checked' : ''}></label>
        <label class="mini" title="Every syllable as a blip over the beat — hear your cadence"><span>Words</span><input type="checkbox" class="switch" id="bwords" ${S.settings.hearWords ? 'checked' : ''}></label>
      </div>
      <div class="beat-ctl click-ctl"><button class="btn sm" id="btap">${icon('metro', 'sm')}Tap tempo</button>
        <label class="mini"><span>Accent</span><input type="checkbox" class="switch" id="bacc" ${S.settings.accent ? 'checked' : ''}></label>
        <div class="seg" id="bts" title="The click's time signature, when it plays without the drums">${['2/4', '3/4', '4/4', '6/8'].map((x) => `<button data-ts="${x}" class="${x === S.settings.timeSig ? 'on' : ''}">${x}</button>`).join('')}</div>
      </div>
      <p class="hint">The highlighted pattern is the song beat${pat.bpm ? ` (sits around ${pat.bpm} BPM)` : ''}. Tap a bar's beat label on the sheet to give it its own pattern.</p>`;
    $('#swing').addEventListener('input', (e) => { f.swing = e.target.value / 100; if (T.drums) audio.update({ swing: f.swing }); saveSoon('files', f); });
    $('#bclick').addEventListener('change', (e) => { T.click = e.target.checked; syncTransport(); });
    $('#bwords').addEventListener('change', (e) => { S.settings.hearWords = e.target.checked; saveSettings(); });
    // the click (it used to have a sheet of its own): accent, time signature, tap tempo
    $('#bacc').addEventListener('change', (e) => { S.settings.accent = e.target.checked; saveSettings(); audio.update({ accent: e.target.checked }); });
    $('#bts').addEventListener('click', (e) => {
      const b = e.target.closest('[data-ts]');
      if (!b) return;
      S.settings.timeSig = b.dataset.ts;
      saveSettings();
      $$('#bts button').forEach((x) => x.classList.toggle('on', x === b));
      if (T.click && !T.drums) syncTransport(true);
    });
    let taps = [];
    $('#btap').addEventListener('click', () => {
      const now = performance.now();
      if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
      taps.push(now);
      taps = taps.slice(-5);
      if (taps.length >= 2) { const gaps = taps.slice(1).map((t, i) => t - taps[i]); setBpm(60000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)); }
    });
    $('#tfile').addEventListener('change', (e) => { const fl = e.target.files[0]; e.target.value = ''; if (fl) importBeat(fl); });
    const td = $('#tdrums');
    if (td) td.addEventListener('change', () => { f.track.drums = td.checked; saveSoon('files', f); paintAll(); if (T.drums) syncTransport(true); });
    if (tk) { bindTimeline(tk); showSel(); }
  }

  // ---------------- the beat's timeline: you mark its sections, by ear and by eye ----------------
  // Play it and tap Mark where it changes, or drag across bars and name them. Its outline, a line
  // every 4 bars and lanes showing where the kick, snare and hats play help you see the changes.
  let sel = null, looping = false, firstBar = 0, headBar = -1; // sel: { from, to } in the beat's bars (to: null = just where to start)
  // zoom: how many times wider than the panel the timeline is (pinch, Ctrl+wheel or − / +), and where it's scrolled to
  let tlZoom = 1, tlScroll = 0;
  const maxZoom = (tk) => Math.max(1, tk.rec.bars / 4); // in close: 4 bars across
  /** Bar numbers along the bottom, as often as there's room for at this zoom. */
  function ticksHTML(N) {
    const step = [1, 2, 4, 8, 16, 32].find((s) => N / tlZoom / s <= 8) || 64;
    const out = [];
    for (let b = 0; b < N; b += step) out.push(`<span style="left:${(b / N) * 100}%">${b + 1}</span>`);
    return out.join('');
  }
  const NAMES = ['Intro', 'Verse', 'Hook', 'Bridge', 'Break', 'Outro'];
  /** The beat cut into its marked sections, covering it end to end: [{ name ('' = not named yet), from, to }]. */
  function partsOf(tk) {
    const N = tk.rec.bars, out = [];
    let a = 0;
    for (const x of tk.rec.sections || []) { if (a >= N) break; const to = Math.min(N, a + x.bars); out.push({ name: x.name || '', from: a, to }); a = to; }
    if (a < N) out.push({ name: '', from: a, to: N });
    return out;
  }
  function saveParts(tk, parts) {
    const kept = parts.filter((x) => x.to > x.from);
    tk.rec.sections = kept.length === 1 && !kept[0].name ? null : kept.map((x) => ({ name: x.name, bars: x.to - x.from }));
    db.put('beats', tk.rec);
    // the cuts you kept, against the ones suggested: how good the suggestions are, and how far off
    const cutsKept = kept.slice(1).map((x) => x.from);
    if (tk.rec.cuts && cutsKept.length) logBeat('cuts', tk.rec.id, FP.beatscan.cutScore(tk.rec.cuts, cutsKept));
  }
  /** Suggested cuts not already marked. */
  const openCuts = (tk) => { const at = new Set(partsOf(tk).map((x) => x.from)); return shownCutsNow(tk.rec).filter((b) => !at.has(b)); };
  /** Cut the section that `bar` falls inside, at that bar (the new half not named yet). */
  const splitAt = (parts, bar) => {
    const i = parts.findIndex((x) => bar > x.from && bar < x.to);
    if (i < 0) return parts;
    const x = parts[i];
    return [...parts.slice(0, i), { ...x, to: bar }, { name: '', from: bar, to: x.to }, ...parts.slice(i + 1)];
  };
  const partLabel = (x) => x.name || `Bars ${x.from + 1}–${x.to}`;

  function timelineHTML(tk) {
    const N = tk.rec.bars, wave = tk.rec.wave, parts = partsOf(tk), hits = tk.rec.hits;
    const grid = [];
    tlZoom = Math.min(tlZoom, maxZoom(tk));
    for (let b = 4; b < N; b += 4) grid.push(`<b class="g${b % 16 === 0 ? ' g16' : b % 8 === 0 ? ' g8' : ''}" style="left:${(b / N) * 100}%"></b>`);
    // where each drum plays: one cell a bar, stronger the more it hits
    const lane = (k, full) => hits ? `<div class="tl-lane" data-k="${k}"><span class="tl">${{ kick: 'K', snare: 'S', hat: 'H' }[k]}</span><div>${range(N).map((b) => { const n = [...((hits[b] || {})[k] || '')].filter((c) => c === '1').length; return `<i style="opacity:${n ? Math.min(1, 0.25 + (0.75 * n) / full) : 0}"></i>`; }).join('')}</div></div>` : '';
    return `<div class="tl" id="tl"><div class="tl-scroll" id="tlsc"><div class="tl-in" id="tlin" style="width:${tlZoom * 100}%">
      ${openCuts(tk).length ? `<div class="tl-cuts" aria-label="Where the beat seems to change">${openCuts(tk).map((b) => `<button class="tl-cut" data-a="tlcut" data-b="${b}" style="left:${(b / N) * 100}%" aria-label="Cut at bar ${b + 1}" title="The beat seems to change at bar ${b + 1} — tap to cut here"></button>`).join('')}</div>` : ''}
      <div class="struct" id="struct" role="group" aria-label="The beat's sections">${parts.map((x, i) => `<button class="sseg${x.name ? '' : ' blank'}" data-a="tlsec" data-i="${i}" data-kind="${secKind(x.name)}" style="flex:${x.to - x.from}" title="${esc(partLabel(x))} · ${plural(x.to - x.from, 'bar')}"><b>${esc(x.name || '—')}</b><span>${x.to - x.from}</span></button>`).join('')}</div>
      <div class="tl-wave" id="tlw" aria-label="The beat, bar by bar: tap to start there, drag across bars to choose them">${wave ? wave.slice(0, N * 4).map((v) => `<i style="height:${Math.round(10 + v * 90)}%"></i>`).join('') : '<span class="tl-wait">Reading the beat…</span>'}${grid.join('')}${openCuts(tk).map((b) => `<b class="sg" style="left:${(b / N) * 100}%"></b>`).join('')}<div class="tl-sel" id="tlsel" hidden></div><div class="tl-head" id="tlhead" hidden></div></div>
      ${lane('kick', 4)}${lane('snare', 2)}${lane('hat', 8)}
      <div class="tl-ticks" id="tlticks">${ticksHTML(N)}</div>
    </div></div>
      <div class="tl-zoom"><span class="tl-zv" id="tlzv"></span><button class="icon-btn muted" data-a="tlzoom" data-z="0.5" id="tlzout" aria-label="Zoom out">${icon('minus', 'sm')}</button><button class="icon-btn muted" data-a="tlzoom" data-z="2" id="tlzin" aria-label="Zoom in">${icon('plus', 'sm')}</button></div>
    </div>
    <div class="tl-bar"><span class="tl-cap" id="tlcap"></span><span class="grow"></span><button class="icon-btn muted" data-a="tlclear" id="tlclear" aria-label="Clear the choice" hidden>${icon('x')}</button>${tk.rec.feat ? `<button class="chip sm" data-a="tltpl" title="Lay a song shape over the beat, snapped to where it changes">${icon('project', 'sm')}Template</button>` : ''}<button class="chip sm" data-a="tlmark" id="tlmark" title="Cut a section where the beat changes">${icon('plus', 'sm')}Mark</button><button class="chip sm" data-a="tlloop" id="tlloop" aria-pressed="false">${icon('loop', 'sm')}Loop</button><button class="chip sm on" data-a="tlplay" id="tlplay">${icon(T.drums ? 'stop' : 'play', 'sm')}${T.drums ? 'Stop' : 'Play'}</button></div>
    <div class="tl-name" id="tlname" hidden><span class="tl-q">Name it</span>${NAMES.map((n) => `<button class="chip sm" data-a="tlname" data-n="${n}">${n}</button>`).join('')}<button class="chip sm ghost" data-a="tlname" data-n="">Other…</button><button class="chip sm ghost" data-a="tlmerge" id="tlmerge">Join to the one before</button></div>
    ${parts.length === 1 && !parts[0].name ? `<p class="src tl-tip">${openCuts(tk).length ? 'The marks above the outline are where the beat seems to change — tap one to cut there, or pick a <b>Template</b>. ' : ''}Play it and tap <b>Mark</b> each time the beat changes — or drag across bars and name them. The outline and the drum lanes show where things drop in and out.</p>` : ''}`;
  }
  /** Zoom the timeline to z (1 = the whole beat across), keeping the bar under clientX `at` (or the middle) where it is. */
  function zoomTo(z, at) {
    const tk = trackReady(), sc = $('#tlsc'), inn = $('#tlin');
    if (!tk || !sc) return;
    z = clamp(z, 1, maxZoom(tk));
    const r = sc.getBoundingClientRect(), x = at == null ? r.width / 2 : clamp(at - r.left, 0, r.width);
    const frac = (sc.scrollLeft + x) / inn.offsetWidth;
    tlZoom = z;
    inn.style.width = `${z * 100}%`;
    sc.scrollLeft = frac * inn.offsetWidth - x;
    $('#tlticks').innerHTML = ticksHTML(tk.rec.bars);
    showZoom();
  }
  /** What's in view, and which zoom buttons apply. */
  function showZoom() {
    const tk = trackReady(), sc = $('#tlsc'), inn = $('#tlin'), zv = $('#tlzv');
    if (!tk || !sc || !zv) return;
    tlScroll = sc.scrollLeft;
    const N = tk.rec.bars, a = Math.floor((sc.scrollLeft / inn.offsetWidth) * N), z = Math.min(N, Math.ceil(((sc.scrollLeft + sc.clientWidth) / inn.offsetWidth) * N - 0.01));
    zv.textContent = tlZoom <= 1 ? 'Whole beat · pinch to zoom' : `Bars ${a + 1}–${z} of ${N}`;
    $('#tlzout').disabled = tlZoom <= 1;
    $('#tlzin').disabled = tlZoom >= maxZoom(tk);
  }
  VA.tlzoom = (el) => zoomTo(tlZoom * +el.dataset.z);
  /** Drag across the timeline to choose bars; tap it to choose where to start; pinch to zoom. */
  function bindTimeline(tk) {
    const w = $('#tlw'), sc = $('#tlsc');
    if (!w) return;
    sc.scrollLeft = tlScroll;
    showZoom();
    sc.addEventListener('scroll', showZoom, { passive: true });
    let down = null;
    // two fingers: zoom around the point between them
    const pts = new Map();
    let pinch = null;
    sc.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      pts.set(e.pointerId, e.clientX);
      if (pts.size === 2) {
        if (down && down.moved) setSel(down.before); // the first finger wasn't choosing bars after all
        down = null;
        const [a, b] = [...pts.values()];
        pinch = { d: Math.max(20, Math.abs(a - b)), z: tlZoom };
      }
    });
    sc.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, e.clientX);
      if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; zoomTo((pinch.z * Math.max(20, Math.abs(a - b))) / pinch.d, (a + b) / 2); }
    });
    ['pointerup', 'pointercancel'].forEach((t) => sc.addEventListener(t, (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; }));
    // a trackpad pinch, or Ctrl+wheel
    sc.addEventListener('wheel', (e) => { if (!e.ctrlKey) return; e.preventDefault(); zoomTo(tlZoom * Math.exp(-e.deltaY * 0.01), e.clientX); }, { passive: false });
    const barAt = (x) => { const r = w.getBoundingClientRect(); return clamp(Math.floor(((x - r.left) / r.width) * tk.rec.bars), 0, tk.rec.bars - 1); };
    w.addEventListener('pointerdown', (e) => {
      if (pts.size) return; // a second finger: a pinch
      down = { x: e.clientX, b: barAt(e.clientX), moved: false, before: sel };
      try { w.setPointerCapture(e.pointerId); } catch (x) { /* keeps working without it */ }
    });
    w.addEventListener('pointermove', (e) => {
      if (!down) return;
      if (Math.abs(e.clientX - down.x) > 6) down.moved = true;
      if (!down.moved) return;
      // zoomed in: dragging to an edge scrolls on
      const r = sc.getBoundingClientRect(), edge = e.clientX < r.left + 28 ? -1 : e.clientX > r.right - 28 ? 1 : 0;
      if (edge && tlZoom > 1) sc.scrollLeft += edge * 12;
      const b = barAt(e.clientX);
      setSel({ from: Math.min(down.b, b), to: Math.max(down.b, b) + 1 });
    });
    w.addEventListener('pointerup', (e) => {
      if (!down) return;
      if (!down.moved) setSel({ from: barAt(e.clientX), to: null });
      down = null;
    });
    w.addEventListener('pointercancel', () => { down = null; });
  }
  function setSel(x) {
    sel = x;
    if (!sel || sel.to == null) looping = false;
    showSel();
    if (T.drums) syncTransport(true); // playing: carry on from the new choice
  }
  /** The choice on the timeline, in words, and the buttons that go with it. */
  function showSel() {
    const tk = trackReady(), box = $('#tlsel'), cap = $('#tlcap');
    if (!tk || !box) return;
    const N = tk.rec.bars, parts = partsOf(tk);
    box.hidden = !sel;
    if (sel) {
      box.style.left = `${(sel.from / N) * 100}%`;
      box.style.width = sel.to == null ? '2px' : `${((sel.to - sel.from) / N) * 100}%`;
      box.classList.toggle('point', sel.to == null);
      box.classList.toggle('looping', looping);
    }
    const pi = sel && sel.to != null ? parts.findIndex((x) => x.from === sel.from && x.to === sel.to) : -1;
    cap.textContent = !sel ? 'Tap the beat to start there, or drag across bars'
      : sel.to == null ? `From bar ${sel.from + 1}`
        : `${pi >= 0 && parts[pi].name ? `${parts[pi].name} · ` : ''}bars ${sel.from + 1}–${sel.to}`;
    const lp = $('#tlloop');
    lp.disabled = !sel || sel.to == null;
    lp.classList.toggle('on', looping);
    lp.setAttribute('aria-pressed', String(looping));
    $('#tlclear').hidden = !sel;
    // naming: for a stretch of bars or a section; joining: for a section after the first
    $('#tlname').hidden = !sel || sel.to == null;
    $('#tlmerge').hidden = pi < 1;
    $$('#struct .sseg').forEach((b, i) => b.classList.toggle('picked', i === pi));
    updateTransportUI();
  }
  VA.tlsec = (el) => {
    const tk = trackReady();
    if (!tk) return;
    const x = partsOf(tk)[+el.dataset.i];
    if (!x) return;
    setSel({ from: x.from, to: x.to });
    // and on the sheet, if the song's laid out to match
    const ri = barLines(f)[x.from], b = ri != null && blkEl(ri);
    if (b) b.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  /** Mark: cut a section where the beat changes — at the bar that's playing, or the one you tapped. */
  VA.tlmark = () => {
    const tk = trackReady();
    if (!tk) return;
    const bar = T.drums && headBar >= 0 ? headBar : sel ? sel.from : -1;
    if (bar <= 0) { toast(T.drums ? 'That’s the very start — tap Mark where the beat changes' : 'Play the beat and tap Mark each time it changes'); return; }
    const parts = partsOf(tk), next = splitAt(parts, bar);
    if (next === parts) { toast(`There’s already a mark at bar ${bar + 1}`); return; }
    saveParts(tk, next);
    buzz(10);
    toast(`Marked bar ${bar + 1}`, { label: 'Undo', fn: () => { saveParts(tk, parts); PBeat(); } });
    PBeat();
  };
  /** Name the chosen bars (or section): they become one section. */
  VA.tlname = async (el) => {
    const tk = trackReady();
    if (!tk || !sel || sel.to == null) return;
    let name = el.dataset.n;
    if (!name) { name = await ask({ title: 'Name this section', placeholder: 'Pre-hook, Drop, Verse 2…', ok: 'Name it' }); if (!name) return; }
    const before = partsOf(tk), cut0 = splitAt(splitAt(before, sel.from), sel.to);
    const next = [...cut0.filter((x) => x.to <= sel.from), { name, from: sel.from, to: sel.to }, ...cut0.filter((x) => x.from >= sel.to)];
    saveParts(tk, next);
    toast(`Bars ${sel.from + 1}–${sel.to}: ${name}`, { label: 'Undo', fn: () => { saveParts(tk, before); PBeat(); } });
    PBeat();
    offerLookAlikes(tk, { name, from: sel.from, to: sel.to });
  };
  /**
   * After naming a part: the other stretches that sound like it — unnamed parts you've cut, or the
   * stretches between suggested cuts — named the same in one tap.
   */
  function offerLookAlikes(tk, p) {
    if (!tk.rec.feat) return;
    const parts = partsOf(tk), named = parts.filter((x) => x.name);
    let segs = parts.filter((x) => !x.name);
    if (parts.length < 3) {
      const cs = [0, ...shownCutsNow(tk.rec), tk.rec.bars];
      segs = cs.slice(0, -1).map((a, i) => ({ from: a, to: cs[i + 1] })).filter((x) => x.to > x.from && !named.some((n) => x.from < n.to && x.to > n.from));
    }
    const like = FP.beatscan.lookAlikes({ feat: tk.rec.feat, hits: tk.rec.hits }, p, [p, ...segs]);
    if (!like.length) return;
    const sh = sheet({
      title: `Sounds like ${p.name} again`,
      html: `<p class="msg">${like.map((x) => `Bars ${x.from + 1}–${x.to}`).join(', ')} — name ${like.length === 1 ? 'it' : 'them'} ${esc(p.name)} too?</p>
        <div class="sheet-actions"><button class="btn" data-close>No</button><button class="btn primary" data-a="lkyes">Name ${like.length === 1 ? 'it' : 'them'} ${esc(p.name)}</button></div>`,
      actions: {
        lkyes: () => {
          sh.close();
          const before = partsOf(tk);
          let cur = before;
          for (const x of like) {
            cur = splitAt(splitAt(cur, x.from), x.to);
            cur = [...cur.filter((y) => y.to <= x.from), { name: p.name, from: x.from, to: x.to }, ...cur.filter((y) => y.from >= x.to)];
          }
          saveParts(tk, cur);
          toast(`${plural(like.length, 'more part')}: ${p.name}`, { label: 'Undo', fn: () => { saveParts(tk, before); PBeat(); } });
          PBeat();
        },
      },
    });
  }
  /** Take a suggested cut. */
  VA.tlcut = (el) => {
    const tk = trackReady();
    if (!tk) return;
    const parts = partsOf(tk), next = splitAt(parts, +el.dataset.b);
    if (next === parts) return;
    saveParts(tk, next);
    buzz(10);
    toast(`Cut at bar ${+el.dataset.b + 1}`, { label: 'Undo', fn: () => { saveParts(tk, parts); PBeat(); } });
    PBeat();
  };
  /** A song shape over the beat, each change snapped to where the beat changes. */
  VA.tltpl = () => {
    const tk = trackReady();
    if (!tk) return;
    const cs = shownCutsNow(tk.rec).map((bar) => ({ bar }));
    sheet({
      title: 'Lay a template over the beat',
      items: FP.beatscan.TEMPLATES.map((t) => {
        const secs = FP.beatscan.fitTemplate(t.parts, cs, tk.rec.bars);
        return {
          label: t.name, icon: 'project', hint: secs.map((x) => `${x.name} ${x.bars}`).join(' · '),
          onClick: () => {
            const before = partsOf(tk);
            let a = 0;
            saveParts(tk, secs.map((x) => { const y = { name: x.name, from: a, to: a + x.bars }; a += x.bars; return y; }));
            toast('Template laid over the beat — drag or Mark to adjust', { label: 'Undo', fn: () => { saveParts(tk, before); PBeat(); } });
            PBeat();
          },
        };
      }),
    });
  };
  /** Join the chosen section to the one before it (it takes that one's name). */
  VA.tlmerge = () => {
    const tk = trackReady();
    if (!tk || !sel) return;
    const parts = partsOf(tk), i = parts.findIndex((x) => x.from === sel.from && x.to === sel.to);
    if (i < 1) return;
    const prev = parts[i - 1], next = [...parts.slice(0, i - 1), { ...prev, name: prev.name || parts[i].name, to: parts[i].to }, ...parts.slice(i + 1)];
    saveParts(tk, next);
    sel = { from: prev.from, to: parts[i].to };
    toast('Joined', { label: 'Undo', fn: () => { saveParts(tk, parts); PBeat(); } });
    PBeat();
  };
  VA.tlloop = () => { if (!sel || sel.to == null) return; looping = !looping; showSel(); if (T.drums) syncTransport(true); };
  VA.tlclear = () => setSel(null);
  VA.tlplay = () => { stopPlayer(); T.drums = !T.drums; autoDrums = false; syncTransport(true); };
  /** The playhead on the timeline: bar b, step k of the beat (and the bar Mark would cut at). */
  function moveHead(b, k) {
    const tk = trackReady(), h = $('#tlhead');
    if (!tk) return;
    headBar = Math.round((b % tk.rec.bars) + k / 16) % tk.rec.bars; // a tap late in a bar means the next one
    if (!h) return;
    h.hidden = false;
    const at = ((b % tk.rec.bars) + k / 16) / tk.rec.bars;
    h.style.left = `${at * 100}%`;
    // zoomed in: the view turns the page when the playhead runs off it
    const sc = $('#tlsc'), inn = $('#tlin');
    if (sc && tlZoom > 1 && k === 0) {
      const x = at * inn.offsetWidth;
      if (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth - 8) sc.scrollLeft = x - sc.clientWidth * 0.1;
    }
  }

  // ---------------- the beat's own drums: on the sheet, and as a pattern to keep ----------------
  const parsed = new Map();
  /** The drums of the beat under sheet bar n (0-based), as steps per drum — or null. */
  function hitsFor(n) {
    const tk = trackReady(), h = tk && tk.rec.hits;
    if (!h || !h.length) return null;
    const i = n % tk.rec.bars, key = `${tk.rec.id}:${i}`;
    if (!parsed.has(key)) { const x = h[i] || {}; const arr = (s) => Array.from(s || '', Number); parsed.set(key, { kick: arr(x.kick), snare: arr(x.snare), hat: arr(x.hat), clap: [], open: [] }); }
    return parsed.get(key);
  }
  /** Read the beat (drums, outline, key, cuts…) in the worker — once, or again when its timing moved. */
  async function readBeat(tk, redo = false) {
    if (!tk || tk.reading || (!redo && (tk.rec.av || 0) >= ANALYSIS_V && tk.rec.hits && tk.rec.wave)) return;
    tk.reading = true;
    try {
      await analyseBeat(tk.rec, tk.buf, { redo });
      parsed.clear();
      if (!ed.gone) { paintAll(); if (S.panel === 'beat') PBeat(); }
    } catch (e) { console.error(e); } finally { tk.reading = false; }
  }
  /**
   * The beat's typical pattern over bars [a, z): for each drum, the steps it hits at least half as
   * often as its most usual step (and in 15% of the bars) — a kick that moves from bar to bar, as
   * phonk's does, still shows where it mostly lands.
   */
  const fixKey = (a, z) => (a === 0 && z === trackReady().rec.bars ? 'all' : `${a}-${z}`);
  /** As read — or as you fixed it (tap a step in "Drums in this beat"). */
  function typical(tk, a, z) {
    const fx = tk.rec.drumFix && tk.rec.drumFix[fixKey(a, z)];
    return fx ? { kick: [...fx.kick], snare: [...fx.snare], hat: [...fx.hat] } : typicalOf(tk.rec.hits, a, z);
  }
  let drumsPick = -1; // -1: the whole beat; else a section
  function drumsHTML(tk) {
    if (!tk.rec.hits) return '';
    const secs = tk.rec.sections || [], pick = drumsPick >= 0 ? secs[drumsPick] : null;
    const from = pick ? secs.slice(0, drumsPick).reduce((t, s) => t + s.bars, 0) : 0;
    const to = pick ? from + pick.bars : tk.rec.bars, p = typical(tk, from, to), fixed = !!(tk.rec.drumFix && tk.rec.drumFix[fixKey(from, to)]);
    const row = (k, l) => `<div class="xd-row"><span class="tl">${l}</span>${p[k].map((v, s) => `<button class="xd-s${v ? ' on' : ''}${s % 4 === 0 ? ' b' : ''}" data-a="xdfix" data-k="${k}" data-s="${s}" aria-label="${l} step ${s + 1}" aria-pressed="${!!v}"></button>`).join('')}</div>`;
    return `<div class="xd"><div class="xd-h"><b>Drums in this beat</b>${secs.length ? `<div class="chips scroll" id="xdsec"><button class="chip sm ${drumsPick < 0 ? 'on' : ''}" data-a="xdpick" data-i="-1">Whole beat</button>${secs.map((x, i) => `<button class="chip sm ${drumsPick === i ? 'on' : ''}" data-a="xdpick" data-i="${i}">${esc(x.name || `Part ${i + 1}`)}</button>`).join('')}</div>` : ''}</div>
      <div class="xd-grid">${row('kick', 'Kick')}${row('snare', 'Snare')}${row('hat', 'Hats')}</div>
      <p class="src">Heard in the beat — and shown under every bar of the sheet. Wrong? Tap a step to fix it${fixed ? ' (<button class="link" data-a="xdreset">back to as heard</button>)' : ''}. Save it to play it, change it, or use it on other songs.</p>
      <button class="btn block" data-a="xdsave">${icon('drum', 'sm')}Save as a drum pattern</button></div>`;
  }
  VA.xdpick = (el) => { drumsPick = +el.dataset.i; PBeat(); };
  const drumsRange = (tk) => { const secs = tk.rec.sections || [], s = drumsPick >= 0 ? secs[drumsPick] : null, a = s ? secs.slice(0, drumsPick).reduce((t, x) => t + x.bars, 0) : 0; return [a, s ? a + s.bars : tk.rec.bars]; };
  /** Fix a step of the beat's usual pattern: kept, and scored against what was read. */
  VA.xdfix = (el) => {
    const tk = trackReady();
    if (!tk || !tk.rec.hits) return;
    const [a, z] = drumsRange(tk), key = fixKey(a, z), p = typical(tk, a, z);
    p[el.dataset.k][+el.dataset.s] = p[el.dataset.k][+el.dataset.s] ? 0 : 1;
    tk.rec.drumFix = { ...(tk.rec.drumFix || {}), [key]: p };
    db.put('beats', tk.rec);
    beatLite(tk.rec);
    logBeat('drums', `${tk.rec.id}:${key}`, FP.beatscan.drumScore(typicalOf(tk.rec.hits, a, z), p));
    if (p[el.dataset.k][+el.dataset.s]) audio.hit(el.dataset.k);
    PBeat();
  };
  VA.xdreset = () => {
    const tk = trackReady();
    if (!tk || !tk.rec.drumFix) return;
    const [a, z] = drumsRange(tk);
    delete tk.rec.drumFix[fixKey(a, z)];
    db.put('beats', tk.rec);
    beatLite(tk.rec);
    PBeat();
  };
  VA.xdsave = async () => {
    const tk = trackReady();
    if (!tk || !tk.rec.hits) return;
    const secs = tk.rec.sections || [], s = drumsPick >= 0 ? secs[drumsPick] : null;
    const from = s ? secs.slice(0, drumsPick).reduce((t, x) => t + x.bars, 0) : 0, p = typical(tk, from, s ? from + s.bars : tk.rec.bars);
    const name = await ask({ title: 'Name this pattern', value: `${tk.rec.name.slice(0, 24)}${s ? ` · ${s.name}` : ''}`, ok: 'Save' });
    if (!name) return;
    const now = Date.now(), pat = { id: FP.uid(), name, bpm: Math.round(tk.rec.bpm), order: S.patterns.length, created: now, updated: now, steps: { kick: p.kick, snare: p.snare, clap: new Array(16).fill(0), hat: p.hat, open: new Array(16).fill(0) } };
    S.patterns.push(pat);
    await db.put('patterns', pat);
    toast('Saved — pick it above, or turn on Drums to hear it with the beat');
    PBeat();
  };

  VA.timport = () => $('#tfile').click();
  async function importBeat(fl) {
    toast('Loading your beat…');
    let buf;
    try { buf = await audio.decode(fl); } catch (e) { toast('Couldn’t read that file. MP3, M4A, WAV or AAC work best.'); return; }
    // a video whose sound this browser can't read decodes to silence: say so, rather than guess a
    // tempo and sections from nothing
    if (audio.peakOf(buf) < 0.001) {
      toast(/^video\//.test(fl.type) || /\.(mov|mp4|m4v)$/i.test(fl.name) ? 'No sound found in that video. Save its audio as an MP3 or M4A and import that.' : 'That file is silent: no beat to import.');
      return;
    }
    // its name (title, tempo, key, producer), the tempo heard and where bar 1 starts — after a
    // video's quiet first second, say
    const pn = FP.beatscan.parseName(fl.name);
    const b = { id: FP.uid(), name: pn.title || fl.name.replace(/\.[^.]+$/, '') || 'My beat', file: fl.name, producer: pn.producer, fileBpm: pn.bpm, fileKey: pn.key, blob: fl, mime: fl.type, bpm: pn.bpm || f.bpm, offset: 0, bars: 4, duration: buf.duration, created: Date.now(), tags: [] };
    try { await beatTiming(b, buf, true); } catch (e) { console.error(e); }
    const was = { bpm: b.bpm, offset: b.offset };
    if (!(await beatSettings(b, true, buf))) return;
    if (b.bpm !== was.bpm || b.offset !== was.offset) logTiming(b); // you corrected the guess
    await db.put('beats', b);
    if (beatsCache) beatsCache.push(b);
    S.beatN = (S.beatN || 0) + 1;
    tracks.set(b.id, { rec: b, buf });
    sel = null; looping = false;
    readBeat(tracks.get(b.id)); // in the background: the timeline, drums, key and cuts fill in
    if (f.track && f.track.id !== b.id) await dropBeat(f.track.id);
    f.track = { id: b.id, drums: false };
    setBpm(b.bpm);
    saveSoon('files', f);
    if (T.drums) syncTransport(true);
    paintAll();
    if (S.panel === 'beat') PBeat();
    toast(b.bars >= 8 ? 'Beat added — mark its sections on the timeline in Beat' : 'Beat added — hit Play');
  }

  // ----- the imported beat's structure: Intro · Verse · Hook · Outro -----
  const secKind = (name) => (/^(intro|outro)/i.test(name) ? 'edge' : /^(hook|chorus)/i.test(name) ? 'hook' : /^bridge/i.test(name) ? 'bridge' : 'verse');
  const secSummary = (secs) => secs.map((s) => `${s.name} ${s.bars}`).join(' · ');
  /** Put a label at each of the beat's sections; bar k of the sheet then plays over bar k of the beat. */
  function layOut(secs) {
    snapshot(f, 'Before laying out to the beat');
    rows.splice(0, rows.length, ...FP.structure.layout(rows, secs));
    ed.cur = null;
    commit();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('Song laid out to the beat — Undo puts it back');
  }
  function offerLayout(secs) {
    const sh = sheet({
      title: 'Lay out your song',
      html: `<p class="msg">${esc(secSummary(secs))}</p><p class="msg">Lay out your song to match? Each section gets a label at the bar where the beat changes, and empty bars are added to cover the whole beat. Your lyrics stay in order.</p>
        <div class="sheet-actions"><button class="btn" data-close>Not now</button><button class="btn primary" data-a="go">Lay out song</button></div>`,
      actions: { go: () => { sh.close(); layOut(secs); } },
    });
  }
  VA.slayout = () => {
    const tk = trackReady();
    if (tk && tk.rec.sections) offerLayout(partsOf(tk).map((x) => ({ name: x.name || 'Part', bars: x.to - x.from })));
  };
  /** Scroll the sheet to the first bar of section i. */
  VA.sjump = (el) => {
    const tk = trackReady();
    if (!tk) return;
    const start = tk.rec.sections.slice(0, +el.dataset.i).reduce((a, s) => a + s.bars, 0);
    const ri = barLines(f)[start];
    const b = ri != null && blkEl(ri);
    if (b) b.scrollIntoView({ block: 'center', behavior: 'smooth' });
    else toast('Lay out the song to match first');
  };
  VA.sedit = () => {
    const tk = trackReady();
    if (!tk) return;
    let secs = (tk.rec.sections || []).map((s) => ({ ...s }));
    const sh = sheet({ title: 'Beat structure', html: '<div id="sedl"></div>' });
    const box0 = $('#sedl', sh.el);
    const total = () => secs.reduce((a, s) => a + (+s.bars || 0), 0);
    const draw = () => {
      box0.innerHTML = `${secs.map((s, i) => `<div class="sed-row" data-i="${i}"><input class="field" data-f="name" value="${esc(s.name)}" aria-label="Section name"><input class="field num" data-f="bars" type="number" inputmode="numeric" min="1" max="256" value="${s.bars}" aria-label="Bars"><button type="button" class="icon-btn muted" data-x="${i}" aria-label="Remove section">${icon('x')}</button></div>`).join('')}
        <button type="button" class="btn block" id="sadd">${icon('plus', 'sm')}Add section</button>
        <p class="src" id="stot"></p>
        <div class="sheet-actions"><button type="button" class="btn primary" id="ssave">Save</button></div>
        <button type="button" class="btn block" id="ssavelay">Save and lay out song</button>`;
      tot();
    };
    const tot = () => {
      const t = total(), n = tk.rec.bars;
      $('#stot', sh.el).textContent = t === n ? `${plural(t, 'bar')} — the whole beat` : `${t} of the beat’s ${n} bars${t < n ? ' — the rest plays unlabelled' : ' — more than the beat; it loops'}`;
    };
    box0.addEventListener('input', (e) => {
      const r = e.target.closest('.sed-row');
      if (!r) return;
      const s = secs[+r.dataset.i];
      if (e.target.dataset.f === 'name') s.name = e.target.value;
      else s.bars = Math.max(1, Math.round(+e.target.value || 1));
      tot();
    });
    box0.addEventListener('click', (e) => {
      const x = e.target.closest('[data-x]');
      if (x) { secs.splice(+x.dataset.x, 1); draw(); return; }
      if (e.target.closest('#sadd')) { secs.push({ name: secs.some((s) => /^hook/i.test(s.name)) ? 'Verse' : 'Hook', bars: 8 }); draw(); return; }
      const save = e.target.closest('#ssave, #ssavelay');
      if (!save) return;
      secs = secs.filter((s) => s.bars > 0).map((s) => ({ name: s.name.trim() || 'Section', bars: s.bars }));
      tk.rec.sections = secs;
      db.put('beats', tk.rec);
      sh.close();
      PBeat();
      if (save.id === 'ssavelay' && secs.length) layOut(secs);
    });
    draw();
  };
  /** A beat taken off this song: it stays in the library (Beats), only let go of here. */
  async function dropBeat(id) { tracks.delete(id); }

  /** Check the tempo by ear (or set tempo, bar 1 and loop): read again from there when they moved. */
  VA.tcheck = async (el, verify = true) => {
    const tk = trackReady();
    if (!tk) return;
    const before = { bpm: tk.rec.bpm, offset: tk.rec.offset, bars: tk.rec.bars };
    if (!(await checkBeat(tk.rec, tk.buf, { verify }))) return;
    if (tk.rec.bpm !== before.bpm || tk.rec.offset !== before.offset || tk.rec.bars !== before.bars) { sel = null; looping = false; parsed.clear(); }
    setBpm(tk.rec.bpm);
    if (T.drums) syncTransport(true);
    paintAll();
    PBeat();
  };
  VA.tmenu = () => {
    const tk = trackReady();
    if (!tk) return;
    sheet({
      title: tk.rec.name,
      items: [
        { label: tk.rec.verified ? 'Tempo checked ✓' : 'Check the tempo', icon: 'metro', hint: '4 bars with a click: does it sit on the kick?', onClick: () => VA.tcheck() },
        { label: 'Tempo, start and loop', icon: 'edit', onClick: () => VA.tcheck(null, false) },
        { label: 'Sections as a list', icon: 'project', hint: 'Intro, verses, hooks…', onClick: () => VA.sedit() },
        { label: 'Replace with another file', icon: 'upload', onClick: () => $('#tfile').click() },
        { label: 'Remove beat', icon: 'trash', danger: true, hint: 'Back to the drum patterns — it stays in Beats', onClick: async () => { const id = f.track.id; delete f.track; saveSoon('files', f); await dropBeat(id); if (T.drums) syncTransport(true); paintAll(); PBeat(); } },
      ],
    });
  };
  VA.step = (el) => {
    const pat = songPat();
    const t = el.dataset.t, k = +el.dataset.k;
    const on = pat.steps[t][k] ? 0 : 1;
    pat.steps[t][k] = on;
    el.classList.toggle('on', !!on);
    el.setAttribute('aria-pressed', String(!!on));
    saveSoon('patterns', pat);
    if (on && !T.drums) audio.hit(t);
    paintAll();
  };
  VA.bpick = (el) => { f.beat.def = el.dataset.id; saveSoon('files', f); beatChanged(); };
  VA.bnew = async () => {
    const name = await ask({ title: 'New pattern', placeholder: 'Pattern name', ok: 'Create' });
    if (!name) return;
    const p = { id: FP.uid(), name, order: 50, created: Date.now(), steps: Object.fromEntries(TRACKS.map((t) => [t.id, new Array(16).fill(0)])) };
    S.patterns.push(p);
    await saveNow('patterns', p);
    f.beat.def = p.id;
    saveSoon('files', f);
    beatChanged();
  };
  VA.bmore = () => {
    const pat = songPat();
    sheet({
      title: pat.name,
      items: [
        { label: 'Rename', icon: 'edit', onClick: async () => { const v = await ask({ title: 'Rename pattern', value: pat.name }); if (v) { pat.name = v; await saveNow('patterns', pat); beatChanged(); } } },
        { label: 'Duplicate', icon: 'copy', onClick: async () => { const p = JSON.parse(JSON.stringify({ ...pat, id: FP.uid(), name: `${pat.name} copy`, order: 50, created: Date.now() })); S.patterns.push(p); await saveNow('patterns', p); f.beat.def = p.id; saveSoon('files', f); beatChanged(); } },
        { label: 'Clear all steps', icon: 'x', onClick: () => { TRACKS.forEach((t) => pat.steps[t.id].fill(0)); saveSoon('patterns', pat); beatChanged(); } },
        {
          label: 'Delete pattern', icon: 'trash', danger: true,
          onClick: async () => {
            if (S.patterns.length <= 1) { toast('Keep at least one pattern'); return; }
            if (!(await confirmBox({ title: 'Delete pattern?', message: `“${pat.name}” will be removed from every song that uses it.`, ok: 'Delete', danger: true }))) return;
            S.patterns = S.patterns.filter((p) => p !== pat);
            await db.del('patterns', pat.id);
            const fallback = patternsSorted()[0].id;
            for (const x of S.files) {
              let changed = false;
              if (x.beat.def === pat.id) { x.beat.def = fallback; changed = true; }
              for (const k of Object.keys(x.beat.bars)) if (x.beat.bars[k] === pat.id) { delete x.beat.bars[k]; changed = true; }
              if (changed) saveSoon('files', x);
            }
            beatChanged();
          },
        },
      ],
    });
  };

  // ----- Takes panel + recorder -----
  let recOn = false, autoDrums = false, takes = [], playingId = null, hearing = false, counting = false;
  let recSec = null; // recording one section: its name (the take is named for it)
  const wantWords = () => S.settings.recWords !== false && voice.supported();

  /** Takes first; how recording behaves lives behind the options button. */
  function PTakes() {
    panel.innerHTML = `<div class="ph"><span class="ph-t">Takes</span><span class="count" id="tc"></span><span class="grow"></span><button class="icon-btn muted" data-a="ropts" aria-label="Recording options">${icon('gear')}</button>${closeBtn}</div>
      <ul class="list" id="takes"></ul>
      ${rec.supported() ? '' : '<p class="hint">Recording needs microphone access, which browsers only allow over HTTPS or on localhost.</p>'}`;
    loadTakes();
  }
  /** Recording options: the beat, the count-in, words into steps, and the headphone delay. */
  VA.ropts = () => {
    const sh = sheet({
      title: 'Recording options',
      html: `<label class="set-row"><div><div class="lbl">Start the beat when I record</div><div class="sub">It follows the patterns or beat on your bars</div></div><input type="checkbox" class="switch" id="rbeat" ${S.settings.recBeat ? 'checked' : ''}></label>
        <label class="set-row"><div><div class="lbl">Count in</div><div class="sub">One bar of clicks before the beat starts</div></div><input type="checkbox" class="switch" id="rcount" ${S.settings.countIn !== false ? 'checked' : ''}></label>
        ${voice.supported() ? `<label class="set-row"><div><div class="lbl">Write my words into the steps</div><div class="sub">Your words land on the steps you rap them on. Uses the browser’s speech recognition, which may send audio to Google, Microsoft or Apple. <a href="privacy.html" target="_blank" rel="noopener">Privacy</a></div></div><input type="checkbox" class="switch" id="rwords" ${wantWords() ? 'checked' : ''}></label>`
          : '<p class="src">This browser can’t turn speech into words — Chrome, Edge or Safari can.</p>'}
        <button class="menu-i" data-a="rcal">${icon('metro')}<span>Headphone delay</span><small>${S.settings.latencyMs != null ? `${S.settings.latencyMs} ms · measured` : 'Measure it'}</small></button>
        <p class="src">Headphones keep the beat out of your vocal, and out of the word timing.</p>`,
      actions: { rcal: () => { sh.close(); calibrate(); } },
    });
    $('#rbeat', sh.el).addEventListener('change', (e) => { S.settings.recBeat = e.target.checked; saveSettings(); });
    $('#rcount', sh.el).addEventListener('change', (e) => { S.settings.countIn = e.target.checked; saveSettings(); });
    const rw = $('#rwords', sh.el);
    if (rw) rw.addEventListener('change', () => { S.settings.recWords = rw.checked; saveSettings(); });
  };
  async function loadTakes() {
    // the best take (starred) first, then the newest
    takes = (await db.byIndex('recordings', 'fileId', f.id)).sort((a, b) => (b.id === f.bestTake) - (a.id === f.bestTake) || b.created - a.created);
    if (takes.length) finishMark(f, 'recorded');
    const ul = $('#takes');
    if (!ul) return;
    $('#tc').textContent = takes.length || '';
    ul.innerHTML = takes.length
      ? takes.map((t) => `<li class="take" data-id="${t.id}"><button class="play" data-a="tplay" data-id="${t.id}" aria-label="Play ${esc(t.name)}">${icon(playingId === t.id ? 'pause' : 'play')}</button><div class="row-main"><div class="row-t">${esc(t.name)}${t.id === f.bestTake ? ' <span class="best">★ Best</span>' : t.sec && (f.bestSec || {})[t.sec] === t.id ? ` <span class="best">★ Best ${esc(t.sec)}</span>` : ''}</div><div class="take-bar"><div></div></div><div class="row-s">${fmtDur(t.duration)} · ${ago(t.created)}</div></div><button class="icon-btn muted" data-a="tmore" data-id="${t.id}" aria-label="Options for ${esc(t.name)}">${icon('more')}</button></li>`).join('')
      : `<li class="takes-empty">${icon('mic')}<div><b>No takes yet</b><span>Press <b>Rec</b> below — the beat starts with you, and your words can land on the steps.</span></div></li>`;
  }

  function setRecUI(on) {
    const b = $('#drec');
    if (!b) return;
    b.classList.toggle('on', on);
    b.setAttribute('aria-label', on ? 'Stop recording' : 'Start recording');
    $('#rlabel').textContent = on ? '0:00' : 'Rec';
    b.querySelector('i').style.transform = '';
  }
  async function finishRec() {
    if (!recOn) return;
    recOn = false;
    const heard = hearing ? voice.stop() : null;
    hearing = false;
    const clock = { ...audio.timeline(), drums: T.drums, lat: audio.latency() };
    counting = false;
    if (autoDrums) { autoDrums = false; T.drums = false; syncTransport(true); }
    const r = await rec.stop();
    const sec = recSec;
    recSec = null;
    setRecUI(false);
    if (!ed.gone) updateStrip(true); // drop the "Hearing" line
    if (!r || r.duration <= 0.5) return;
    // the take keeps when each step fell and what was heard, in seconds from its start —
    // enough to play it back in time with the beat, or write its words again later
    const timing = {
      log: clock.log.filter((e) => e.t >= r.t0 - 1 && e.t <= r.t0 + r.duration + 1).map((e) => ({ ...e, t: +(e.t - r.t0).toFixed(4) })),
      bpm: clock.bpm, drums: clock.drums, lat: clock.lat, first: firstBar,
    };
    const all = await db.byIndex('recordings', 'fileId', f.id);
    const take = { id: FP.uid(), fileId: f.id, name: sec ? `${sec} · take ${all.filter((x) => x.sec === sec).length + 1}` : `Take ${all.length + 1}`, blob: r.blob, mime: r.mime, duration: r.duration, created: Date.now(), timing };
    if (sec) take.sec = sec;
    if (heard) {
      const h = await heard;
      take.heard = h.phrases.map((p) => ({ text: p.text, tFirst: p.tFirst - r.t0, tLast: p.tLast - r.t0 }));
      take.heardError = h.error;
    }
    await db.put('recordings', take);
    finishMark(f, 'recorded');
    if (S.panel === 'takes') loadTakes();
    if (!heard) { toast(S.panel === 'takes' ? 'Take saved' : 'Take saved — find it in Takes'); return; }
    toast('Writing your words into the steps…');
    await writeTake(take, 'Take saved · ');
    if (!ed.gone) updateStrip(true);
  }

  /** Write a take's words into the steps, and remember which bars they went to. */
  async function writeTake(take, prefix = '') {
    const bars = await wordsToSteps({ phrases: take.heard || [], error: take.heardError }, take.blob, take.timing, prefix);
    if (bars) { take.bars = bars; await db.put('recordings', take); }
  }

  /** While recording, the strip shows what speech recognition is hearing. */
  function showHeard(text) {
    if (!recOn) return;
    const t = text.length > 80 ? `…${text.slice(-80)}` : text;
    stripEl.innerHTML = `<span class="strip-mode">${icon('mic')}Hearing</span><span class="hint-t">${esc(t || 'Listening…')}</span>`;
    stripEl.scrollLeft = stripEl.scrollWidth;
  }

  /** Where the beat was at time t of a take (seconds from its start), in bars (bar 2, halfway = 2.5). */
  function barPos(clock, t) {
    const L = clock.log, bpm = clock.bpm || f.bpm;
    if (!L.length || L[L.length - 1].t < 0) return Math.max(0, t * bpm / 240); // no beat: bars from the take's start
    const at = (e) => e.bar + e.step / e.n;
    if (t <= L[0].t) return at(L[0]) - (L[0].t - t) * bpm / 240;
    let lo = 0, hi = L.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (L[m].t <= t) lo = m; else hi = m - 1; }
    const a = L[lo], b = L[lo + 1];
    if (!b) return at(a) + (t - a.t) * bpm / 240;
    return at(a) + (at(b) - at(a)) * (t - a.t) / (b.t - a.t);
  }

  /**
   * Put the words heard during a take onto the steps they were said on. Bars that played
   * empty are filled; anything else goes into new bars at the end — nothing written is overwritten.
   * (atEnd: always new bars at the end, as Flow mode wants.) Times are seconds from the take's start.
   * Returns { recorded bar: bar number on the sheet }.
   */
  async function wordsToSteps(heard, blob, clock, prefix = '', { atEnd = false } = {}) {
    if (ed.gone) return null;
    const list = heard.phrases
      .map((p) => { const pcs = sylPieces(p.text.trim()); return { pcs, n: pcs.length, tFirst: p.tFirst, tLast: p.tLast }; })
      .filter((p) => p.n);
    if (!list.length) {
      const why = { 'not-allowed': 'Speech recognition is blocked', 'service-not-allowed': 'Speech recognition is blocked', network: 'Speech recognition needs an internet connection', 'audio-capture': 'Speech recognition couldn’t use the mic' }[heard.error];
      toast(`${why || 'No words heard'}${prefix ? ' — take saved' : ''}`);
      return null;
    }
    let an = { onsets: [], segments: [] };
    if (blob) { try { an = await voice.analyze(blob); } catch (e) { /* timing falls back to when the words were heard */ } }
    if (ed.gone) return null;
    const times = voice.align(list, an);

    // each syllable → where it fell in the beat (in bars: bar 2, halfway = 2.5), never before the one before
    const lag = clock.lat + 0.02;
    const start = Math.max(0, barPos(clock, 0));
    const placed = [];
    let lastPos = -1;
    list.forEach((p, i) => p.pcs.forEach((pc, j) => {
      let pos = Math.max(start, barPos(clock, times[i][j] - lag));
      if (pos < lastPos) pos = lastPos;
      lastPos = pos;
      placed.push({ pos, pc });
    }));
    // its bar: the one it's closest to the start of within a 32nd (a syllable a hair early belongs to the next bar)
    const barOf = (pos) => Math.floor(pos + 1 / 32);

    snapshot(f, 'Before words from a take');
    // recorded bars → sheet rows
    const seq = barLines(f);
    const isEmpty = (ri) => rows[ri].cells.every((c) => !c.trim());
    const trailing = [];
    if (!clock.drums && !atEnd) for (let i = rows.length - 1; i >= 0; i--) { if (rows[i].type !== 'bar') continue; if (isEmpty(i)) trailing.unshift(i); else break; }
    const firstB = barOf(placed[0].pos), lastB = barOf(placed[placed.length - 1].pos);
    const rowOf = new Map();
    for (let b = firstB; b <= lastB; b++) {
      let ri;
      if (clock.drums && !atEnd && b < seq.length && isEmpty(seq[b])) ri = seq[b];
      else if (trailing.length) ri = trailing.shift();
      else { rows.push(newBarRow()); ri = rows.length - 1; }
      rowOf.set(b, ri);
    }
    const steps = new Map();
    const lastK = new Map();
    placed.forEach(({ pos, pc }) => {
      const b = barOf(pos), ri = rowOf.get(b), N = rows[ri].cells.length;
      // on the bar's own grid (16ths, or triplets), never before the syllable before
      const k = Math.max(lastK.get(ri) ?? 0, Math.min(N - 1, Math.max(0, Math.round((pos - b) * N))));
      lastK.set(ri, k);
      const key = `${ri}:${k}`;
      if (!steps.has(key)) steps.set(key, []);
      steps.get(key).push(pc);
    });
    steps.forEach((L, key) => { const [ri, k] = key.split(':').map(Number); rows[ri].cells[k] = stepText(L); });
    commit();
    const nw = list.reduce((a, p) => a + p.pcs.filter((x) => x.end).length, 0), nb = lastB - firstB + 1;
    toast(`${prefix}${plural(nw, 'word')} written into ${plural(nb, 'bar')}`);
    const first = blkEl(rowOf.get(firstB));
    if (first) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const ords = barLines(f), out = {};
    rowOf.forEach((ri, b) => { out[b] = ords.indexOf(ri); });
    return out;
  }
  VA.drec = async () => {
    if (recOn) return finishRec();
    if (!rec.supported()) { toast('Recording needs HTTPS or localhost'); return; }
    stopPlayer();
    try {
      await rec.start((lvl, t) => {
        const b = $('#drec');
        if (!b) return;
        if (!counting) $('#rlabel').textContent = fmtDur(t);
        b.querySelector('i').style.transform = `scale(${1 + Math.min(0.7, lvl * 5)})`;
      });
    } catch (e) {
      toast('Microphone blocked — allow access to record');
      return;
    }
    recOn = true;
    setRecUI(true);
    if (S.settings.recBeat && !T.drums) {
      // one bar of clicks first, so you come in on bar 1 instead of chasing it
      counting = S.settings.countIn !== false;
      T.drums = true; autoDrums = true;
      syncTransport(true, counting ? 1 : 0);
    }
    if (wantWords()) {
      hearing = voice.start(audio.now, showHeard);
      if (hearing) showHeard('');
    }
  };

  /**
   * Flow mode's Say it: record a take over the beat while speech recognition listens (heard(text,
   * phrases) gets what it hears, on the audio clock). stop() saves the take and writes its words
   * onto the steps they were said on, in new bars at the end of the song, and resolves to
   * { bars: how many, error }. Resolves to null when there's no mic to record with.
   */
  async function sayTake(heard) {
    if (!rec.supported() || recOn) return null;
    try { await rec.start(() => {}); } catch (e) { return null; }
    const listening = voice.start(audio.now, heard);
    return {
      listening,
      async stop() {
        const words = listening ? voice.stop() : null;
        const clock = { ...audio.timeline(), drums: T.drums, lat: audio.latency() };
        const r = await rec.stop();
        const h = words ? await words : { phrases: [], error: 'unsupported' };
        if (!r || r.duration <= 0.5) return { bars: 0, error: h.error };
        const timing = {
          log: clock.log.filter((e) => e.t >= r.t0 - 1 && e.t <= r.t0 + r.duration + 1).map((e) => ({ ...e, t: +(e.t - r.t0).toFixed(4) })),
          bpm: clock.bpm, drums: clock.drums, lat: clock.lat, first: firstBar,
        };
        const all = await db.byIndex('recordings', 'fileId', f.id);
        const take = {
          id: FP.uid(), fileId: f.id, name: `Flow take ${all.length + 1}`, blob: r.blob, mime: r.mime, duration: r.duration, created: Date.now(), timing,
          heard: h.phrases.map((p) => ({ text: p.text, tFirst: p.tFirst - r.t0, tLast: p.tLast - r.t0 })), heardError: h.error,
        };
        await db.put('recordings', take);
        finishMark(f, 'recorded');
        if (S.panel === 'takes') loadTakes();
        const n0 = rows.length;
        const bars = await wordsToSteps({ phrases: take.heard, error: take.heardError }, take.blob, take.timing, '', { atEnd: true });
        if (bars) { take.bars = bars; await db.put('recordings', take); }
        return { bars: rows.slice(n0).filter((x) => x.type === 'bar').length, error: h.error };
      },
    };
  }

  // ----- take playback: the beat you heard plays along, and the grid follows the words -----
  const bufs = new Map(); // take id → decoded audio
  let stopTake = null, takeRaf = 0;
  function stopPlayer() {
    if (stopTake) { stopTake(); stopTake = null; }
    cancelAnimationFrame(takeRaf);
    if (audio.state().kind === 'take') audio.stop();
    if (playingId) {
      const b = $(`[data-a="tplay"][data-id="${playingId}"]`);
      if (b) b.innerHTML = icon('play');
      const bar = $(`.take[data-id="${playingId}"] .take-bar div`);
      if (bar) bar.style.width = '0';
      clearNow();
    }
    playingId = null;
  }
  async function playTake(t, el) {
    stopPlayer();
    if (T.drums || T.click) { T.drums = T.click = false; syncTransport(); }
    let buf = bufs.get(t.id);
    if (!buf) {
      try { buf = await audio.decode(t.blob); bufs.set(t.id, buf); } catch (e) { toast('This take can’t play in this browser'); return; }
    }
    const T0 = audio.now() + 0.15;
    playingId = t.id;
    el.innerHTML = icon('pause');
    stopTake = audio.playBuffer(buf, T0, () => { if (playingId === t.id) stopPlayer(); });
    const tm = t.timing;
    // restart the beat from the first bar line inside the take, on the same clock
    const first = tm && tm.drums && tm.log.find((e) => e.t >= 0 && e.step === 0);
    if (first) audio.play({ ...transportCfg(true, { from: first.bar }), kind: 'take', click: false, startAt: T0 + first.t, startBar: first.bar, onStep: null, onStop: null });
    const ords = barLines(f);
    const follow = () => {
      if (playingId !== t.id) return;
      const at = audio.now() - T0;
      const bar = $(`.take[data-id="${t.id}"] .take-bar div`);
      if (bar) bar.style.width = `${clamp((at / (t.duration || 1)) * 100, 0, 100)}%`;
      if (tm && at >= 0) {
        const pos = barPos(tm, at - (tm.lat || 0)), b = Math.floor(pos);
        const ord = t.bars && t.bars[b] != null ? t.bars[b] : (b >= 0 && ords.length ? b % ords.length : -1);
        const ri = ord >= 0 ? ords[ord] : -1;
        if (b >= 0 && ri >= 0 && rows[ri]) showStep(ri, Math.min(rows[ri].cells.length - 1, Math.floor((pos - b) * rows[ri].cells.length)));
      }
      takeRaf = requestAnimationFrame(follow);
    };
    follow();
  }
  VA.tplay = (el) => {
    const t = takes.find((x) => x.id === el.dataset.id);
    if (!t) return;
    if (playingId === t.id) { stopPlayer(); return; }
    playTake(t, el);
  };
  /**
   * The take mixed with the beat it was recorded over (the song's patterns, or its imported beat),
   * lined up the way it was heard, then mixed and mastered (js/mix.js) and saved as a WAV to
   * download or share. First: how it's finished.
   */
  const VOCALS = [['raw', 'Raw', 'Just balanced and mastered'], ['clean', 'Clean', 'Noise and rumble out, an even level, a little room'], ['radio', 'Radio', 'Brighter, compressed harder, right up front'], ['lofi', 'Lo-fi', 'Darker and narrower, more room']];
  function exportMix(t, rawName) {
    let target = S.settings.mixTarget || -14;
    let vocal = S.settings.mixVocal || (S.settings.mixPolish === false ? 'raw' : 'clean');
    const sub = () => VOCALS.find(([k]) => k === vocal)[2];
    const sh = sheet({
      title: 'Mix & master',
      html: `<p class="msg">Your take over the beat, balanced and brought up to a finished loudness.</p>
        <div class="set-row col"><div><div class="lbl">Vocal</div><div class="sub" id="mvsub">${esc(sub())}</div></div><div class="seg wide" id="mvoc">${VOCALS.map(([k, l]) => `<button data-v="${k}" class="${vocal === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="set-row"><div><div class="lbl">Loudness</div><div class="sub">Streaming services play everything at about −14</div></div><div class="seg" id="mtgt">${[[-14, 'Streaming'], [-9, 'Loud']].map(([v, l]) => `<button data-v="${v}" class="${target === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="sheet-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" data-a="mgo">Mix it</button></div>
        <p class="src">Only want your voice? <button class="link" data-a="mraw">Download the raw take</button></p>`,
      actions: {
        mraw: () => { sh.close(); download(rawName, t.blob); },
        mgo: () => {
          S.settings.mixVocal = vocal;
          S.settings.mixTarget = target;
          saveSettings();
          sh.close();
          runMix(t, vocal, target);
        },
      },
    });
    const seg = (id, fn) => $(id, sh.el).addEventListener('click', (e) => {
      const b = e.target.closest('[data-v]');
      if (!b) return;
      fn(b.dataset.v);
      $$(`${id} button`, sh.el).forEach((x) => x.classList.toggle('on', x === b));
    });
    seg('#mvoc', (v) => { vocal = v; $('#mvsub', sh.el).textContent = sub(); });
    seg('#mtgt', (v) => { target = +v; });
  }
  /** What the mix did, in a few short lines. */
  function mixSaid(r = {}) {
    const hz = (f) => (f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`), sgn = (d) => `${d > 0 ? '+' : '−'}${Math.abs(d)}`;
    const out = [];
    if (r.noise != null && r.noise <= -1) out.push(`Background noise down ${Math.round(-r.noise)} dB`);
    if (r.eq && r.eq.length) out.push(`${r.preset ? `${r.preset} vocal` : 'Vocal'} tone: ${r.eq.map((m) => `${sgn(m.db)} dB at ${hz(m.hz)}`).join(', ')}`);
    if (r.ride && r.ride[1] - r.ride[0] >= 1) out.push(`Phrase levels evened out (${sgn(Math.round(r.ride[0]))} to ${sgn(Math.round(r.ride[1]))} dB)`);
    if (r.deEss != null && r.deEss <= -1) out.push(`Harsh “s” sounds down up to ${Math.round(-r.deEss)} dB`);
    if (r.duck) out.push(`The beat dips ${r.duck} dB in the middle while you rap`);
    if (r.short) out.push('Kept a little under the target: any louder would only flatten the hits');
    return out;
  }
  /** Float32Arrays → an AudioBuffer to play. */
  const toBuffer = (chans, rate) => {
    const b = audio.ensure().createBuffer(chans.length, chans[0].length, rate);
    chans.forEach((c, i) => b.copyToChannel(c, i));
    return b;
  };
  async function runMix(t, vocal, target) {
    const preset = vocal === 'raw' ? null : vocal, P = preset && FP.mix.PRESETS[preset];
    // a few seconds on a phone for a long take: say so until it's ready
    const busy = sheet({ title: 'Mixing & mastering…', html: `<p class="msg">${P ? 'Cleaning up and measuring your vocal, balancing it over the beat, then' : 'Balancing your take over the beat, then'} bringing it up to ${target} LUFS. A long take can take a little while.</p><div class="mbar"><i></i></div>` });
    try {
      let voice = bufs.get(t.id);
      if (!voice) { voice = await audio.decode(t.blob); bufs.set(t.id, voice); }
      // the room's hiss and hum out first (measured in the count-in and the gaps), in the worker
      let clean = voice, noise = null;
      if (P) {
        const dn = await FP.mix.offThread('denoise', { chan: voice.getChannelData(0).slice(), rate: voice.sampleRate });
        noise = dn.cutDb;
        if (noise < 0) clean = toBuffer([dn.chan], voice.sampleRate);
      }
      const seq = barLines(f), tk = trackReady(), tm = t.timing;
      const stems = await audio.renderStems({
        voice: clean,
        original: voice,
        chain: P ? P.chain : null,
        steps: tm.log,
        getBar: tk && !f.track.drums ? null : (b) => barSteps(f, seq.length ? seq[b % seq.length] : -1),
        track: tk ? { buffer: tk.buf, offset: tk.rec.offset, bars: tk.rec.bars, bpm: tk.rec.bpm, rate: tm.bpm / tk.rec.bpm } : null,
        firstBar: tm.first || 0,
        lag: (tm.lat || 0) + 0.02,
        songBpm: tm.bpm,
      });
      // the A/B's beat, as something to play (one copy) — the worker gets the stems themselves
      const beatBuf = stems.beat && toBuffer(stems.beat, stems.rate);
      // the vocal balanced over the beat, then mastered: in a worker, the screen stays smooth
      const m = await FP.mix.finishOffThread({ beat: stems.beat, vocal: stems.vocal, rawVoice: stems.raw, rate: stems.rate, target, ceilingDb: -1, preset });
      m.report.noise = noise;
      // the mix as something to play, then the file from that — not kept twice
      const mixBuf = toBuffer(m.chans, stems.rate), len = mixBuf.length;
      m.chans = null;
      const blob = audio.encodeWav(mixBuf);
      const name = `${f.title} - ${t.name} (with beat).wav`;
      const file = window.File && new File([blob], name, { type: 'audio/wav' });
      const canShare = navigator.canShare && file && navigator.canShare({ files: [file] });
      const mb = (blob.size / 1048576).toFixed(1);
      const level = Number.isFinite(m.lufs) ? `${m.lufs.toFixed(1)} LUFS · peak ${m.peakDb.toFixed(1)} dB` : 'Silent';
      if (Number.isFinite(m.lufs) && m.lufs < target - 0.6) m.report.short = true; // stopped short: louder would only crush it
      busy.close();
      finishMark(f, 'exported');
      // a fresh tap to share or save — the mixing took long enough that the browser wants one
      const ab = abPlayer(mixBuf, beatBuf, voice, m.lufs, m.rawLufs);
      const sh = sheet({
        title: 'Your mix is ready',
        html: `<p class="msg">${esc(name)} · ${fmtDur(len / stems.rate)} · ${mb} MB<br><span class="mlev">${esc(level)}</span></p>
          ${mixSaid(m.report).length ? `<ul class="mrep">${mixSaid(m.report).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          <div class="ab"><button class="play" data-a="abplay" aria-label="Play">${icon('play')}</button><div class="seg wide" id="absel"><button data-v="mix" class="on">Mixed</button><button data-v="raw">Original</button></div></div>
          <p class="src ab-note">Both play at the same loudness, so you hear the mix — not just the volume.</p>
          <div class="sheet-actions">${canShare ? '<button class="btn" data-a="mshare">Share</button>' : ''}<button class="btn primary" data-a="msave">Download</button></div>`,
        actions: {
          abplay: (b) => { const on = ab.toggle(); b.classList.toggle('on', on); b.innerHTML = icon(on ? 'stop' : 'play'); },
          mshare: () => { sh.close(); navigator.share({ files: [file], title: name }).catch(() => {}); doneNudge(); },
          msave: () => { sh.close(); download(name, blob); doneNudge(); },
        },
      });
      $('#absel', sh.el).addEventListener('click', (e) => {
        const b = e.target.closest('[data-v]');
        if (!b) return;
        ab.choose(b.dataset.v);
        $$('#absel button', sh.el).forEach((x) => x.classList.toggle('on', x === b));
      });
      ab.onend = () => { const b = $('[data-a="abplay"]', sh.el); if (b) { b.classList.remove('on'); b.innerHTML = icon('play'); } };
      sh.onclose = () => ab.stop();
    } catch (e) {
      console.error(e);
      busy.close();
      toast('Couldn’t mix this take in this browser');
    }
  }
  /**
   * Mixed against original: both start together and play through, and switching just crossfades
   * which one you hear. The louder of the two is turned down to the other's loudness, so the
   * difference you hear is the mix itself, not that one is louder.
   */
  function abPlayer(mixBuf, beatBuf, voice, mixLufs, rawLufs) {
    const ctx = audio.ensure();
    const match = Number.isFinite(mixLufs) && Number.isFinite(rawLufs) ? rawLufs - mixLufs : 0;
    const level = { mix: FP.mix.fromDb(Math.min(0, match)), raw: FP.mix.fromDb(Math.min(0, -match)) };
    let srcs = [], gains = null, pick = 'mix';
    const api = {
      playing: false,
      onend: null,
      toggle() { if (api.playing) api.stop(); else api.play(); return api.playing; },
      play() {
        audio.stop();
        stopPlayer();
        const t0 = ctx.currentTime + 0.05;
        gains = { mix: ctx.createGain(), raw: ctx.createGain() };
        for (const k of ['mix', 'raw']) { gains[k].gain.value = k === pick ? level[k] : 0; gains[k].connect(ctx.destination); }
        const add = (buf, g) => { const s = ctx.createBufferSource(); s.buffer = buf; s.connect(g); s.start(t0); srcs.push(s); return s; };
        add(mixBuf, gains.mix).onended = () => { if (api.playing) { api.stop(); if (api.onend) api.onend(); } };
        if (beatBuf) add(beatBuf, gains.raw);
        add(voice, gains.raw);
        api.playing = true;
      },
      choose(k) {
        pick = k;
        if (!gains) return;
        const now = ctx.currentTime;
        for (const x of ['mix', 'raw']) { const g = gains[x].gain; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.linearRampToValueAtTime(x === k ? level[x] : 0, now + 0.03); }
      },
      stop() {
        api.playing = false;
        srcs.forEach((s) => { s.onended = null; try { s.stop(); } catch (e) { /* not started */ } });
        srcs = [];
        if (gains) { gains.mix.disconnect(); gains.raw.disconnect(); gains = null; }
      },
    };
    return api;
  }

  VA.tmore = (el) => {
    const t = takes.find((x) => x.id === el.dataset.id);
    if (!t) return;
    const ext = /mp4|m4a|aac/.test(t.mime) ? 'm4a' : /ogg/.test(t.mime) ? 'ogg' : 'webm';
    const name = `${f.title} - ${t.name}.${ext}`;
    const items = [
      // one way out: mixed over the beat (the raw take is a link inside); without the beat there's
      // nothing to line it up with, so it goes out as it is
      ...(t.timing && t.timing.drums && t.timing.log.length
        ? [{ label: 'Export with the beat', icon: 'upload', hint: 'Mixed and mastered, one file to send (the raw take is in there too)', onClick: () => exportMix(t, name) }]
        : [{ label: 'Download', icon: 'download', hint: 'Recorded without the beat, so just your voice. Record with the beat on to export a mix', onClick: () => download(name, t.blob) }]),
      ...(t.heard && t.heard.length ? [{ label: 'Write its words into the steps', icon: 'pen', hint: 'Again, into empty or new bars', onClick: async () => { toast('Writing the words into the steps…'); await writeTake(t); } }] : []),
      ...(t.sec ? [{ label: (f.bestSec || {})[t.sec] === t.id ? `Unmark best for ${t.sec}` : `Best take for ${t.sec}`, icon: 'check', hint: 'One best take for each section', onClick: () => { const m = f.bestSec || (f.bestSec = {}); m[t.sec] = m[t.sec] === t.id ? null : t.id; saveSoon('files', f); loadTakes(); toast(m[t.sec] ? `“${t.name}” is the best ${t.sec}` : 'Cleared'); } }] : []),
      { label: f.bestTake === t.id ? 'Unmark best take' : 'Mark as best take', icon: 'check', hint: f.bestTake === t.id ? '' : 'Starred and first in the list', onClick: () => { f.bestTake = f.bestTake === t.id ? null : t.id; saveSoon('files', f); loadTakes(); toast(f.bestTake ? `“${t.name}” is the best take` : 'Best take cleared'); } },
      { label: 'Rename', icon: 'edit', onClick: async () => { const v = await ask({ title: 'Rename take', value: t.name }); if (v) { t.name = v; await db.put('recordings', t); loadTakes(); } } },
    ];
    const shareFile = window.File && new File([t.blob], name, { type: t.mime });
    if (navigator.canShare && shareFile && navigator.canShare({ files: [shareFile] })) {
      items.push({ label: 'Share', icon: 'share', onClick: () => navigator.share({ files: [shareFile], title: name }).catch(() => {}) });
    }
    items.push({
      label: 'Delete take', icon: 'trash', danger: true,
      onClick: async () => {
        if (!(await confirmBox({ title: 'Delete take?', message: `“${t.name}” will be permanently deleted.`, ok: 'Delete', danger: true }))) return;
        if (playingId === t.id) stopPlayer();
        await db.del('recordings', t.id);
        loadTakes();
      },
    });
    sheet({ title: t.name, items });
  };


  // ---------------- transport: beat + click layers ----------------
  function setNowLine(line) {
    const old = ed.nowLine >= 0 && blkEl(ed.nowLine);
    if (old) old.classList.remove('now');
    ed.nowLine = line;
    const el = line >= 0 && blkEl(line);
    if (!el) return;
    el.classList.add('now');
    if (document.activeElement !== inp && !document.body.classList.contains('flowing')) {
      const r = el.getBoundingClientRect(), dt = dock.getBoundingClientRect().top, tt = topbar.getBoundingClientRect().bottom;
      if (r.top < tt || r.bottom > dt) window.scrollBy({ top: r.top - (tt + (dt - tt) / 2) + r.height / 2, behavior: 'smooth' });
    }
  }
  function clearNow() {
    ed.nowStep = -1;
    setNowLine(-1);
    if (ed.nowCell) ed.nowCell.classList.remove('now', 'hit');
    ed.nowCell = null;
    $$('.blk.pa, .blk.pb').forEach((x) => x.classList.remove('pa', 'pb'));
    $$('#seq .st.ph').forEach((x) => x.classList.remove('ph'));
    $$('#struct .sseg.on').forEach((x) => x.classList.remove('on'));
    const th = $('#tlhead');
    if (th) th.hidden = true;
    $$('#mb i').forEach((x) => x.classList.remove('on'));
  }
  /** Light up step k of sheet row `line` (the playhead). */
  function showStep(line, k) {
    if (line !== ed.nowLine) setNowLine(line);
    ed.nowStep = k;
    const blk = blkEl(line);
    const cell = blk && blk.querySelectorAll('.cell')[k];
    if (ed.nowCell && ed.nowCell !== cell) ed.nowCell.classList.remove('now', 'hit');
    if (cell && cell !== ed.nowCell) {
      cell.classList.add('now');
      // the sheet moves with the music: each syllable pops as it's heard, the bar pulses on the beats
      if (cell.lastChild.textContent) cell.classList.add('hit');
      if (rows[line] && k % (rows[line].cells.length / 4) === 0) { const a = blk.classList.contains('pa'); blk.classList.toggle('pa', !a); blk.classList.toggle('pb', a); }
    }
    ed.nowCell = cell;
  }
  function onTick(b, k) {
    if (b < firstBar) {
      // count-in: the Rec button counts the beats down
      if (counting && k % 4 === 0) { const l = $('#rlabel'); if (l) l.textContent = String(4 - k / 4); }
      return;
    }
    if (counting) counting = false;
    if (ed.flowTick) ed.flowTick(b, k);
    if (T.drums && S.panel === 'beat') moveHead(b, k);
    if (T.drums) {
      const seq = barLines(f), line = seq.length ? seq[b % seq.length] : -1;
      showStep(line, line >= 0 && rows[line] ? Math.floor((k * rows[line].cells.length) / 16) : k);
      if (S.panel === 'beat') {
        $$('#seq .st.ph').forEach((x) => x.classList.remove('ph'));
        $$(`#seq .st[data-k="${k}"]`).forEach((x) => x.classList.add('ph'));
        const tk = trackReady();
        if (k === 0 && tk && tk.rec.sections) {
          // light up the beat section that's playing
          let p = b % tk.rec.bars, i = 0;
          for (const s of tk.rec.sections) { if (p < s.bars) break; p -= s.bars; i++; }
          $$('#struct .sseg').forEach((x, j) => x.classList.toggle('on', j === i));
        }
      }
    }
    if (k % E.spb === 0) {
      const dots = $$('#mb i');
      if (dots.length) { const beat = (k / E.spb) % dots.length; dots.forEach((x, i) => x.classList.toggle('on', i === beat)); }
      const pill = $('.metro-btn');
      if (pill) { pill.classList.add('tick'); setTimeout(() => pill.classList.remove('tick'), 100); }
    }
  }
  /** The song's transport: drum patterns per bar, plus the imported beat looping on bar lines. */
  function transportCfg(drums, { from = 0, loop = null } = {}) {
    const { n, spb } = sig();
    const tk = drums && trackReady();
    // the imported beat: started at whichever bar the transport is on — from a chosen bar, after a
    // loop goes round — at that bar's place in the file, and on its bar 1 each time round
    let beatUntil = -1, beatLast = -2;
    const beatAt = tk && ((b, t) => {
      if (b < from) return; // the count-in
      if (b === beatLast + 1 && b < beatUntil) { beatLast = b; return; }
      const pos = ((b % tk.rec.bars) + tk.rec.bars) % tk.rec.bars, end = loop ? Math.min(loop.to, tk.rec.bars) : tk.rec.bars, nb = Math.max(1, end - pos);
      audio.loopAt(t, { buffer: tk.buf, offset: tk.rec.offset + (pos * 240) / tk.rec.bpm, bars: nb, bpm: f.bpm, rate: f.bpm / tk.rec.bpm });
      beatUntil = b + nb; beatLast = b;
    });
    return {
      kind: 'song', bpm: f.bpm, swing: drums ? f.swing : 0, click: T.click, accent: S.settings.accent,
      startBar: from, bars: loop ? loop.to : null, loop: !!loop, loopFrom: loop ? loop.from : 0,
      stepsPerBeat: drums ? 4 : spb, stepsPerBar: drums ? 16 : n * spb,
      getBar: drums && !(tk && !f.track.drums) ? (b) => { const seq = barLines(f); return barSteps(f, seq.length ? seq[b % seq.length] : -1); } : null,
      beat: beatAt ? (b, k, t) => { if (k === 0) beatAt(b, t); } : null,
      words: drums ? (b, t, barDur) => {
        if (!S.settings.hearWords) return;
        const seq = barLines(f);
        if (seq.length) blipsFor(seq[b % seq.length], t, barDur);
      } : null,
      onStep: onTick,
      onStop: () => { clearNow(); },
    };
  }
  /** A bar's syllables as blips over the beat, each at its moment in the bar (triplets too). */
  function blipsFor(ri, t, barDur) {
    const R = rows[ri];
    if (!R || R.type !== 'bar') return;
    const v = barView(R.cells), N = R.cells.length;
    R.cells.forEach((c, k) => { if (c.trim()) audio.blipAt(t + (k / N) * barDur, v.cls[k] === 's1'); });
  }

  /** Hear one bar: twice over its drums (or a click), its words as blips, the playhead on it. */
  function hearBar(r) {
    stopPlayer();
    if (T.drums || T.click) { T.drums = T.click = false; updateTransportUI(); }
    const cfg = transportCfg(true), N = rows[r].cells.length;
    audio.play({
      ...cfg, kind: 'bar', bars: 2, loop: false, beat: null,
      click: !cfg.getBar, // an imported beat with the drums off: a click keeps the time
      getBar: cfg.getBar ? () => barSteps(f, r) : null,
      words: (b, t, barDur) => blipsFor(r, t, barDur),
      onStep: (b, k) => { if (b >= 0) showStep(r, Math.floor((k * N) / 16)); },
      onStop: () => clearNow(),
    });
  }

  /**
   * Tap a cadence in: a bar of clicks counts you in, then you tap a bar of rhythm over the beat.
   * The taps (minus your headphone delay) snap to the bar's grid; lay its words on it, use it as
   * a guide to write into, or save it as a cadence.
   */
  function tapCadence(r) {
    stopPlayer();
    if (T.drums || T.click) { T.drums = T.click = false; updateTransportUI(); }
    const R = rows[r], N = R.cells.length, barDur = 240 / f.bpm, text = barView(R.cells).text;
    let taps = [], steps = [], running = false;
    const sh = sheet({
      title: 'Tap a cadence',
      html: `<p class="msg">A bar of clicks counts you in — then tap the rhythm for one bar, over the beat. Don’t think about words yet.</p>
        <button class="tapbig" id="ttap" disabled>Tap the rhythm</button>
        <div class="tdots" id="tdots">${ed.flowDots([], N)}</div>
        <p class="src" id="tres">${N === 16 ? '16ths' : N === 12 ? 'Triplets' : 'Fast triplets'} · ${f.bpm} BPM</p>
        <div class="sheet-actions"><button class="btn primary" id="tgo">Start</button></div>
        <div id="tuse" hidden>
          ${text ? '<button class="btn block" data-a="tlay">Lay this bar’s words on it</button>' : ''}
          <button class="btn block" data-a="tguide">Use it as a guide to write into</button>
          <button class="btn block" data-a="tsave">Save it as a cadence</button>
        </div>`,
      actions: {
        tlay: () => { sh.close(); R.cells = SH.applyFlow(text, steps, N); commit(); toast('Words laid on your cadence', { label: 'Undo', fn: ed.undo }); },
        tguide: () => { sh.close(); R.guide = steps; commit(); activate(r, steps[0]); toast('Guide set — type, and each word lands in the next slot', { label: 'Undo', fn: ed.undo }); },
        tsave: async () => {
          sh.close();
          const name = await ask({ title: 'Name this cadence', value: `Cadence ${S.flows.length + 1}`, ok: 'Save' });
          if (!name) return;
          S.flows.unshift({ id: FP.uid(), name, steps, n: N, user: true });
          db.put('kv', { id: 'flows', list: S.flows });
          toast('Saved — find it under Rhythm in any bar’s ⋯ menu');
        },
      },
    });
    const el = sh.el, tap = $('#ttap', el), go = $('#tgo', el), res = $('#tres', el);
    const finish = () => {
      if (!running) return;
      running = false;
      tap.disabled = true;
      go.disabled = false;
      go.textContent = 'Tap again';
      const bar0 = audio.timeline().log.find((e) => e.bar === 0 && e.step === 0);
      steps = bar0 ? FP.cadence.fromTaps(taps.map((t) => t - bar0.t), barDur, N) : [];
      $('#tdots', el).innerHTML = ed.flowDots(steps, N);
      if (!steps.length) { res.textContent = 'No taps landed in the bar — press Start and tap after the count-in.'; $('#tuse', el).hidden = true; return; }
      res.textContent = `${plural(steps.length, 'hit')} · ${N === 16 ? '16ths' : N === 12 ? 'triplets' : 'fast triplets'}`;
      $('#tuse', el).hidden = false;
      buzz(12);
    };
    go.addEventListener('click', () => {
      if (running) return;
      running = true;
      taps = [];
      go.disabled = true;
      tap.disabled = false;
      $('#tuse', el).hidden = true;
      res.textContent = 'Listen… four clicks, then tap your rhythm';
      const cfg = transportCfg(true);
      audio.play({
        ...cfg, kind: 'tap', bars: 1, loop: false, countIn: 1, click: true, beat: null, words: null,
        getBar: cfg.getBar ? () => barSteps(f, r) : null,
        onStep: (b) => { if (b === 0) res.textContent = 'Tap!'; },
        onStop: finish,
      });
    });
    tap.addEventListener('pointerdown', (e) => {
      if (!running) return;
      e.preventDefault();
      // when it was heard: the touch's own time, minus the speaker / headphone delay
      taps.push(audio.now() - Math.max(0, performance.now() - e.timeStamp) / 1000 - audio.latency());
      tap.classList.remove('hit'); void tap.offsetWidth; tap.classList.add('hit');
    });
    sh.onclose = () => { if (running) { running = false; audio.stop(); } };
  }
  function startTransport(countIn = 0) {
    // from the timeline's choice: where to start, and a stretch to go round (not while recording)
    const tk = trackReady(), from = tk && sel ? sel.from : 0;
    const loop = tk && sel && sel.to != null && looping && !recOn ? { from: sel.from, to: sel.to } : null;
    firstBar = from;
    const cfg = transportCfg(T.drums, { from, loop });
    E.spb = cfg.stepsPerBeat;
    audio.play({ ...cfg, countIn });
    showSel();
  }
  /** After an export: a demo with every other step done is one tap from Done. */
  function doneNudge() {
    const next = finishNext(f);
    if (next && next.id === 'done') setTimeout(() => toast('Every step done — mark it Done?', { label: 'Done', fn: async () => { f.status = 'done'; await saveNow('files', f); toast(`“${f.title}” is done`); } }), 400);
  }
  /**
   * Record one section: a bar of clicks, then just its bars over the beat; the recording stops at
   * its last bar (with a moment for the last word). The take is named for the section.
   */
  async function recordSection(a, z, title) {
    const seq = barLines(f);
    const i0 = seq.findIndex((r) => r >= a);
    let i1 = -1;
    seq.forEach((r, i) => { if (r <= z) i1 = i; });
    if (i0 < 0 || i1 < i0) { toast('No bars here to record'); return; }
    if (recOn) await finishRec();
    if (!rec.supported()) { toast('Recording needs HTTPS or localhost'); return; }
    stopPlayer();
    audio.stop();
    try {
      await rec.start((lvl, t) => {
        const b = $('#drec');
        if (!b) return;
        if (!counting) $('#rlabel').textContent = fmtDur(t);
        b.querySelector('i').style.transform = `scale(${1 + Math.min(0.7, lvl * 5)})`;
      });
    } catch (e) {
      toast('Microphone blocked — allow access to record');
      return;
    }
    recOn = true;
    recSec = title;
    setRecUI(true);
    counting = S.settings.countIn !== false;
    T.drums = true; autoDrums = true;
    firstBar = i0;
    const cfg = transportCfg(true, { from: i0 }), me = {};
    E.spb = cfg.stepsPerBeat;
    audio.play({
      ...cfg, bars: i1 + 1, loop: false, countIn: counting ? 1 : 0,
      onStop: () => { clearNow(); if (recOn && recSec === title && !me.done) { me.done = true; setTimeout(() => { if (recOn && recSec === title) finishRec(); }, 600); } },
    });
    updateTransportUI();
    if (wantWords()) {
      hearing = voice.start(audio.now, showHeard);
      if (hearing) showHeard('');
    }
    toast(`Recording ${title} — it stops after its last bar`);
  }
  /**
   * Rehearse: rows a..z looped over the beat, their words big on the screen and lit as the beat
   * reaches them (karaoke), so you learn the cadence before you record. Words as blips is optional;
   * mostly you rap along. Returns { close }.
   */
  function rehearse(a, z, title) {
    const seq = barLines(f);
    const i0 = seq.findIndex((r) => r >= a);
    let i1 = -1;
    seq.forEach((r, i) => { if (r <= z) i1 = i; });
    if (i0 < 0 || i1 < i0) { toast('No bars here to rehearse'); return null; }
    finishRec();
    finishMark(f, 'rehearsed');
    stopPlayer();
    T.drums = T.click = false;
    audio.stop();
    updateTransportUI();
    const el = document.createElement('div');
    el.className = 'rehm';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Rehearse');
    const line = (r) => rows[r].cells.map((c, k) => (c.trim() ? `<span data-k="${k}">${esc(c.trim().replace(/-$/, ''))}</span>${/-$/.test(c.trim()) ? '' : ' '}` : '')).join('');
    el.innerHTML = `<div class="fm-top"><span class="rh-t">${esc(title || 'Rehearse')}</span><span class="grow"></span>
        <button class="fm-goal" id="rhblip" aria-pressed="${!!S.settings.rehearseBlips}">${S.settings.rehearseBlips ? 'Blips on' : 'Blips off'}</button>
        <button class="btn" id="rhdone">Done</button></div>
      <div class="rh-page" id="rhpage">${seq.slice(i0, i1 + 1).map((r, i) => `<p class="rh-l" data-r="${r}"><span class="fm-n">${i + 1}</span><span class="rh-w">${line(r) || '<i>(rest)</i>'}</span></p>`).join('')}</div>
      <p class="rh-hint">Looping ${plural(i1 - i0 + 1, 'bar')} · rap along as the words light up</p>`;
    document.body.appendChild(el);
    document.body.classList.add('flowing');
    let cur = null, closed = false;
    const light = (b, k) => {
      if (closed || b < i0) return;
      const r = seq[b % seq.length], R = rows[r];
      if (!R) return;
      const p = el.querySelector(`.rh-l[data-r="${r}"]`);
      if (p !== cur) {
        if (cur) { cur.classList.remove('now'); cur.querySelectorAll('span[data-k]').forEach((x) => x.classList.remove('sung', 'on')); }
        cur = p;
        if (p) { p.classList.add('now'); p.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); }
      }
      if (!p) return;
      const at = Math.floor((k * R.cells.length) / 16);
      p.querySelectorAll('span[data-k]').forEach((x) => { const kk = +x.dataset.k; x.classList.toggle('sung', kk < at); x.classList.toggle('on', kk === at); });
    };
    const start = () => {
      const cfg = transportCfg(true, { from: i0, loop: { from: i0, to: i1 + 1 } });
      audio.play({
        ...cfg,
        click: !cfg.getBar && !cfg.beat, // no drums and no beat: a click keeps the time
        words: S.settings.rehearseBlips ? (b, t, barDur) => blipsFor(seq[b % seq.length], t, barDur) : null,
        onStep: light,
        onStop: () => {},
      });
    };
    start();
    const wake = navigator.wakeLock ? navigator.wakeLock.request('screen').catch(() => null) : Promise.resolve(null);
    function close() {
      if (closed) return;
      closed = true;
      audio.stop();
      wake.then((l) => l && l.release().catch(() => {}));
      document.body.classList.remove('flowing');
      el.remove();
      clearNow();
      updateTransportUI();
    }
    el.querySelector('#rhdone').addEventListener('click', close);
    el.querySelector('#rhblip').addEventListener('click', (e) => {
      S.settings.rehearseBlips = !S.settings.rehearseBlips;
      saveSettings();
      e.currentTarget.textContent = S.settings.rehearseBlips ? 'Blips on' : 'Blips off';
      e.currentTarget.setAttribute('aria-pressed', String(!!S.settings.rehearseBlips));
      audio.stop();
      start();
    });
    onLeave(close);
    return { close };
  }

  /** Apply T to the audio engine. restart = the bar structure changed. */
  function syncTransport(restart, countIn) {
    if (audio.state().kind === 'take') stopPlayer();
    if (!T.drums && !T.click) audio.stop();
    else if (audio.state().playing && !restart) audio.update({ click: T.click, accent: S.settings.accent });
    else startTransport(countIn);
    updateTransportUI();
  }

  // ----- imported beat ("track"): an audio loop that replaces or layers over the drums -----
  const tracks = new Map(); // beat id → { rec, buf }
  const trackReady = () => (f.track && tracks.get(f.track.id)) || null;
  async function loadTrack() {
    if (!f.track || tracks.has(f.track.id)) return;
    const rec0 = (beatsCache && beatsCache.find((x) => x.id === f.track.id)) || await db.get('beats', f.track.id);
    if (!rec0) { delete f.track; saveSoon('files', f); return; }
    try { tracks.set(rec0.id, { rec: rec0, buf: await audio.decode(rec0.blob) }); } catch (e) { toast('Couldn’t load this song’s beat'); }
    readBeat(tracks.get(rec0.id)); // beats read by an older analysis, or never
    if (!ed.gone) { paintAll(); if (S.panel === 'beat') PBeat(); }
  }
  function updateTransportUI() {
    const pb = $('#dplay');
    if (pb) {
      pb.classList.toggle('on', T.drums);
      pb.querySelector('.dk-ic').innerHTML = icon(T.drums ? 'stop' : 'play');
      pb.querySelector('.dk-l').textContent = T.drums ? 'Stop' : looping && sel ? 'Loop' : 'Play';
      const tp = $('#tlplay');
      if (tp) tp.innerHTML = `${icon(T.drums ? 'stop' : 'play', 'sm')}${T.drums ? 'Stop' : 'Play'}`;
      pb.setAttribute('aria-label', T.drums ? 'Stop beat' : 'Play beat');
    }
    const mb = $('.metro-btn');
    if (mb) mb.classList.toggle('on', T.click);
    const bc = $('#bclick');
    if (bc) bc.checked = T.click;
  }
  VA.dplay = () => {
    stopPlayer();
    T.drums = !T.drums;
    autoDrums = false;
    syncTransport(true);
  };

  return { PBeat, PTakes, syncTransport, updateTransportUI, stopPlayer, finishRec, loadTrack, hearBar, tapCadence, hitsFor, sayTake, rehearse, recordSection };
}
