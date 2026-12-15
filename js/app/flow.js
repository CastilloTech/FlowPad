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
// A goal (bars, minutes, or the day's rule-of-100 bars) fills a thin line at the top; it turns
// warmer close to the end, and when you reach it the phone buzzes, a chime plays and a note says
// so, then gets out of the way. The line you're typing sits in a box with its bar number, and the
// lines above are numbered too. With a song brief, stalling for a few seconds brings up a prompt
// from it (the topic, the hook, a key word). When you're done, the harvest: pick the lines that hit.

/** Open Flow mode on the editor `ed`. Returns { close }; onClose runs once it's closed. */
function flowMode(ed, { syncTransport, stopPlayer, updateTransportUI, sayTake, onClose, at = null, goal = null }) {
  const { f, rows } = ed;
  // into a section: its label row (it can move as bars go in above it, so kept as the row itself)
  const sec = at != null && rows[at] && rows[at].type === 'label' ? rows[at] : null;
  const secRange = () => { const a = rows.indexOf(sec); let z = a; while (z + 1 < rows.length && rows[z + 1].type !== 'label') z++; return [a, z]; };
  // written: bars put in the song · shown: lines on the page (a recorded Say it shows them first, writes them after)
  let written = 0, shown = 0, firstRow = -1, rhymeT = 0, rhymeReq = 0, lock = null, closed = false;
  // the beat plays underneath; if it wasn't playing, it stops again when you're done
  const wasPlaying = T.drums;
  const canSay = FP.voice.supported() && !sec; // Say it writes at the end of the song: not into a section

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
    <div class="fm-day" id="fmday"></div>
    <div class="fm-hit" id="fmhit" role="status" aria-live="polite"></div>
    <div class="fm-page" id="fmpage">
      <p class="fm-intro" id="fmintro">${sec ? `Into <b>${esc(sec.text)}</b>: each line fills its next empty bar. ` : ''}Write without stopping. <b>Enter</b> starts the next bar. Don’t fix anything — shape it after.${canSay ? ' Or tap the mic and rap it.' : ''}${hasBrief(f) ? `<span class="fm-about">${esc(briefLine(f))}</span>` : ''}</p>
      <div id="fmlines"></div>
      <p class="fm-prompt" id="fmprompt" aria-live="polite"></p>
      <div class="fm-cur" id="fmcur"><span class="fm-n" id="fmn" aria-hidden="true">1</span><textarea class="fm-in" id="fmin" rows="1" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="enter" placeholder="Type bar 1 here" aria-label="Bar 1: the line you're writing"></textarea></div>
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
    // the box you type in breathes on each new bar of the beat
    const box = $f('#fmcur');
    if (box && !calm()) { box.classList.remove('pulse'); void box.offsetWidth; box.classList.add('pulse'); }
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

  // ----- the goal: a thin line fills; near the end it warms up, and reaching it is a heads-up -----
  // today: the rule of 100 — bars written today (anywhere) against the daily target
  const GOALS = [null, { bars: 16 }, { bars: 32 }, { min: 10 }, { today: true }];
  let goalI = clamp(S.settings.flowGoal ?? 1, 0, GOALS.length - 1);
  const STD = GOALS.length; // goals after these are this session's own: the bars a section still needs
  if (goal) { GOALS.push({ bars: goal }); goalI = STD; }
  const t0 = Date.now();
  let wasMet = null, hitT = 0; // wasMet: null until the goal's first look, so one already reached doesn't announce itself
  const mmss = (ms) => { const sec = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
  function goalState() {
    const g = GOALS[goalI];
    if (!g) return null;
    if (g.bars) return { p: shown / g.bars, near: g.bars - shown <= 4, label: (met) => (met ? `${g.bars} bars ✓` : `${shown}/${g.bars} bars`), hit: `${g.bars} bars ✓ Keep going, or tap Done.` };
    if (g.min) { const left = g.min * 60000 - (Date.now() - t0); return { p: 1 - left / (g.min * 60000), near: left <= 60000, label: (met) => (met ? `${g.min} min ✓` : `${mmss(left)} left`), hit: `${g.min} minutes ✓ Keep going, or tap Done.` }; }
    const t = repTarget(), n = barsToday();
    return { p: n / t, near: t - n <= 4, label: (met) => (met ? `${t} today ✓` : `${n}/${t} today`), hit: `${t} bars today ✓ That’s your rule of 100.` };
  }
  function showGoal() {
    const g = goalState(), met = !!g && g.p >= 1;
    $f('#fmgoal').textContent = g ? g.label(met) : 'No goal';
    $f('#fmgoal').classList.toggle('met', met);
    $f('#fmgoal').classList.toggle('near', !!g && !met && g.near);
    $f('#fmprog').hidden = !g;
    $f('#fmprog').classList.toggle('met', met);
    $f('#fmprog').classList.toggle('near', !!g && !met && g.near);
    $f('#fmprog i').style.width = `${Math.min(1, Math.max(0, g ? g.p : 0)) * 100}%`;
    // the rule of 100, whatever the goal: bars left today (the "today" goal says it already)
    const day = $f('#fmday'), t = repTarget(), left = t - barsToday();
    day.hidden = !!(GOALS[goalI] && GOALS[goalI].today) || !!S.settings.repsHidden;
    day.textContent = left > 0 ? `${left} bars left today` : `${t} today ✓`;
    day.classList.toggle('met', left <= 0);
    if (wasMet === false && met) headsUp(g.hit);
    wasMet = met;
  }
  /** Reached: a buzz, a chime over the beat, and a note that fades — nothing to tap, nothing in the way. */
  function headsUp(text) {
    try { if (navigator.vibrate) navigator.vibrate([60, 80, 60]); } catch (e) { /* not allowed */ }
    try { audio.ui('bar'); } catch (e) { /* no sound */ }
    const h = $f('#fmhit');
    h.textContent = text;
    h.classList.add('show');
    clearTimeout(hitT);
    hitT = setTimeout(() => h.classList.remove('show'), 5000);
  }
  $f('#fmgoal').addEventListener('click', () => {
    goalI = (goalI + 1) % GOALS.length;
    if (goalI < STD) { S.settings.flowGoal = goalI; saveSettings(); }
    wasMet = null;
    showGoal();
    if (!saying) inp.focus();
  });
  const goalT = setInterval(showGoal, 1000);
  // the day's rule-of-100 target reached while flowing (whatever the goal): the same heads-up — messages are hidden here
  const onReps = (e) => { if (GOALS[goalI] && GOALS[goalI].today) return; headsUp(`${e.detail.target} bars today ✓ That’s your rule of 100.`); };
  window.addEventListener('fp:reps', onReps);
  showGoal();

  // ----- writing -----
  /** Where this session's bars go: from the top of an empty song, or after a "Flow" label at the end. */
  function startHere() {
    if (sec) { firstRow = rows.indexOf(sec) + 1; return; }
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
  /** A line into the song as a bar. From the bank: with its own rhythm, and not counted again. */
  function addLine(text, banked) {
    const line = text.replace(/\s+/g, ' ').trim();
    if (!line) return;
    if (firstRow < 0) startHere();
    const row = banked ? bankRow(banked) : { type: 'bar', cells: SH.spreadCells(line, 'even'), pat: null };
    if (sec) {
      // the section's next empty bar, or a new one after its last bar
      const [a, z] = secRange();
      let i = -1;
      for (let x = a + 1; x <= z; x++) if (rows[x].type === 'bar' && !rows[x].cells.some((c) => c.trim())) { i = x; break; }
      if (i >= 0) rows[i] = row;
      else {
        i = z + 1;
        while (i - 1 > a && rows[i - 1].type === 'blank') i--;
        rows.splice(i, 0, row);
        if (ed.cur && ed.cur.r >= i) ed.cur = { ...ed.cur, r: ed.cur.r + 1 };
      }
    } else rows.push(row);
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
    p.innerHTML = `<span class="fm-n" aria-hidden="true">${shown}</span><span class="fm-t"></span>`;
    p.lastChild.textContent = line;
    $f('#fmlines').appendChild(p);
    $f('#fmintro').hidden = true;
    numberLine();
    showGoal();
  }
  /** The box you type in: the next bar's number, and where to type it. */
  function numberLine() {
    const n = shown + 1;
    $f('#fmbar').textContent = `Bar ${n}`;
    $f('#fmn').textContent = n;
    inp.placeholder = saying ? 'Listening…' : `Type bar ${n} here`;
    inp.setAttribute('aria-label', `Bar ${n}: the line you're writing`);
  }
  const keepInView = () => { page.scrollTop = page.scrollHeight; };
  const grow = () => { inp.style.height = 'auto'; inp.style.height = `${inp.scrollHeight}px`; };
  function next() {
    if (inp.value.trim()) buzz(6); // a line down: a tiny tap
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
  // ----- stalled? the song brief (writing.js) prompts: its topic, hook, mood, a key word -----
  const prompts = FP.kit.briefPrompts(f.brief);
  let lastKey = Date.now(), promptI = 0;
  const promptEl = $f('#fmprompt');
  const hidePrompt = () => promptEl.classList.remove('show');
  const promptT = prompts.length ? setInterval(() => {
    if (closed || saying || Date.now() - lastKey < 7000 || promptEl.classList.contains('show')) return;
    promptEl.textContent = prompts[promptI++ % prompts.length];
    promptEl.classList.add('show');
  }, 1000) : 0;
  inp.addEventListener('input', () => { lastKey = Date.now(); hidePrompt(); });
  inp.addEventListener('input', () => {
    // pasted lines (or a keyboard that slips a line break through): each becomes a bar
    if (inp.value.includes('\n')) {
      const parts = inp.value.split('\n');
      inp.value = parts.pop();
      parts.forEach((x) => addLine(x));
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
    const banked = bankRhymes(w);
    if (!list.length && !multi.length && !banked.length) return;
    rhy.innerHTML = [...list.map((x) => ({ ...x, m: false })), ...multi.map((x) => ({ ...x, m: true }))]
      .map((x) => `<button class="fm-rw${x.m ? ' multi' : ''}" data-w="${esc(x.word)}">${esc(x.word)}</button>`).join('')
      + banked.map((b) => `<button class="fm-bk" data-bk="${b.id}">${icon('bank', 'sm')}<span>${esc(b.text)}</span></button>`).join('');
    rhy.classList.add('show');
  }
  function hideRhymes() { rhymeReq++; rhy.classList.remove('show'); }
  /** Up to two bars from your bank that end on a rhyme for w — your own lines, back when they fit. */
  function bankRhymes(w) {
    const k = syl.rhymeKey(w), ok = syl.offlineKey(w), here = new Set([...$f('#fmlines').querySelectorAll('.fm-t')].map((x) => x.textContent));
    if (!k) return [];
    return bankSorted().filter((b) => {
      const lw = lastWordOf(b.text);
      if (!lw || here.has(b.text) || syl.clean(lw) === syl.clean(w)) return false;
      const lk = syl.rhymeKey(lw);
      return lk === k || (k.startsWith('P:') !== lk.startsWith('P:') && syl.offlineKey(lw) === ok);
    }).slice(0, 2);
  }
  // tapping one adds it to your line, and the keyboard stays up
  rhy.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-w], [data-bk]')) e.preventDefault(); });
  rhy.addEventListener('click', (e) => {
    const bk = e.target.closest('[data-bk]');
    if (bk) {
      // a banked bar: what you were typing goes down first, then the bar from the bank as the next line
      const bar = bankBar(bk.dataset.bk);
      if (!bar) return;
      if (inp.value.trim()) next();
      addLine(bar.text, bar);
      bankUse(bar, f);
      keepInView();
      hideRhymes();
      inp.focus();
      return;
    }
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
    numberLine();
    if (!take || take.listening) note(`Listening${take ? ' and recording' : ''} — rap over the beat. Each bar becomes a line.`);
    showSay();
  }
  async function stopSaying() {
    saying = false;
    el.classList.remove('saying');
    showSay();
    numberLine();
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
    clearInterval(promptT);
    clearTimeout(hitT);
    if (isFreewrite(f)) {
      // a freewrite remembers how much and how long, for the Freewrites folder
      const fw = f.fw || { bars: 0, secs: 0 };
      f.fw = { bars: fw.bars + written, secs: fw.secs + Math.round((Date.now() - t0) / 1000) };
      saveSoon('files', f);
    }
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('fp:reps', onReps);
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
    const [ha, hz] = sec ? [rows.indexOf(sec) + 1, secRange()[1]] : [firstRow, rows.length - 1];
    if (written >= 2) harvestSheet(ed, ha, hz, `${plural(written, 'bar')} written`);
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
      <div class="hv-foot"><label class="hv-fit"><input type="checkbox" class="switch" id="hvfit" ${S.settings.harvestFit === false ? '' : 'checked'}><span>Fit to the beat <small>stressed syllables onto the kicks and snares</small></span></label>
      <p class="hv-n" id="hvn">Pick lines, then copy them to:</p>
      <div class="sheet-actions"><button class="btn" data-a="hvbank" disabled>${icon('bank', 'sm')}Bar bank</button><button class="btn" data-a="hvhere" disabled>New section</button><button class="btn primary" data-a="hvnew" disabled>New song</button></div>
      <button class="btn block hv-into" data-a="hvinto" disabled>${icon('flow', 'sm')}Into a song’s section…</button></div>`,
    actions: {
      hvbank: async () => {
        const pick = chosen();
        sh.close();
        // multi-syllable runs come tagged, so the bank sorts itself
        for (const l of pick) { const b = await bankAdd(ed.rows[l.r].cells, ed.f); if (l.multi) { b.tags = ['Multi']; await saveNow('bars', b); } }
        toast(`${plural(pick.length, 'line')} saved to the bar bank`, { label: 'Open', fn: () => go('#/b') });
      },
      hvinto: () => {
        const pick = chosen();
        sh.close();
        // fitted where they land, if the switch here says so
        intoSection(pick.map((l) => l.text), { title: `${plural(pick.length, 'line')} into…`, fit: fit() });
      },
      hvhere: async () => {
        const pick = chosen();
        const name = await ask({ title: 'Name the section', value: 'Verse', ok: 'Add' });
        if (!name || ed.gone) return;
        sh.close();
        const rows = ed.rows;
        if (rows.length && rows[rows.length - 1].type !== 'blank') rows.push({ type: 'blank' });
        rows.push({ type: 'label', text: name });
        const at = rows.length;
        // copies: already counted; fitted to the beat where they land, if asked
        pick.forEach((l) => { const i = rows.length; rows.push({ type: 'bar', cells: fit() ? ed.fitCells(l.text, i) : [...rows[l.r].cells], pat: null, c: 1 }); });
        ed.commit();
        const b = ed.blkEl(at - 1);
        if (b) b.scrollIntoView({ block: 'start', behavior: 'smooth' });
        toast(`${plural(pick.length, 'line')} copied to “${name}”${fit() ? ', fitted to the beat' : ''}`, { label: 'Undo', fn: ed.undo });
      },
      hvnew: async () => {
        const pick = chosen(), f = ed.f;
        const name = await ask({ title: 'Name the new song', value: f.title === 'Untitled' ? 'Harvest' : `${f.title} (harvest)`, ok: 'Create' });
        if (!name) return;
        sh.close();
        const nf = normFile({
          id: FP.uid(), projectId: f.projectId, folderId: f.folderId, title: name, created: Date.now(), updated: Date.now(),
          bpm: f.bpm, swing: f.swing, beat: { def: f.beat.def, bars: {} },
          sheet: pick.map((l, k) => ({ type: 'bar', cells: fit() ? ed.fitText(l.text, k, (pattern(f.beat.def) || {}).steps) : [...ed.rows[l.r].cells], pat: null, c: 1 })), text: pick.map((l) => l.text).join('\n'),
        });
        if (f.track) nf.track = { ...f.track }; // the same beat
        S.files.push(nf);
        await saveNow('files', nf);
        toast(`${plural(pick.length, 'line')} copied to “${nf.title}”${fit() ? ', fitted to the beat' : ''}`, { label: 'Open', fn: () => go(`#/e/${nf.id}`) });
      },
    },
  });
  const chosen = () => lines.filter((_, i) => picked.has(i));
  const fit = () => !!sh.el.querySelector('#hvfit')?.checked;
  sh.el.querySelector('#hvfit').addEventListener('change', (e) => { S.settings.harvestFit = e.target.checked; saveSettings(); });
  sh.el.querySelector('#hv').addEventListener('click', (e) => {
    const b = e.target.closest('.hv-l');
    if (!b) return;
    const i = +b.dataset.i, on = !picked.has(i);
    if (on) picked.add(i); else picked.delete(i);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    buzz(on ? 8 : 4);
    const n = picked.size;
    sh.el.querySelectorAll('[data-a="hvbank"], [data-a="hvhere"], [data-a="hvnew"], [data-a="hvinto"]').forEach((x) => { x.disabled = !n; });
    sh.el.querySelector('#hvn').textContent = n ? `${plural(n, 'line')} picked — copy to:` : 'Pick lines, then copy them to:';
  });
}
