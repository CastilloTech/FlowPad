// =====================================================================
// Flow mode: write without stopping
// =====================================================================
// A plain page over the looping beat: type a line, Enter, the next bar. No grid, counts, colours,
// tips or messages while you're in it, and the lines you've written are locked — Backspace only
// reaches the one you're on, so there's nothing to go back and pick at. Every line lands in the
// song as a bar the moment you finish it (spread evenly over its steps), so nothing is lost if you
// leave. Stop typing for a moment and a few rhymes for your last word fade in under your line.
// Or say it: rap over the loop and your words are written down, a line per bar of the beat — and
// recorded, so they land on the steps you actually said them on, and the take is kept.
// A soft goal (bars or minutes) fills a thin line at the top. When you're done, the harvest:
// pick the lines that hit and copy them on.

/** Open Flow mode on the editor `ed`. Returns { close }; onClose runs once it's closed. */
function flowMode(ed, { syncTransport, stopPlayer, updateTransportUI, sayTake, onClose }) {
  const { f, rows } = ed;
  // written: bars put in the song · shown: lines on the page (a recorded Say it shows them first, writes them after)
  let written = 0, shown = 0, firstRow = -1, rhymeT = 0, rhymeReq = 0, lock = null, closed = false;
  // the beat plays underneath; if it wasn't playing, it stops again when you're done
  const wasPlaying = T.drums;
  const canSay = FP.voice.supported();

  const el = document.createElement('div');
  el.className = 'flowm';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Flow mode');
  el.innerHTML = `<div class="fm-top">
      <span class="fm-bar" id="fmbar">Bar 1</span><span class="fm-beat" id="fmbeat" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <span class="grow"></span>
      <button class="fm-goal" id="fmgoal" aria-label="Goal for this session"></button>
      ${canSay ? `<button class="icon-btn" id="fmsay" aria-label="Say it: your words written down as you rap">${icon('mic')}</button>` : ''}
      <button class="icon-btn" id="fmplay"></button>
      <button class="btn" id="fmdone">Done</button>
    </div>
    <div class="fm-prog" id="fmprog" hidden><i></i></div>
    <div class="fm-page" id="fmpage">
      <p class="fm-intro" id="fmintro">Write without stopping. <b>Enter</b> starts the next bar. Don’t fix anything — shape it after.${canSay ? ' Or tap the mic and rap it.' : ''}</p>
      <div id="fmlines"></div>
      <textarea class="fm-in" id="fmin" rows="1" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="enter" aria-label="The line you're writing"></textarea>
      <p class="fm-note" id="fmnote" hidden></p>
      <div class="fm-rhy" id="fmrhy" aria-label="Rhymes for your last word"></div>
    </div>`;
  document.body.appendChild(el);
  document.body.classList.add('flowing');
  const $f = (s) => el.querySelector(s);
  const inp = $f('#fmin'), page = $f('#fmpage'), rhy = $f('#fmrhy');
  const note = (t) => { $f('#fmnote').textContent = t || ''; $f('#fmnote').hidden = !t; };

  // ----- the beat -----
  const showPlay = () => { $f('#fmplay').innerHTML = icon(T.drums ? 'stop' : 'play'); $f('#fmplay').setAttribute('aria-label', T.drums ? 'Stop the beat' : 'Play the beat'); };
  function setBeat(on) {
    if (T.drums === on) return;
    stopPlayer();
    T.drums = on;
    syncTransport(true);
    showPlay();
  }
  setBeat(true);
  showPlay();
  $f('#fmplay').addEventListener('click', () => { setBeat(!T.drums); if (!saying) inp.focus(); });
  const dots = [...el.querySelectorAll('#fmbeat i')];
  const now = () => FP.audio.now(); // the audio clock: what speech recognition and a recording are stamped on
  const barStarts = []; // [time, n]: when each bar of the beat began (n counts up, loops or not)
  let barN = 0;
  ed.flowTick = (b, k) => {
    if (k % 4 === 0) dots.forEach((d, i) => d.classList.toggle('on', i === k / 4));
    if (k !== 0) return;
    barStarts.push([now(), ++barN]);
    if (barStarts.length > 64) barStarts.shift();
    // saying it: a bar the beat has moved past (with nothing more heard for it) is a line
    if (saying && pend && pend.bar != null && pend.bar < barN - 1) flush();
  };

  // ----- the screen stays on -----
  const wake = async () => { try { if (navigator.wakeLock && !closed) lock = await navigator.wakeLock.request('screen'); } catch (e) { /* not allowed: carry on */ } };
  const onVis = () => { if (document.visibilityState === 'visible') wake(); };
  document.addEventListener('visibilitychange', onVis);
  wake();

  // ----- a soft goal: a thin line fills, no fuss when it's full -----
  const GOALS = [null, { bars: 16 }, { bars: 32 }, { min: 10 }];
  let goalI = clamp(S.settings.flowGoal ?? 1, 0, GOALS.length - 1);
  const t0 = Date.now();
  function showGoal() {
    const g = GOALS[goalI], p = !g ? 0 : g.bars ? shown / g.bars : (Date.now() - t0) / (g.min * 60000);
    const met = !!g && p >= 1;
    $f('#fmgoal').textContent = !g ? 'No goal' : `${g.bars ? `${g.bars} bars` : `${g.min} min`}${met ? ' ✓' : ''}`;
    $f('#fmgoal').classList.toggle('met', met);
    $f('#fmprog').hidden = !g;
    $f('#fmprog').classList.toggle('met', met);
    $f('#fmprog i').style.width = `${Math.min(1, p) * 100}%`;
  }
  $f('#fmgoal').addEventListener('click', () => {
    goalI = (goalI + 1) % GOALS.length;
    S.settings.flowGoal = goalI;
    saveSettings();
    showGoal();
    if (!saying) inp.focus();
  });
  const goalT = setInterval(showGoal, 5000);
  showGoal();

  // ----- writing -----
  /** Where this session's bars go: from the top of an empty song, or after a "Flow" label at the end. */
  function startHere() {
    if (!rows.some((r) => r.type === 'bar' && r.cells.some((c) => c.trim()))) {
      rows.length = 0; // an empty song: its blank bars make way
      ed.cur = null;
    } else {
      const n = rows.filter((r) => r.type === 'label' && /^Flow( \d+)?$/.test(r.text)).length;
      if (rows[rows.length - 1].type !== 'blank') rows.push({ type: 'blank' });
      rows.push({ type: 'label', text: `Flow ${n + 1}` });
    }
    firstRow = rows.length;
  }
  function addLine(text) {
    const line = text.replace(/\s+/g, ' ').trim();
    if (!line) return;
    if (firstRow < 0) startHere();
    rows.push({ type: 'bar', cells: SH.spreadCells(line, 'even'), pat: null });
    ed.commit();
    written++;
    showLine(line);
  }
  /** A line on the page (locked), the bar counter and the goal moving on. */
  function showLine(text) {
    const line = text.replace(/\s+/g, ' ').trim();
    if (!line) return;
    shown++;
    const p = document.createElement('p');
    p.className = 'fm-l';
    p.textContent = line;
    $f('#fmlines').appendChild(p);
    $f('#fmintro').hidden = true;
    $f('#fmbar').textContent = `Bar ${shown + 1}`;
    showGoal();
  }
  const keepInView = () => { page.scrollTop = page.scrollHeight; };
  const grow = () => { inp.style.height = 'auto'; inp.style.height = `${inp.scrollHeight}px`; };
  function next() {
    addLine(inp.value);
    inp.value = '';
    grow();
    keepInView();
    hideRhymes();
  }
  inp.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') { e.preventDefault(); next(); }
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); next(); }
    else if (e.key === 'Escape') close();
  });
  inp.addEventListener('input', () => {
    // pasted lines (or a keyboard that slips a line break through): each becomes a bar
    if (inp.value.includes('\n')) {
      const parts = inp.value.split('\n');
      inp.value = parts.pop();
      parts.forEach(addLine);
      keepInView();
    }
    grow();
    hideRhymes();
    clearTimeout(rhymeT);
    rhymeT = setTimeout(showRhymes, 2500);
  });

  // ----- rhymes, when you pause: quiet, under your line, never in the way -----
  function lastWord() {
    const src = inp.value.trim() || ($f('#fmlines').lastElementChild || {}).textContent || '';
    const m = src.match(/([A-Za-z']+)[^A-Za-z']*$/);
    return m ? m[1] : '';
  }
  async function showRhymes() {
    const w = lastWord();
    if (!w || closed) return;
    const my = ++rhymeReq;
    // a few rhymes for the last word, and a few multis for the last two ("pen tight" → "then fight")
    const tail = (inp.value.trim() || ($f('#fmlines').lastElementChild || {}).textContent || '').match(/[A-Za-z']+/g) || [];
    let r, m;
    try { [r, m] = await Promise.all([words.rhymes(w, 'perfect'), words.multis(tail.slice(-2).join(' '))]); } catch (e) { return; }
    if (my !== rhymeReq || closed) return;
    const list = r.list.filter((x) => !x.word.includes(' ') && x.word.toLowerCase() !== w.toLowerCase()).slice(0, 5);
    const multi = m.list.slice(0, 3);
    if (!list.length && !multi.length) return;
    rhy.innerHTML = [...list.map((x) => ({ ...x, m: false })), ...multi.map((x) => ({ ...x, m: true }))]
      .map((x) => `<button class="fm-rw${x.m ? ' multi' : ''}" data-w="${esc(x.word)}">${esc(x.word)}</button>`).join('');
    rhy.classList.add('show');
  }
  function hideRhymes() { rhymeReq++; rhy.classList.remove('show'); }
  // tapping one adds it to your line, and the keyboard stays up
  rhy.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-w]')) e.preventDefault(); });
  rhy.addEventListener('click', (e) => {
    const b = e.target.closest('[data-w]');
    if (!b) return;
    inp.value = `${inp.value.replace(/\s+$/, '')}${inp.value.trim() ? ' ' : ''}${b.dataset.w} `;
    grow();
    hideRhymes();
    inp.focus();
  });

  // ----- say it: rap over the loop, and the words come out a line per bar -----
  // The browser's speech recognition hands over a phrase at a time, a beat or so after it's said.
  // Its words are spread back over when it was said, and the bar of the beat each one falls in
  // says which line it's on.
  let saying = false, pend = null, take = null; // pend: { bar, words } — the line being said · take: the recording, if there is one
  const laid = new Set();
  const barAt = (t) => { let n = null; for (const [s, b] of barStarts) { if (s <= t) n = b; else break; } return n; };
  function flush() {
    if (!pend) return;
    // recording: the line shows now, and goes into the song with its real timing when you stop
    if (take) showLine(pend.words.join(' ')); else addLine(pend.words.join(' '));
    pend = null;
    keepInView();
  }
  function layPhrase(p) {
    laid.add(p);
    const ws = p.text.trim().split(/\s+/).filter(Boolean);
    if (!ws.length) return;
    const a = p.tFirst - 0.7, z = Math.max(a + 0.1, p.tLast - 0.3);
    ws.forEach((w, i) => {
      const bar = barStarts.length ? barAt(a + ((z - a) * (i + 0.5)) / ws.length) : null;
      if (pend && pend.bar !== bar) flush();
      if (!pend) pend = { bar, words: [] };
      pend.words.push(w);
    });
    if (!barStarts.length) flush(); // no beat to go by: a phrase is a line
  }
  function heard(text, list) {
    for (const p of list) { if (laid.has(p)) continue; if (!p.final) break; layPhrase(p); }
    const live = list.filter((p) => !laid.has(p)).map((p) => p.text.trim()).filter(Boolean).join(' ');
    inp.value = [pend ? pend.words.join(' ') : '', live].filter(Boolean).join(' ');
    grow();
    keepInView();
  }
  const showSay = () => {
    const b = $f('#fmsay');
    if (!b) return;
    b.classList.toggle('on', saying);
    b.setAttribute('aria-pressed', String(saying));
    b.innerHTML = icon(saying ? 'stop' : 'mic');
  };
  async function startSaying() {
    if (!S.settings.flowSayOk) {
      const ok = await confirmBox({ title: 'Say it', message: 'Rap over the beat and FlowPad writes your words down, a line per bar. It uses the browser’s speech recognition, which may send audio to Google, Apple or Microsoft. Headphones keep the beat out of the mic.', ok: 'Start' });
      if (!ok || closed) return;
      S.settings.flowSayOk = true;
      saveSettings();
    }
    next(); // what you'd typed counts first
    laid.clear();
    pend = null;
    take = sayTake ? await sayTake(heard) : null;
    if (closed) { if (take) take.stop(); return; }
    if (take && !take.listening) note('Recording — but speech recognition isn’t available here, so the take is kept without words.');
    else if (!take && !FP.voice.start(now, heard)) { note('Speech recognition isn’t available in this browser.'); return; }
    saying = true;
    inp.readOnly = true;
    inp.blur();
    el.classList.add('saying');
    if (!take || take.listening) note(`Listening${take ? ' and recording' : ''} — rap over the beat. Each bar becomes a line.`);
    showSay();
  }
  async function stopSaying() {
    saying = false;
    el.classList.remove('saying');
    showSay();
    if (take) {
      // the recording: its words onto the steps they were said on, in bars after this session's label
      const t = take;
      flush();
      take = null;
      inp.value = '';
      note('Writing your words onto the steps…');
      const fresh = firstRow < 0;
      if (fresh) startHere();
      let r;
      try { r = await t.stop(); } catch (e) { r = { bars: 0, error: 'failed' }; } // never leave you locked out of typing
      written += r.bars;
      if (!r.bars && fresh) {
        // nothing came of it: no empty "Flow" label left behind (and an emptied song gets its bar back)
        if (rows[firstRow - 1] && rows[firstRow - 1].type === 'label') rows.splice(firstRow - (rows[firstRow - 2] && rows[firstRow - 2].type === 'blank' ? 2 : 1));
        if (!rows.length) rows.push(newBarRow());
        firstRow = -1;
        ed.commit();
      }
      inp.readOnly = false;
      grow();
      note(r.bars ? '' : r.error === 'failed' ? 'Something went wrong writing the words — the take may still be in Takes.' : r.error === 'not-allowed' || r.error === 'service-not-allowed' ? 'Speech recognition isn’t allowed — the take is saved in Takes.' : 'No words heard — the take is saved in Takes.');
      return;
    }
    const r = await FP.voice.stop();
    r.phrases.forEach((p) => { if (!laid.has(p)) layPhrase(p); }); // the last words, heard late
    flush();
    inp.value = '';
    inp.readOnly = false;
    grow();
    note(r.error === 'not-allowed' || r.error === 'service-not-allowed' ? 'The mic isn’t allowed — check the browser’s settings for this site.' : r.error ? 'Speech recognition stopped.' : '');
  }
  if (canSay) $f('#fmsay').addEventListener('click', () => (saying ? stopSaying() : startSaying()));

  // ----- done: then the harvest -----
  async function close() {
    if (closed) return;
    closed = true;
    if (saying) await stopSaying();
    addLine(inp.value); // the line you were on counts too
    clearTimeout(rhymeT);
    clearInterval(goalT);
    document.removeEventListener('visibilitychange', onVis);
    if (lock) lock.release().catch(() => {});
    ed.flowTick = null;
    if (!wasPlaying && T.drums) { T.drums = false; syncTransport(); }
    updateTransportUI();
    document.body.classList.remove('flowing');
    el.remove();
    if (onClose) onClose();
    if (ed.gone || !written) return;
    const b = ed.blkEl(firstRow);
    if (b) b.scrollIntoView({ block: 'start' });
    if (written >= 2) harvestSheet(ed, firstRow, rows.length - 1, `${plural(written, 'bar')} written`);
    else toast(`${plural(written, 'bar')} written — shape it with the bar’s ⋯ → Rhythm`);
  }
  $f('#fmdone').addEventListener('click', close);

  inp.focus();
  return { close };
}

/**
 * The harvest: rows a..z of the song, as lines to pick from — rhymes and multi-syllable runs you
 * made without trying, marked. The picked lines are copied (the rest stays where it is) into a new
 * song or a new section of this one.
 */
function harvestSheet(ed, a, z, title) {
  const lines = ed.linesFor(a, z);
  if (!lines.length) { toast('No written lines here yet'); return; }
  const picked = new Set();
  const rhymes = lines.filter((l) => l.rhyme).length, multis = lines.filter((l) => l.multi).length;
  const found = [rhymes && `${plural(rhymes, 'line')} with rhymes`, multis && `${multis} with multi-syllable rhymes`].filter(Boolean).join(', ');
  const sh = sheet({
    title: title || 'Harvest',
    cls: 'harvest',
    html: `<p class="msg">Tap the lines that hit — they’re copied on, and everything stays here too.${found ? ` You made ${found} without trying.` : ''}</p>
      <div class="hv" id="hv">${lines.map((l, i) => `<button class="hv-l bline" data-i="${i}" aria-pressed="false">${l.html}${l.multi ? '<span class="hv-tag">multi</span>' : ''}</button>`).join('')}</div>
      <div class="sheet-actions"><button class="btn" data-a="hvhere" disabled>New section</button><button class="btn primary" data-a="hvnew" disabled>New song</button></div>`,
    actions: {
      hvhere: async () => {
        const pick = chosen();
        const name = await ask({ title: 'Name the section', value: 'Verse', ok: 'Add' });
        if (!name || ed.gone) return;
        sh.close();
        const rows = ed.rows;
        if (rows.length && rows[rows.length - 1].type !== 'blank') rows.push({ type: 'blank' });
        rows.push({ type: 'label', text: name });
        const at = rows.length;
        pick.forEach((l) => rows.push({ type: 'bar', cells: [...rows[l.r].cells], pat: null }));
        ed.commit();
        const b = ed.blkEl(at - 1);
        if (b) b.scrollIntoView({ block: 'start', behavior: 'smooth' });
        toast(`${plural(pick.length, 'line')} copied to “${name}”`, { label: 'Undo', fn: ed.undo });
      },
      hvnew: async () => {
        const pick = chosen(), f = ed.f;
        const name = await ask({ title: 'Name the new song', value: f.title === 'Untitled' ? 'Harvest' : `${f.title} (harvest)`, ok: 'Create' });
        if (!name) return;
        sh.close();
        const nf = normFile({
          id: FP.uid(), projectId: f.projectId, folderId: f.folderId, title: name, created: Date.now(), updated: Date.now(),
          bpm: f.bpm, swing: f.swing, beat: { def: f.beat.def, bars: {} },
          sheet: pick.map((l) => ({ type: 'bar', cells: [...ed.rows[l.r].cells], pat: null })), text: pick.map((l) => l.text).join('\n'),
        });
        if (f.track) nf.track = { ...f.track }; // the same beat
        S.files.push(nf);
        await saveNow('files', nf);
        toast(`${plural(pick.length, 'line')} copied to “${nf.title}”`, { label: 'Open', fn: () => go(`#/e/${nf.id}`) });
      },
    },
  });
  const chosen = () => lines.filter((_, i) => picked.has(i));
  sh.el.querySelector('#hv').addEventListener('click', (e) => {
    const b = e.target.closest('.hv-l');
    if (!b) return;
    const i = +b.dataset.i, on = !picked.has(i);
    if (on) picked.add(i); else picked.delete(i);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    buzz(on ? 8 : 4);
    const n = picked.size;
    sh.el.querySelectorAll('[data-a="hvhere"], [data-a="hvnew"]').forEach((x) => { x.disabled = !n; });
    sh.el.querySelector('[data-a="hvhere"]').textContent = n ? `${plural(n, 'line')} → new section` : 'New section';
    sh.el.querySelector('[data-a="hvnew"]').textContent = n ? `${plural(n, 'line')} → new song` : 'New song';
  });
}
