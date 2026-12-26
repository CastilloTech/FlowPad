/* LosSoulx FlowPad — the editor's writing side: the flow sheet (typing, steps, drag, undo), the
 * rhyme / bank strip and the Rhymes and Bank panels. The audio side lives in editor-audio.js.
 */
'use strict';

// =====================================================================
// EDITOR — one workspace. Every line is a bar you write straight onto its
// 16-step flow grid, with syllable counts, stresses and rhyme families
// painted live. The dock underneath holds the beat transport, the recorder,
// a rhyme/bank strip and slide-up panels — all usable at the same time.
// =====================================================================
const PANELS = [['rhymes', 'rhyme', 'Rhymes'], ['beat', 'drum', 'Beat'], ['takes', 'mic', 'Takes'], ['bank', 'bank', 'Words']];
const T = { drums: false, click: false }; // audio layers currently wanted
const sig = () => { const [n, d] = S.settings.timeSig.split('/').map(Number); return { n, spb: d === 8 ? 2 : 4 }; };
let E = null; // the open editor session

// iOS keeps fixed elements behind the keyboard — lift the dock above it.
if (window.visualViewport) {
  const vv = window.visualViewport;
  const onVV = () => document.documentElement.style.setProperty('--kb', `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`);
  vv.addEventListener('resize', onVV);
  vv.addEventListener('scroll', onVV);
}
new ResizeObserver(() => document.documentElement.style.setProperty('--dock-h', `${dock.hidden ? 0 : dock.offsetHeight}px`)).observe(dock);

const lastWordOf = (s) => { const m = s.match(/[A-Za-z'’]+(?=[^A-Za-z'’]*$)/); return m ? m[0] : ''; };

/** The word to rhyme with: the word under the cursor mid-line, otherwise the last word of the previous bar. */
function rhymeTarget(text, pos) {
  const ls = text.lastIndexOf('\n', pos - 1) + 1;
  let le = text.indexOf('\n', pos);
  if (le < 0) le = text.length;
  const line = text.slice(ls, le), col = pos - ls;
  if (line.slice(col).trim()) {
    const L = line.slice(0, col).match(/[A-Za-z'’]*$/)[0];
    const R = line.slice(col).match(/^[A-Za-z'’]*/)[0];
    const w = (L + R).replace(/^['’]+|['’]+$/g, '');
    if (w) return w;
  }
  const before = text.slice(0, ls).split('\n');
  for (let i = before.length - 1; i >= 0; i--) {
    if (isBar(before[i])) { const w = lastWordOf(before[i]); if (w) return w; }
  }
  return lastWordOf(line.slice(0, col).replace(/[A-Za-z'’]+$/, '')) || '';
}

const bankHas = (w) => !!S.cur && S.cur.bank.some((x) => x.toLowerCase() === w.toLowerCase());
function toggleBank(w) {
  const f = S.cur;
  if (!f) return false;
  const i = f.bank.findIndex((x) => x.toLowerCase() === w.toLowerCase());
  if (i >= 0) f.bank.splice(i, 1); else f.bank.push(w);
  saveSoon('files', f);
  toast(i >= 0 ? `Removed “${w}” from your saved words` : `Saved “${w}” — it’s in Words`);
  return i < 0;
}

/** Tap / press-and-hold handling for chips carrying data-w. */
function bindWordChips(root, { onTap, onHold }) {
  let t = 0, fired = false;
  root.addEventListener('pointerdown', (e) => {
    const c = e.target.closest('[data-w]');
    if (!c || !onHold) return;
    fired = false;
    t = setTimeout(() => { fired = true; onHold(c); if (navigator.vibrate) navigator.vibrate(12); }, 450);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => root.addEventListener(ev, () => clearTimeout(t)));
  root.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-w]')) e.preventDefault(); });
  root.addEventListener('click', (e) => {
    const c = e.target.closest('[data-w]');
    if (!c) return;
    if (fired) { fired = false; return; }
    onTap(c);
  });
}

function Editor(id) {
  const f = file(id);
  if (!f) return go('#/', true);
  S.cur = f;
  T.drums = T.click = false;
  if (!PANELS.some(([k]) => k === S.panel)) S.panel = null;
  const back = f.folderId && folder(f.folderId) ? `#/f/${f.folderId}` : `#/p/${f.projectId}`;
  setTop({
    back, title: f.title, sub: pathOf(f), onTitle: () => renameFile(f),
    right: `<button class="metro-btn" data-a="metro" aria-label="Tempo and click: the Beat panel"><span class="mdot"></span><span data-bpm>${f.bpm}</span></button><button class="icon-btn" data-a="fmenu" aria-label="Song options">${icon('more')}</button>`,
  });
  VA.fmenu = () => fileMenu(f, true);

  view.innerHTML = `<div class="page ws">
    <div class="write-meta">
      <button class="stat" id="stat" data-a="stats" aria-label="Song stats and syllable target"></button>
      <span class="ur"><button class="icon-btn" id="bundo" data-a="undo" aria-label="Undo" title="Undo (Ctrl+Z)" disabled>${icon('undo')}</button><button class="icon-btn" id="bredo" data-a="redo" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" disabled>${icon('redo')}</button></span>
      <button class="chip sm" data-a="flow" aria-label="Flow mode: write without stopping">${icon('pen', 'sm')}Flow</button>
      <button class="chip sm" data-a="fdef" aria-label="Song beat">${icon('drum', 'sm')}<span id="songbeat">${esc(patName(f.beat.def))}</span></button>
    </div>
    <button class="brief-l" id="briefl" data-a="brief" hidden></button>
    <nav class="smap" id="smap" aria-label="Sections" hidden></nav>
    <div class="gsheet" id="gsheet">
      <div class="lines" id="lines"></div>
      <input id="cin" class="cin" hidden autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="next" aria-label="Lyric for this step">
      <span class="cmeasure" id="cmeasure" aria-hidden="true"></span>
    </div>
    <div class="sheet-add"><button class="btn" data-a="add-bar">${icon('plus', 'sm')}Bar</button><button class="btn" data-a="add-sec">${icon('plus', 'sm')}Section</button></div>
  </div>`;
  dock.hidden = false;
  // phones: type in a bar above the keyboard, the line you're writing right above it (Settings → Typing)
  const typeBar = S.settings.typeBar ?? (matchMedia('(pointer: coarse)').matches && innerWidth < 640);
  dock.innerHTML = `<div class="panel" id="panel" hidden></div>
    ${typeBar ? '<div class="typebar" id="typebar" hidden><div class="tbl" id="tbl"></div></div>' : ''}
    <div class="strip" id="strip"></div>
    <div class="dockbar">
      <button class="dk dk-play" id="dplay" data-a="dplay"><span class="dk-ic">${icon('play')}</span><span class="dk-l">Play</span></button>
      <button class="dk dk-rec" id="drec" data-a="drec" aria-label="Start recording"><span class="dk-ic"><i></i></span><span class="dk-l" id="rlabel">Rec</span></button>
      ${PANELS.map(([k, ic, l]) => `<button class="dk dk-p ${S.panel === k ? 'on' : ''}" data-a="panel" data-v="${k}" aria-pressed="${S.panel === k}"><span class="dk-ic">${icon(ic)}</span><span class="dk-l">${l}</span></button>`).join('')}
    </div>`;

  const box = $('#lines'), gs = $('#gsheet'), inp = $('#cin'), meas = $('#cmeasure'), panel = $('#panel'), stripEl = $('#strip');
  const tbar = $('#typebar'), tbl = $('#tbl');
  if (tbar) {
    tbar.appendChild(inp);
    inp.classList.add('docked');
    // tapping the line above the box keeps the keyboard up
    tbar.addEventListener('mousedown', (e) => { if (e.target !== inp) e.preventDefault(); });
  }
  const zoom = () => clamp(S.settings.zoom || 1, 0.8, 1.6);
  let hitsFor = () => null; // the imported beat's drums under a bar (set once the audio side is up)
  gs.style.setProperty('--cz', zoom());
  const rows = f.sheet;
  const openedAs = versionKey(f); // to tell, on leaving, whether this session changed the song
  // always a bar to write in (a new song's empty text reads as one blank line)
  if (!rows.some((x) => x.type === 'bar')) {
    while (rows.length && rows[rows.length - 1].type === 'blank') rows.pop();
    rows.push(newBarRow());
  }
  let cur = S.cell[f.id] && rows[S.cell[f.id].r] && rows[S.cell[f.id].r].type === 'bar' ? { ...S.cell[f.id] } : null;
  let nowLine = -1, nowCell = null, nowStep = -1;

  // ---------------- the flow sheet: write straight into the steps ----------------
  // a row's index lives only on its outer .blk: inserting a bar renumbers the rest, it doesn't redraw them
  const blkEl = (r) => box.children[r] && box.children[r].dataset.r === String(r) ? box.children[r] : box.querySelector(`.blk[data-r="${r}"]`);
  const cellEl = (r, k) => { const b = blkEl(r), g = b && b.querySelector('.bgrid'); return g ? g.children[k] || null : null; };
  const rowOf = (el) => +el.closest('.blk').dataset.r;
  const isBarRow = (r) => !!rows[r] && rows[r].type === 'bar';
  const lastFilled = (r) => { for (let k = rows[r].cells.length - 1; k >= 0; k--) if (rows[r].cells[k].trim()) return k; return -1; };
  const lastStep = (r) => rows[r].cells.length - 1;
  const nextBarRow = (r) => { for (let i = r + 1; i < rows.length; i++) if (isBarRow(i)) return i; return -1; };
  const prevBarRow = (r) => { for (let i = r - 1; i >= 0; i--) if (isBarRow(i)) return i; return -1; };

  /** rows → f.text (for counts, rhymes, search, export) and per-bar beat placements. */
  function sync() {
    const bars = {};
    let fresh = 0; // bars that just got their first words: today's reps (the rule of 100)
    f.text = rows.map((row, i) => {
      if (row.type === 'bar') {
        if (row.pat) bars[i] = row.pat;
        const t = barView(row.cells).text;
        if (!row.c && t) { row.c = 1; fresh++; }
        return t;
      }
      return row.type === 'label' ? `[${row.text}]` : '';
    }).join('\n');
    f.beat.bars = bars;
    demoDay(f); // a demo remembers how far it got each day
    saveSoon('files', f);
    countBars(fresh);
  }

  /** A word that can carry a rhyme: not a little unstressed word like "the", "in", "a". */
  const rhymeWord = (w) => { const i = syl.wordInfo(w); return i.n > 0 && !(i.n === 1 && i.syls[0].s === 0) && syl.clean(w).length > 1; };
  /**
   * Rhyme families per section (bars between labels and blank lines): two or more *different*
   * words that rhyme anywhere in the section — at the ends of bars or inside them (take / bake,
   * run / sun) — share an underline colour. The same word twice isn't a rhyme.
   * Returns row → { rhymeKey: colour }.
   */
  /** One of the six underline colours for a rhyme sound — always the same one for the same sound. */
  const hue = (k) => { let h = 0; for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0; return Math.abs(h) % 6; };
  /** A bar line's rhyming words as [rhymeKey, word] — cached by the line, so a keystroke only redoes its own bar. */
  const rhymes0 = new Map();
  window.addEventListener('fp:lexicon', () => rhymes0.clear()); // new pronunciations, new keys
  function barRhymes(text) {
    let r = rhymes0.get(text);
    if (!r) {
      r = (text.match(/[A-Za-z'’]+/g) || []).filter(rhymeWord).map((w) => [syl.rhymeKey(w), syl.clean(w)]).filter(([k]) => k);
      if (rhymes0.size > 3000) rhymes0.clear();
      rhymes0.set(text, r);
    }
    return r;
  }
  function rhymeFamilies(views) {
    const out = new Map();
    let run = [];
    const flush = () => {
      const words = new Map(); // rhyme key → the different words that have it
      run.forEach((ri) => barRhymes(views[ri].text).forEach(([k, w]) => {
        if (!words.has(k)) words.set(k, new Set());
        words.get(k).add(w);
      }));
      // each rhyme sound keeps its own colour, so a new family never repaints the others
      const color = {};
      words.forEach((set, k) => { if (set.size > 1) color[k] = hue(k); });
      run.forEach((ri) => out.set(ri, color));
      run = [];
    };
    rows.forEach((r, i) => { if (r.type === 'bar') run.push(i); else flush(); });
    flush();
    return out;
  }
  /**
   * A bar's lyric: stress per syllable, rhyme-family underlines, rhyme-chain highlights (mk), and a
   * faint dot for every rest step — before each word and after the last (v: the bar's barView).
   */
  function lineHTML(l, color, mk, v) {
    let c = 0, wi = 0, fresh = true;
    const dots = (n, end) => (n > 0 ? `<span class="rs${end ? ' end' : ''}" aria-hidden="true">${'·'.repeat(n)}</span>` : '');
    const html = syl.analyzeLine(l).tokens.map((t) => {
      if (!t.word) { if (/\s/.test(t.text)) fresh = true; return esc(t.text); }
      const rest = v && fresh ? dots(v.rests[wi++] || 0) : '';
      fresh = false;
      return rest + wordHTML(t);
    }).join('');
    return html + (v ? dots(v.tail, true) : '');
    function wordHTML(t) {
      if (t.syls[0] && t.syls[0].num) return `<span class="s1">${esc(t.text)}</span>`;
      const k = rhymeWord(t.text) ? syl.rhymeKey(t.text) : '';
      const r = k && color[k] != null ? ` data-r="${color[k]}"` : '';
      return `<span class="w"${r}${k ? ` data-k="${esc(k)}"` : ''}>${t.syls.map((s) => {
        const m = mk ? mk[c++] : -1;
        return `<span class="s${s.s}${m >= 0 ? ' mc' : ''}"${m >= 0 ? ` data-c="${m % 6}"` : ''}>${esc(s.t)}</span>`;
      }).join('')}</span>`;
    }
  }

  /** Rhyme chains per section (bars between labels and blank lines): row → chain per syllable. */
  function chainMarks(views) {
    const marks = new Map();
    if (S.settings.chains === false) return marks;
    let run = [];
    const flush = () => {
      if (run.length > 1) syl.chains(run.map((ri) => views[ri].text)).forEach((m, j) => marks.set(run[j], m));
      run = [];
    };
    rows.forEach((r, i) => { if (r.type === 'bar') run.push(i); else flush(); });
    flush();
    return marks;
  }
  // the two view switches live in Song stats (the old Legend under the sheet is gone)
  VA.pocket = () => { S.settings.pocket = !S.settings.pocket; saveSettings(); paintAll(); const b = $('#pocketb'); if (b) b.textContent = S.settings.pocket ? 'on' : 'off'; };
  VA.chains = () => { S.settings.chains = S.settings.chains === false; saveSettings(); paintAll(); const b = $('#chainsb'); if (b) b.textContent = S.settings.chains === false ? 'off' : 'on'; };

  /** How bar i's stressed syllables sit: between the 8ths (or triplets) and off the kick and snare. */
  function pocketOf(i, v, n) {
    if (!v.text) return null;
    const steps = f.track && !f.track.drums ? hitsFor(n - 1) : barSteps(f, i);
    const kicks = steps && new Set(range(16).filter((x) => ['kick', 'snare', 'clap'].some((t) => steps[t] && steps[t][x])));
    return FP.cadence.pocket(v.cls, kicks);
  }
  // ---------- fitting a syllable into its step: measured as text, never as layout ----------
  // (reading the page's layout for every bar made typing and scrolling stutter on phones)
  const measureCtx = document.createElement('canvas').getContext('2d'), widths = new Map();
  let fontFamily = '', fontNow = '';
  /** How wide `text` is at 100 px in the step's font (bold for a stressed syllable, in capitals). */
  function textWidth(text, cls) {
    // each letter measured once per weight, then added up — measuring whole syllables (switching
    // the font between stressed and unstressed ones) was the slow part of opening a song
    const weight = cls === 's1' ? 750 : cls === 's2' ? 650 : 500, t = cls === 's1' ? text.toUpperCase() : text;
    let w = 0;
    for (const ch of t) {
      const key = weight + ch;
      let cw = widths.get(key);
      if (cw == null) {
        if (!fontFamily) fontFamily = getComputedStyle(box).fontFamily || 'sans-serif';
        const font = `${weight} 100px ${fontFamily}`;
        if (font !== fontNow) { measureCtx.font = font; fontNow = font; }
        cw = measureCtx.measureText(ch).width;
        widths.set(key, cw);
      }
      w += cw;
    }
    return cls === 's1' ? w - 2 * t.length : w; // capitals are set 0.02em tighter
  }
  /** The room inside a step of an N-step bar, from the sheet's width (the grid's columns, gaps and padding as in the CSS). */
  let rooms = new Map(); // per paint
  // the window's width, kept up to date (reading it mid-paint can make the browser lay the page out)
  let viewW = innerWidth;
  const onViewW = () => { viewW = innerWidth; };
  window.addEventListener('resize', onViewW);
  function stepRoom(N) {
    let r = rooms.get(N);
    if (r == null) {
      if (!rooms.size) rooms.wide = viewW >= 640;
      const cols = rooms.wide ? (N === 16 ? 16 : 12) : N === 12 ? 6 : 8;
      // before the first layout, the sheet's width from the window's (the page's 16 px sides, at most
      // 680 wide) — reading it would lay the page out mid-build; the resize observer corrects it after
      r = ((lastW || Math.min(viewW, 680) - 32) - 20 - 3 * (cols - 1)) / cols - 5;
      rooms.set(N, r);
    }
    return r;
  }
  /** The font size (px) a step's text needs to fit, or 0 when it fits at the normal size. */
  function fitSize(text, cls, room, base) {
    const w = (textWidth(text, cls) * base) / 100;
    return w <= room ? 0 : Math.max(8, Math.floor(((base * room) / w) * 10) / 10);
  }

  /**
   * One row, in parts — so a change redraws only what changed: a bar's header, its lyric line, or
   * its step grid. Content only (no row index inside, which lives on the outer element); the cursor
   * and playhead are applied on top (applyState). Other rows are one part.
   */
  function rowParts(row, i, n, v, color, mk) {
    if (row.type === 'blank') return { kind: 'blank', html: '' };
    if (row.type === 'label') return { kind: 'label', html: `<span class="lb-t">${esc(row.text)}${row.link ? ` <span class="lnk">${icon('loop', 'sm')}linked</span>` : ''}</span>${chainNow.get(i) ? `<span class="rch" title="End rhymes, a letter a sound">${chainNow.get(i).replace(/(.)\1*/g, '<b>$&</b>')}</span>` : ''}<span class="lb-more" aria-hidden="true">${icon('more', 'sm')}</span>` };
    const beatOff = f.track && !f.track.drums; // an imported beat replaces the drum patterns: its own drums show
    const steps = beatOff ? hitsFor(n - 1) : barSteps(f, i);
    const N = row.cells.length; // 16, or 12 / 24 for triplets
    // drum hits under step k: any of the 16ths it covers (patterns are always 16 steps)
    const has = (k, ...ts) => {
      if (!steps) return false;
      const a = Math.round((k * 16) / N), z = Math.max(a + 1, Math.round(((k + 1) * 16) / N));
      for (let x = a; x < z; x++) if (ts.some((t) => steps[t] && steps[t][x])) return true;
      return false;
    };
    const shp = row.shape && row.shape.length === N ? row.shape : null;
    const tc = shp ? FP.tpl.check(shp, row.cells, v.cls) : null, tmiss = new Set(tc ? tc.miss.map((m) => m.k) : []);
    const blk = shp ? blockNow.get(i) || 1 : 0, er = shp ? endNow.get(i) : null, ins = innerNow.get(i);
    const pk = S.settings.pocket && !shp ? pocketOf(i, v, n) : null;
    const rep = shp ? 1 : repNow.get(i) || 1;
    // grid, guide, repeated cadence, pocket misses: one quiet chip that explains itself when tapped
    const flags = [];
    if (N !== 16) flags.push(`<span class="gtag">${N === 12 ? 'triplets' : 'fast triplets'}</span>`);
    if (row.guide) flags.push('<span class="gtag guide">guide</span>');
    if (rep >= 3) flags.push(`<span class="rp">≡${rep}</span>`);
    if (pk && pk.off.length) flags.push(`<span class="pk">${pk.inPocket}/${pk.stressed}</span>`);
    if (shp) flags.push(`<span class="tp${tc && tc.miss.length ? ' off' : ''}">${!tc ? 'S w R' : tc.miss.length ? `${tc.miss.length} off` : tc.todo.length ? `${tc.todo.length} to go` : '✓'}${blk > 4 ? ' · vary?' : ` · ${blk}/4`}</span>`);
    if (er && er.miss) flags.push('<span class="er">no rhyme</span>');
    const twarn = (tc && tc.miss.length) || blk > 4 || (er && er.miss);
    const bx = flags.length ? `<button class="bx${rep >= 3 || (pk && pk.off.length) || twarn ? ' warn' : ''}" data-a="bar-info" data-n="${n}" aria-label="About bar ${n}">${flags.join('')}</button>` : '';
    const cnt = syl.lineCount(v.text);
    // more than one syllable off the song's target: marked (+3 over, −2 under)
    const off = f.target && cnt ? cnt - f.target : 0, miss = Math.abs(off) > 1;
    // a bar shows its pattern only when it has its own; otherwise a quiet drum button opens the choice
    const pat = beatOff ? '' : row.pat
      ? `<button class="pat-btn set" data-a="bar-pat" data-n="${n}">${esc(patName(row.pat))}</button>`
      : `<button class="icon-btn pat-i" data-a="bar-pat" data-n="${n}" aria-label="Beat for bar ${n}: ${esc(patName(f.beat.def))}" title="Beat: ${esc(patName(f.beat.def))}">${icon('drum', 'sm')}</button>`;
    const room = stepRoom(N), base = 12 * zoom();
    return {
      kind: 'bar',
      N,
      head: `<span class="bgrip" title="Drag to move this bar" aria-hidden="true">${icon('grip')}</span><button class="bar-n" data-a="hear-bar" aria-label="Hear bar ${n}" title="Hear this bar">${n}</button>${pat}<span class="grow"></span>${bx}<span class="cnt${miss ? (off > 0 ? ' hi' : ' lo') : ''}"${miss ? ` title="${off > 0 ? off + ' over' : -off + ' under'} the ${f.target}-syllable target"` : ''}>${cnt} syl${miss ? ` <b>${off > 0 ? '+' : '−'}${Math.abs(off)}</b>` : ''}</span><button class="icon-btn bm" data-a="bar-menu" data-n="${n}" aria-label="Bar ${n} options">${icon('more')}</button>`,
      line: v.text ? lineHTML(v.text, color, mk, v) : '<span class="ph-t2">Tap a step to write</span>',
      grid: range(N).map((k) => {
        const raw = (row.cells[k] || '').trim();
        const cont = /\S-$/.test(raw), shown0 = cont ? raw.slice(0, -1) : raw;
        const fs = raw ? fitSize(raw, v.cls[k], room, base) : 0;
        const sc = shp ? shp[k] : '';
        return `<div class="cell ${k % (N / 4) === 0 ? 'b' : ''}${pk && pk.off.includes(k) ? ' offp' : ''}${row.guide && row.guide.includes(k) ? ' slot' : ''}${sc ? ` t${sc === '·' ? 'r' : sc}` : ''}${tmiss.has(k) ? ' tmiss' : ''}${ins && ins.has(k) ? ' inr' : ''}" data-a="cell" data-k="${k}">${sc && !raw && sc !== '·' ? `<span class="gh">${sc}</span>` : ''}<span class="dr">${has(k, 'kick') ? '<i class="k"></i>' : ''}${has(k, 'snare', 'clap') ? '<i class="s"></i>' : ''}${has(k, 'hat', 'open') ? '<i class="h"></i>' : ''}</span><span class="ct ${v.cls[k]}"${fs ? ` style="font-size:${fs}px"` : ''}>${esc(shown0)}${cont ? '<i class="hy">-</i>' : ''}</span></div>`;
      }).join(''),
    };
  }
  /** A row's element, new, from its parts. */
  function rowEl(p, i) {
    const t = document.createElement('template');
    t.innerHTML = p.kind === 'blank' ? `<div class="blk blank" data-r="${i}"></div>`
      : p.kind === 'label' ? `<button class="blk label" data-a="label" data-r="${i}" aria-label="${esc(rows[i] ? rows[i].text : '')}: section options">${p.html}</button>`
        : p.kind === 'fold' ? `<div class="blk fold" data-r="${i}">${p.html}</div>`
          : p.kind === 'hid' ? `<div class="blk hid" data-r="${i}" hidden></div>`
        : `<div class="blk bar" data-r="${i}"><div class="bh">${p.head}</div><div class="bline" data-a="bar-go">${p.line}</div><div class="bgrid" data-n="${p.N}">${p.grid}</div></div>`;
    const el = t.content.firstElementChild;
    el._parts = p;
    if (p.kind === 'bar') onScreen.observe(el);
    return el;
  }
  /** Bring a row's element up to date with its new parts: just the parts that changed. */
  function patchEl(el, p) {
    const q = el._parts;
    if (p.kind !== 'bar') { if (p.html !== q.html) el.innerHTML = p.html; }
    else {
      if (p.head !== q.head) el.children[0].innerHTML = p.head;
      if (p.line !== q.line) el.children[1].innerHTML = p.line;
      if (p.grid !== q.grid) { el.children[2].innerHTML = p.grid; el.children[2].dataset.n = p.N; }
    }
    el._parts = p;
  }
  const sameKind = (a, b) => a.kind === b.kind;
  const contentKey = (p) => (p.kind === 'bar' ? `${p.N}\u0001${p.line}\u0001${p.grid}` : `${p.kind}\u0001${p.html}`);

  /** Which bars are on (or near) the screen — kept by an observer, so nothing has to measure for it. */
  const visible = new Set();
  const onScreen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) visible.add(e.target); else visible.delete(e.target); }), { rootMargin: '300px 0px' });

  /**
   * Paint the sheet. Every row is worked out as parts and compared with what's on screen: rows keep
   * their elements (matched by the row itself, then by identical content — after an undo, say), a
   * new bar is one new element, and of a changed bar only the changed part is redrawn. Typing in a
   * step of a long song touches that one bar; Enter adds one bar and renumbers the rest.
   */
  let repNow = new Map(), lastPaint = { n: new Map(), marks: new Map() };
  function paintAll() {
    rooms = new Map();
    const views = rows.map((r) => (r.type === 'bar' ? barView(r.cells) : null));
    repNow = cadenceRepeats();
    ({ ends: endNow, chainsOf: chainNow, inner: innerNow, blocks: blockNow } = rhymeMaps());
    const families = rhymeFamilies(views);
    const marks = chainMarks(views);
    let n = 0, total = 0;
    lastPaint = { n: new Map(), marks };
    const parts = rows.map((row, i) => {
      if (row.type === 'bar') { n++; total += syl.lineCount(views[i].text); lastPaint.n.set(row, n); }
      return rowParts(row, i, n, views[i], families.get(i) || {}, marks.get(i));
    });
    foldRuns(parts);
    // the elements on screen, by their row and by their content, to reuse
    const old = [...box.children], byRow = new Map(), byContent = new Map();
    old.forEach((el) => {
      if (!el._parts) return;
      if (el._row) byRow.set(el._row, el);
      const k = contentKey(el._parts);
      if (!byContent.has(k)) byContent.set(k, []);
      byContent.get(k).push(el);
    });
    const used = new Set();
    const els = parts.map((p, i) => {
      let el = byRow.get(rows[i]);
      if (!el || used.has(el) || !sameKind(el._parts, p)) {
        const c = (byContent.get(contentKey(p)) || []).find((x) => !used.has(x) && sameKind(x._parts, p));
        el = c || null;
      }
      if (el) { used.add(el); patchEl(el, p); if (el.dataset.r !== String(i)) el.dataset.r = i; }
      else el = rowEl(p, i);
      el._row = rows[i];
      return el;
    });
    old.forEach((el) => { if (!used.has(el)) { onScreen.unobserve(el); visible.delete(el); el.remove(); } });
    // into place, moving only what's out of order
    els.forEach((el, i) => { if (box.children[i] !== el) box.insertBefore(el, box.children[i] || null); });
    applyState();
    paintMap();
    // two short lines, so they fit beside the buttons on a phone
    $('#stat').innerHTML = n ? `<b>${plural(n, 'bar')}</b><span title="About ${Math.round(total / n)} syllables a bar">~${Math.round(total / n)} syl</span>` : '<b>Add a bar</b><span>to start</span>';
    placeInput();
  }
  // ----- empty bars, folded: a run of three or more shows as one row, with ways to fill it -----
  const unfolded = new WeakSet(); // empty bars you opened: they stay open
  const isEmptyRow = (i) => rows[i].type === 'bar' && !rows[i].cells.some((c) => c.trim());
  function foldRuns(parts) {
    const fold = (a, z) => {
      if (z - a + 1 < 3) return;
      let at = a - 1;
      while (at >= 0 && rows[at].type !== 'label') at--;
      const n0 = lastPaint.n.get(rows[a]), n1 = lastPaint.n.get(rows[z]);
      parts[a] = {
        kind: 'fold',
        html: `<div class="fold-m"><b>${z - a + 1} empty bars</b><span>Bars ${n0}–${n1}${at >= 0 ? ` · ${esc(rows[at].text)}` : ''}</span></div>
          <button class="btn sm primary" data-a="fold-flow">${icon('pen', 'sm')}Flow</button>${S.bars.length && at >= 0 ? `<button class="btn sm" data-a="fold-fill">${icon('bank', 'sm')}Bank</button>` : ''}<button class="btn sm" data-a="fold-open" aria-label="Show the ${z - a + 1} empty bars">Show</button>`,
      };
      for (let x = a + 1; x <= z; x++) parts[x] = { kind: 'hid', html: '' };
    };
    for (let i = 0; i < rows.length; i++) {
      if (!isEmptyRow(i) || unfolded.has(rows[i]) || rows[i].shape) continue;
      let j = i;
      while (j + 1 < rows.length && isEmptyRow(j + 1) && !unfolded.has(rows[j + 1]) && !rows[j + 1].shape) j++;
      // the bar you're on, and the one after it, always show
      if (cur && cur.r >= i && cur.r <= j) { fold(i, cur.r - 1); fold(cur.r + 2, j); } else fold(i, j);
      i = j;
    }
  }
  /** The run of folded bars row r heads: [r, last]. */
  const foldRun = (r) => { let z = r; while (z + 1 < rows.length && isEmptyRow(z + 1) && box.children[z + 1] && box.children[z + 1]._parts && box.children[z + 1]._parts.kind === 'hid') z++; return [r, z]; };
  const labelAbove = (r) => { let at = r - 1; while (at >= 0 && rows[at].type !== 'label') at--; return at; };
  VA['fold-open'] = (el) => { const [a, z] = foldRun(rowOf(el)); for (let x = a; x <= z; x++) unfolded.add(rows[x]); paintAll(); activate(a, 0); };
  VA['fold-flow'] = (el) => { const r = rowOf(el), at = labelAbove(r), [a, z] = foldRun(r); openFlow(at >= 0 ? at : null, at >= 0 ? z - a + 1 : null); };
  VA['fold-fill'] = (el) => { const at = labelAbove(rowOf(el)); if (at >= 0) fillMenu(at); };

  // ----- the section map: every section, how full it is; tap to go there -----
  function paintMap() {
    const m = $('#smap');
    if (!m) return;
    const secs = [];
    let s = null;
    rows.forEach((r, i) => {
      if (r.type === 'label') { s = { at: i, name: r.text, bars: 0, done: 0 }; secs.push(s); } else if (s && r.type === 'bar') { s.bars++; if (!isEmptyRow(i)) s.done++; }
    });
    m.hidden = secs.length < 2;
    if (m.hidden) { m.innerHTML = ''; return; }
    const here = cur ? labelAbove(cur.r) : -1;
    const html = secs.map((x) => `<button class="sm-c${x.bars && x.done === x.bars ? ' full' : ''}${x.at === here ? ' on' : ''}" data-a="smap" data-at="${x.at}" aria-label="${esc(x.name)}: ${x.done} of ${x.bars} bars written"><span>${esc(x.name)}</span><small>${x.done}/${x.bars}</small><i style="--p:${x.bars ? Math.round((x.done / x.bars) * 100) : 0}%"></i></button>`).join('');
    if (m.innerHTML !== html) m.innerHTML = html;
  }
  VA.smap = (el) => { const b = blkEl(+el.dataset.at); if (b) b.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); };

  /** The sheet got wider or narrower, or the steps bigger: every bar's steps are fitted again. */
  function refitAll() { paintAll(); }
  /** How many bars in a row (within a section) share each bar's cadence. */
  function cadenceRepeats() {
    const out = new Map();
    let run = [];
    const flush = () => { FP.cadence.repeats(run.map((ri) => rows[ri].cells)).forEach((c, j) => out.set(run[j], c)); run = []; };
    rows.forEach((r, i) => { if (r.type === 'bar') run.push(i); else flush(); });
    flush();
    return out;
  }
  /** Cursor, active step and playhead — kept out of the row HTML so moving them never repaints. */
  let stateMarked = []; // what applyState marked last, to unmark without searching the sheet
  function applyState() {
    stateMarked.forEach((e) => e.classList.remove('cur', 'now', 'act'));
    stateMarked = [];
    nowCell = null;
    const mark = (el, c) => { if (el) { el.classList.add(c); stateMarked.push(el); } };
    if (cur) {
      const b = blkEl(cur.r);
      if (b) { mark(b, 'cur'); mark(cellEl(cur.r, cur.k), 'act'); }
    }
    rhymeFocus();
    const pb = nowLine >= 0 && blkEl(nowLine);
    if (pb) {
      mark(pb, 'now');
      const c = nowStep >= 0 && cellEl(nowLine, nowStep);
      if (c) { mark(c, 'now'); nowCell = c; }
    }
  }

  /**
   * Every change to the sheet goes through here. kind 'type' = typing letters, which undoes in
   * bursts; anything else (drops, pushes, Space, undo) lets the words glide to where they land.
   */
  // ----- linked sections (a song's hooks): the one that changed is copied to the others -----
  const linkSnap = {};
  /** Rows at+1 .. its section's last bar: what a linked section is made of. */
  const linkBlock = (at) => { let z = at; for (let x = at + 1; x < rows.length && rows[x].type !== 'label'; x++) if (rows[x].type === 'bar') z = x; return [at + 1, z]; };
  /** What each linked group looks like now (on opening, after Undo), so the next change is told apart from the copies. */
  function linkSeed() {
    Object.keys(linkSnap).forEach((k) => delete linkSnap[k]);
    rows.forEach((x, i) => {
      if (x.type !== 'label' || !x.link || linkSnap[x.link] != null) return;
      const [a, z] = linkBlock(i);
      linkSnap[x.link] = JSON.stringify(rows.slice(a, z + 1).map((r) => (r.type === 'bar' ? r.cells : r.type)));
    });
  }
  linkSeed();
  function linkSync() {
    const groups = {};
    let changed = false;
    rows.forEach((r, i) => { if (r.type === 'label' && r.link) (groups[r.link] = groups[r.link] || []).push(i); });
    for (const [key, ats] of Object.entries(groups)) {
      if (ats.length < 2) continue;
      const blocks = ats.map(linkBlock);
      const json = blocks.map(([a, z]) => JSON.stringify(rows.slice(a, z + 1).map((r) => (r.type === 'bar' ? r.cells : r.type))));
      if (linkSnap[key] == null) linkSnap[key] = json[0];
      // the one you're in, if it changed; otherwise whichever changed
      let src = cur ? blocks.findIndex(([a, z]) => cur.r >= a && cur.r <= z) : -1;
      if (src < 0 || json[src] === linkSnap[key]) src = json.findIndex((j) => j !== linkSnap[key]);
      if (src < 0) continue;
      linkSnap[key] = json[src];
      const [sa, sz] = blocks[src];
      const copy = () => rows.slice(sa, sz + 1).map((r) => (r.type === 'bar' ? { ...JSON.parse(JSON.stringify(r)), c: 1 } : { ...r }));
      // bottom up, so the rows above (and the source) keep their places
      for (let g = blocks.length - 1; g >= 0; g--) {
        if (g === src || json[g] === json[src]) continue;
        const [a, z] = blocks[g], rep = copy(), d = rep.length - (z - a + 1);
        rows.splice(a, z - a + 1, ...rep);
        changed = true;
        if (cur && cur.r > z) cur.r += d; else if (cur && cur.r >= a) cur.r = Math.min(cur.r, a + rep.length - 1);
        if (nowLine > z) nowLine += d;
      }
    }
    return changed;
  }
  const commit = (kind) => {
    const before = kind === 'type' ? null : wordSpots();
    const linked = linkSync(); // the other hooks changed too: the whole sheet repaints
    sync();
    showBrief();
    record(kind);
    if (kind === 'type' && !linked && cur && paintRow(cur.r)) {
      // letters typed into a step: that bar now; the underlines, chains and badges of the bars it
      // affects (a new rhyme can light up dozens) once you pause — mid-word they'd only flicker
      clearTimeout(fullT);
      fullT = setTimeout(paintAll, 250);
    } else {
      clearTimeout(fullT);
      paintAll();
    }
    glide(before);
    queueStrip();
  };
  let fullT = 0;
  /** Redraw one bar straight away (its own rhymes and stresses); false if it needs the whole sheet. */
  function paintRow(r) {
    const el = blkEl(r);
    if (!el || !el._parts || el._parts.kind !== 'bar' || el._parts.N !== rows[r].cells.length || !lastPaint.n.has(rows[r])) return false;
    rooms = new Map();
    const views = rows.map((x) => (x.type === 'bar' ? barView(x.cells) : null));
    const p = rowParts(rows[r], r, lastPaint.n.get(rows[r]), views[r], rhymeFamilies(views).get(r) || {}, lastPaint.marks.get(r));
    patchEl(el, p);
    rhymeFocus();
    placeInput();
    return true;
  }

  // ---------------- words glide to their new steps instead of jumping ----------------
  /** Where each word on screen is now, keyed by its text and which occurrence it is. */
  function wordSpots() {
    if (calm()) return null;
    const spots = new Map(), seen = new Map();
    for (const b of visible) {
      for (const ct of b.querySelectorAll('.ct')) {
        const t = ct.textContent;
        if (!t) continue;
        const n = (seen.get(t) || 0) + 1;
        seen.set(t, n);
        spots.set(`${t}#${n}`, ct.getBoundingClientRect());
      }
    }
    return spots;
  }
  /** Start each moved word at its old spot and let it slide to the new one. */
  function glide(before) {
    if (!before || !before.size) return;
    const seen = new Map(), moves = [];
    for (const b of visible) {
      if (!b.isConnected) continue;
      for (const ct of b.querySelectorAll('.ct')) {
        const t = ct.textContent;
        if (!t) continue;
        const n = (seen.get(t) || 0) + 1;
        seen.set(t, n);
        const a = before.get(`${t}#${n}`);
        if (!a) continue;
        const c = ct.getBoundingClientRect(), dx = a.left - c.left, dy = a.top - c.top;
        if (Math.abs(dx) + Math.abs(dy) < 2 || Math.abs(dy) > 700) continue;
        moves.push([ct, dx, dy]);
      }
    }
    if (!moves.length) return;
    moves.forEach(([ct, dx, dy]) => { ct.parentNode.classList.add('gliding'); ct.style.transition = 'none'; ct.style.transform = `translate(${dx}px, ${dy}px)`; });
    void box.offsetWidth;
    moves.forEach(([ct]) => { ct.style.transition = ''; ct.style.transform = ''; });
    setTimeout(() => moves.forEach(([ct]) => { if (ct.parentNode) ct.parentNode.classList.remove('gliding'); }), 260);
  }
  /** A soft UI sound, if sounds are on in Settings: land (a word on a step), slot, bar, save, undo, remove. */
  const sound = (name = 'land') => { if (S.settings.sounds) audio.ui(name); };
  /** A word landed on step k of row r: a lighter tap off the beat, a firmer one on it. */
  const landed = (r, k) => { buzz(k % (rows[r].cells.length / 4) === 0 ? 9 : 4); sound(); };
  /** A bar's done (Enter, or its guide's slots all filled): a little rising figure. */
  const barDone = () => { buzz([8, 40, 16]); sound('bar'); };

  // ---------------- undo / redo: snapshots of the sheet ----------------
  const hist = { undo: [], redo: [], snap: JSON.stringify(rows), typing: 0 };
  function record(kind) {
    const now = JSON.stringify(rows);
    if (now === hist.snap) return;
    // keep typing in one undo step until there's a pause
    const burst = kind === 'type' && hist.typing && Date.now() - hist.typing < 1500;
    if (!burst) { hist.undo.push(hist.snap); if (hist.undo.length > 200) hist.undo.shift(); }
    hist.redo = [];
    hist.snap = now;
    hist.typing = kind === 'type' ? Date.now() : 0;
    undoUI();
  }
  function restore(json) {
    const before = wordSpots();
    rows.splice(0, rows.length, ...JSON.parse(json));
    linkSeed();
    hist.snap = json;
    hist.typing = 0;
    if (cur && !isBarRow(cur.r)) cur = null;
    sync();
    paintAll();
    glide(before);
    queueStrip();
    undoUI();
    if (cur && document.activeElement === inp) activate(cur.r, cur.k);
  }
  function undo() {
    if (!hist.undo.length) return toast('Nothing to undo');
    sound('undo');
    buzz(6);
    hist.redo.push(hist.snap);
    restore(hist.undo.pop());
  }
  function redo() {
    if (!hist.redo.length) return toast('Nothing to redo');
    hist.undo.push(hist.snap);
    restore(hist.redo.pop());
  }
  function undoUI() {
    const u = $('#bundo'), r = $('#bredo');
    if (u) u.disabled = !hist.undo.length;
    if (r) r.disabled = !hist.redo.length;
  }
  VA.undo = undo;
  VA.redo = redo;
  const onUndoKey = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    const t = e.target;
    if (t !== inp && t.matches && t.matches('input, textarea, [contenteditable="true"]')) return; // other fields keep their own undo
    e.preventDefault();
    if (k === 'y' || e.shiftKey) redo(); else undo();
  };
  document.addEventListener('keydown', onUndoKey);

  /** Float the single step input over the active cell (so the keyboard never drops between steps). */
  function placeInput() {
    if (tbar) tbar.hidden = !cur || inp.hidden;
    if (!cur || inp.hidden) return;
    const c = cellEl(cur.r, cur.k);
    if (!c) { inp.hidden = true; if (tbar) tbar.hidden = true; return; }
    if (tbar) { typeLine(); return; }
    const gr = gs.getBoundingClientRect(), cr = c.getBoundingClientRect();
    meas.textContent = inp.value || 'M';
    const w = Math.min(gr.width, Math.max(cr.width, meas.offsetWidth + 20));
    const left = Math.min(cr.left - gr.left, gr.width - w);
    // within a bar the box glides to the next step; jumping to another bar it just appears there
    inp.classList.toggle('glide', !calm() && inp.dataset.r === String(cur.r));
    inp.dataset.r = cur.r;
    inp.style.cssText = `left:${left}px;top:${cr.top - gr.top}px;width:${w}px;height:${cr.height}px`;
  }

  /** The typing bar's line: this bar's syllables (stresses lit), the step you're on marked. */
  function typeLine() {
    const row = rows[cur.r], v = barView(row.cells), n = rows.slice(0, cur.r + 1).filter((x) => x.type === 'bar').length;
    let h = '';
    row.cells.forEach((c, k) => {
      const t = c.trim();
      if (!t && k !== cur.k) return;
      const cont = /\S-$/.test(t);
      h += `<span class="tp ${v.cls[k]}${k === cur.k ? ' on' : ''}">${t ? esc(cont ? t.slice(0, -1) : t) : '&nbsp;'}</span>${cont ? '' : ' '}`;
    });
    tbl.innerHTML = `<b class="tbn">${n}<small>.${cur.k + 1}</small></b><span class="tps">${h}</span>`;
    const tps = tbl.lastChild, on = tps.querySelector('.on');
    if (on) tps.scrollLeft = on.offsetLeft - tps.clientWidth / 2;
  }

  function activate(r, k, { focus = true, select = false } = {}) {
    if (!isBarRow(r)) return;
    cur = { r, k: clamp(k, 0, lastStep(r)) };
    S.cell[f.id] = cur;
    // onto a folded bar (Enter at the end of a bar, a jump): it shows first
    const fb = blkEl(r);
    if (fb && fb._parts && fb._parts.kind !== 'bar') paintAll();
    // the cursor moves: off the elements marked before (no search of the sheet), onto the new ones
    stateMarked = stateMarked.filter((e) => { if (e.classList.contains('act') || e.classList.contains('cur')) { e.classList.remove('act', 'cur'); return e.classList.contains('now'); } return true; });
    const c = cellEl(cur.r, cur.k), b = blkEl(cur.r);
    if (c) { c.classList.add('act'); stateMarked.push(c); }
    if (b) { b.classList.add('cur'); stateMarked.push(b); }
    rhymeFocus();
    inp.value = rows[r].cells[cur.k] || '';
    inp.hidden = !focus;
    placeInput();
    if (focus) {
      inp.focus({ preventScroll: true });
      if (select) inp.select(); else inp.setSelectionRange(inp.value.length, inp.value.length);
    }
    ensureVisible();
    queueStrip();
  }

  /** Keep the active bar between the top bar and the dock. */
  function ensureVisible() {
    const b = cur && blkEl(cur.r);
    if (!b) return;
    const br = b.getBoundingClientRect();
    const bottom = dock.getBoundingClientRect().top - 10;
    const top = topbar.getBoundingClientRect().bottom + 8;
    if (br.bottom > bottom) window.scrollBy(0, Math.min(br.bottom - bottom, br.top - top));
    else if (br.top < top) window.scrollBy(0, br.top - top);
  }

  function insertBar(at) {
    rows.splice(at, 0, newBarRow());
    if (nowLine >= at) nowLine++;
    commit();
    return at;
  }
  function nextBar() {
    const r = isBarRow(cur.r + 1) ? cur.r + 1 : insertBar(cur.r + 1);
    activate(r, 0);
  }
  function step(d) {
    const k = cur.k + d;
    if (k > lastStep(cur.r)) return nextBar();
    if (k < 0) { const p = prevBarRow(cur.r); if (p >= 0) activate(p, lastStep(p)); return; }
    activate(cur.r, k);
  }
  function vert(d) {
    const r = d > 0 ? nextBarRow(cur.r) : prevBarRow(cur.r);
    if (r >= 0) activate(r, cur.k);
  }
  /** Backspace on an empty step: go back a step; on an empty bar's first step, remove the bar. */
  function stepBack() {
    if (cur.k > 0) return activate(cur.r, cur.k - 1);
    const p = prevBarRow(cur.r);
    if (p < 0) return;
    if (lastFilled(cur.r) < 0 && rows.filter((x) => x.type === 'bar').length > 1) {
      rows.splice(cur.r, 1);
      cur = null;
      commit();
    }
    const lf = lastFilled(p);
    activate(p, lf < 0 ? 0 : lf);
  }

  /**
   * The steps holding the word on step k of row r — a word broken over steps ("mo-", "ney")
   * carries on into the next filled step. Returns { k0, k1, text }, or null on a rest.
   */
  function wordAt(r, k) {
    const cells = rows[r].cells;
    if (!cells[k].trim()) return null;
    const filled = cells.map((c, i) => (c.trim() ? i : -1)).filter((i) => i >= 0);
    let a = filled.indexOf(k), z = a;
    while (a > 0 && /-$/.test(cells[filled[a - 1]].trim())) a--;
    while (z < filled.length - 1 && /-$/.test(cells[filled[z]].trim())) z++;
    const text = filled.slice(a, z + 1).map((i) => cells[i].trim().replace(/-$/, '')).join('');
    return { k0: filled[a], k1: filled[z], text };
  }
  /** Light up every word in the song that rhymes with the word on the selected step. */
  let rhymeLit = [], rhymeLitKey = '';
  function rhymeFocus() {
    const wd = cur && isBarRow(cur.r) && wordAt(cur.r, cur.k);
    const last = wd && (wd.text.match(/[A-Za-z'’]+(?=[^A-Za-z'’]*$)/) || [])[0];
    const k = last && rhymeWord(last) ? syl.rhymeKey(last) || '' : '';
    // the same rhyme as before and those words still on screen: nothing to do
    if (k === rhymeLitKey && rhymeLit.every((w) => w.isConnected)) return;
    rhymeLit.forEach((w) => w.classList.remove('rf'));
    rhymeLitKey = k;
    rhymeLit = k ? $$(`.bline .w[data-k="${CSS.escape(k)}"]`, box) : [];
    rhymeLit.forEach((w) => w.classList.add('rf'));
  }

  // step editing (js/sheet.js) on this song's rows; a bar inserted above shifts the cursor and playhead
  const onInsert = (at) => { if (nowLine >= at) nowLine++; if (cur && cur.r >= at) cur.r++; };
  const nextPos = (r, k) => SH.nextPos(rows, r, k, onInsert);
  const pushAt = (r, k) => SH.pushAt(rows, r, k, onInsert);
  const pullAt = SH.pullAt;
  const placeWords = (r, k, words, replace) => SH.placeWords(rows, r, k, words, replace, onInsert);

  inp.addEventListener('input', () => {
    if (!cur) return;
    const row = rows[cur.r];
    const v = inp.value;
    if (/\s/.test(v)) {
      // Space (or pasted words): each word takes the next step, split into syllables.
      const parts = v.split(/\s+/).filter(Boolean);
      if (!parts.length) { row.cells[cur.k] = ''; commit(); return step(1); }
      const p = placeWords(cur.r, cur.k, parts);
      if (rows[p.r].guide) { followGuide(p.r, /\s$/.test(v)); coachNext(p.r); return; }
      commit();
      landed(p.r, p.k);
      cur = { r: p.r, k: p.k };
      if (/\s$/.test(v)) step(1); else activate(p.r, p.k);
      coachNext(p.r);
      return;
    }
    if (v === '-') { inp.value = ''; return; }
    row.cells[cur.k] = v;
    commit('type');
    if (v.length > 1 && v.endsWith('-')) step(1); // syllable continues on the next step
  });
  /**
   * A guided bar: lay its words onto the guide's slots in order, then go to the next empty slot
   * (or the next bar once they're all filled).
   */
  function followGuide(r, next) {
    const R = rows[r];
    R.cells = SH.applyFlow(barView(R.cells).text, R.guide, R.cells.length);
    commit();
    const lf = lastFilled(r), g = R.guide.find((k) => k > lf);
    if (g == null) barDone(); else { buzz([5, 35, 5]); sound('slot'); }
    cur = { r, k: lf < 0 ? 0 : lf };
    if (!next) activate(r, cur.k);
    else if (g == null) nextBar();
    else activate(r, g);
  }
  /** Enter ends the line: split the word in the current step across the steps after it first. */
  function endLine() {
    const row = rows[cur.r], v = (row.cells[cur.k] || '').trim();
    if (v && !/\s/.test(v) && wordSteps(v).length > 1) { const p = placeWords(cur.r, cur.k, [v]); cur = { r: p.r, k: p.k }; commit(); }
    const r = cur.r;
    if (lastFilled(r) >= 0) barDone();
    nextBar();
    coachNext(r);
  }

  inp.addEventListener('keydown', (e) => {
    if (!cur) return;
    const s = inp.selectionStart, en = inp.selectionEnd;
    if (e.key === 'Enter') { e.preventDefault(); endLine(); }
    else if (e.key === 'Backspace' && !inp.value) { e.preventDefault(); stepBack(); }
    else if (e.key === 'Tab') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
    else if (e.key === 'ArrowRight' && s === inp.value.length) { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowLeft' && s === 0 && en === 0) { e.preventDefault(); step(-1); }
    else if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); nudgeBar(cur.r, e.key === 'ArrowUp' ? -1 : 1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); vert(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); vert(-1); }
    else if (e.key === 'Escape') inp.blur();
  });
  // Mobile keyboards don't always send keydown — handle Backspace/Enter here too.
  inp.addEventListener('beforeinput', (e) => {
    if (!cur) return;
    if (e.inputType === 'deleteContentBackward' && !inp.value) { e.preventDefault(); stepBack(); }
    else if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') { e.preventDefault(); endLine(); }
  });
  inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp) { inp.hidden = true; if (tbar) tbar.hidden = true; } }, 0));

  VA.cell = (el) => activate(rowOf(el), +el.dataset.k, { select: true }); // typing replaces the step

  // ----- hold a step to drag it onto another -----
  // A ring fills while you hold; the step lifts into a label that follows your finger and snaps
  // onto steps. Over words, they slide along to show the shift you'll get; pause there and it
  // switches to replace. Let go where you started for the step menu; off the grid cancels.
  // A word from the rhymes, the strip or the bank drags the same way (drag.from.word), from below.
  const drag = { t: 0, ringT: 0, from: null, on: false, ghost: null, over: null, raf: 0, x: 0, y: 0, sx: 0, sy: 0, mouse: false, suppress: false, mode: 'move', hold: 0, left: false, inSheet: false, moved: [] };
  const cellAt = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest('#lines .cell'); };
  const HOLD_MS = { mouse: 450, touch: 320 };
  const word = (s) => s.trim().replace(/-$/, '');
  /** Where the sheet ends: the top of the dock, or of its panel when one is open. */
  const dockTop = () => { const p = $('#panel'); return Math.min(dock.getBoundingClientRect().top, p && !p.hidden ? p.getBoundingClientRect().top : Infinity); };

  function dragStart() {
    const { r, k, el } = drag.from;
    el.classList.remove('holding');
    drag.on = true;
    drag.left = false;
    inp.blur();
    inp.hidden = true;
    el.classList.add('lift');
    buzz(10);
    const txt = drag.from.word || rows[r].cells[k].trim();
    if (txt) {
      drag.ghost = document.createElement('div');
      drag.ghost.className = 'drag-ghost';
      drag.ghost.innerHTML = '<b></b><span class="gb"></span>';
      drag.ghost.firstChild.textContent = word(txt);
      document.body.appendChild(drag.ghost);
    }
    dragMove(drag.x, drag.y);
    autoScroll();
  }

  /** Slide the words from step tk of row tr to where a shift would put them (one step later, up to the next rest). */
  function shiftPreview(tr, tk) {
    const row = rows[tr], from = drag.from, L = row.cells.length - 1;
    let j = tk;
    while (j <= L && row.cells[j].trim() && !(tr === from.r && j === from.k)) j++;
    const cells = blkEl(tr).querySelectorAll('.cell');
    const next = j > L && isBarRow(tr + 1) && blkEl(tr + 1);
    for (let k = tk; k < Math.min(j, L + 1); k++) {
      const dest = k < L ? cells[k + 1] : next && next.querySelectorAll('.cell')[0];
      const ct = cells[k].querySelector('.ct');
      if (!dest || !ct) continue;
      const a = cells[k].getBoundingClientRect(), d = dest.getBoundingClientRect();
      cells[k].classList.add('fly');
      ct.style.transform = `translate(${d.left - a.left}px, ${d.top - a.top}px)`;
      drag.moved.push(cells[k]);
    }
  }
  function clearPreview() {
    drag.moved.forEach((c) => { c.classList.remove('fly'); const ct = c.querySelector('.ct'); if (ct) ct.style.transform = ''; });
    drag.moved = [];
    $$('.cell.replace', box).forEach((c) => c.classList.remove('replace'));
  }
  function setMode(m) {
    drag.mode = m;
    if (drag.ghost) { drag.ghost.dataset.mode = m; drag.ghost.querySelector('.gb').textContent = { shift: 'Shift', replace: 'Replace', move: '' }[m]; }
  }

  function dragMove(x, y) {
    drag.x = x; drag.y = y;
    if (y < dockTop() - 20) drag.inSheet = true;
    if (!drag.ghost) return;
    const c = cellAt(x, y);
    const target = c && c !== drag.from.el ? c : null;
    if (target) drag.left = true;
    // the label snaps above the step it's over, and follows the finger elsewhere
    if (target) {
      const r = target.getBoundingClientRect();
      drag.ghost.classList.add('snap');
      drag.ghost.style.transform = `translate(${r.left + r.width / 2}px, ${r.top}px) translate(-50%, -112%)`;
    } else {
      drag.ghost.classList.remove('snap');
      drag.ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, -150%)`;
    }
    if (c === drag.over) return;
    clearTimeout(drag.hold);
    clearPreview();
    if (drag.over) drag.over.classList.remove('drop');
    drag.over = c;
    if (!target) { setMode('move'); return; }
    target.classList.add('drop');
    const tr = rowOf(target), tk = +target.dataset.k;
    buzz(tk % (rows[tr].cells.length / 4) === 0 ? 8 : 3); // firmer over a beat
    if (!rows[tr].cells[tk].trim()) { setMode('move'); return; }
    setMode('shift');
    shiftPreview(tr, tk);
    // pause on the words to replace them instead
    drag.hold = setTimeout(() => {
      if (drag.over !== target) return;
      clearPreview();
      target.classList.add('replace');
      setMode('replace');
      buzz(12);
    }, 650);
  }

  /** Scroll while a step is held near the top bar or the dock — faster the closer to the edge. */
  function autoScroll() {
    if (!drag.on) return;
    const top = topbar.getBoundingClientRect().bottom, bot = dock.getBoundingClientRect().top, zone = 90;
    const pull = drag.from.word && !drag.inSheet ? 0 // a word still over the dock: not until it's out over the sheet
      : drag.y < top + zone ? -(top + zone - drag.y) : drag.y > bot - zone ? drag.y - (bot - zone) : 0;
    if (pull) {
      window.scrollBy(0, Math.sign(pull) * Math.ceil(26 * Math.min(1, Math.abs(pull) / zone) ** 2));
      dragMove(drag.x, drag.y);
    }
    drag.raf = requestAnimationFrame(autoScroll);
  }

  /** The label floats back to where it came from. */
  function flyHome(ghost, el) {
    if (calm() || !el || !el.isConnected) { ghost.remove(); return; }
    const r = el.getBoundingClientRect();
    ghost.classList.remove('snap');
    ghost.classList.add('home');
    ghost.style.transform = `translate(${r.left + r.width / 2}px, ${r.top + r.height / 2}px) translate(-50%, -50%) scale(0.6)`;
    ghost.style.opacity = '0';
    setTimeout(() => ghost.remove(), 220);
  }

  function dragEnd(drop) {
    clearTimeout(drag.t);
    clearTimeout(drag.ringT);
    clearTimeout(drag.hold);
    cancelAnimationFrame(drag.raf);
    const { from, over, on, ghost, mode, left, inSheet } = drag;
    if (from) from.el.classList.remove('holding', 'lift');
    if (over) over.classList.remove('drop');
    Object.assign(drag, { t: 0, from: null, on: false, ghost: null, over: null, mode: 'move', inSheet: false });
    if (drag.lexLater) { drag.lexLater = false; setTimeout(paintAll, 0); }
    if (!on) return;
    drag.suppress = true; // swallow the click that follows the drop
    setTimeout(() => { drag.suppress = false; }, 400);
    const back = !over || (over === from.el && left);
    // a rhyme held and let go where it lifted: pinned to the bank, as holding one always did
    if (drop && from.word && from.pin && !left && !inSheet) { if (ghost) ghost.remove(); from.pin(); return; }
    if (!drop || back) { clearPreview(); if (ghost) flyHome(ghost, from.el); return; } // cancelled
    if (ghost) ghost.remove();
    if (from.word) { dropWord(from.word, rowOf(over), +over.dataset.k, mode); return; }
    if (over === from.el) { clearPreview(); stepMenu(from.r, from.k); return; }
    moveStep(from.r, from.k, rowOf(over), +over.dataset.k, mode);
  }

  /** Drop a step's words onto another: onto a rest it moves; onto words it shifts them along or replaces them. */
  function moveStep(fr, fk, tr, tk, mode) {
    const text = rows[fr].cells[fk];
    if (!text.trim()) { clearPreview(); return; }
    const there = rows[tr].cells[tk].trim();
    SH.moveStep(rows, fr, fk, tr, tk, mode === 'shift', onInsert);
    commit(); // the previewed words glide from where they are to where they land
    clearPreview();
    activate(tr, tk, { focus: false });
    buzz(12);
    sound();
    if (mode === 'replace' && there) toast(`Replaced “${word(there)}”`, { label: 'Undo', fn: undo });
  }

  /** Drop a word onto a step: onto a rest it lands there; onto words it shifts them along or replaces that word. */
  function dropWord(w, tr, tk, mode) {
    clearPreview();
    const old = mode === 'replace' ? wordAt(tr, tk) : null;
    if (old) for (let i = old.k0; i <= old.k1; i++) rows[tr].cells[i] = '';
    const p = placeWords(tr, old ? old.k0 : tk, [w], false);
    commit();
    activate(p.r, Math.min(lastStep(p.r), p.k + 1), { focus: false });
    buzz(12);
    sound();
    if (old) toast(`Swapped “${old.text}” for “${w}”`, { label: 'Undo', fn: undo });
  }

  function stepMenu(r, k) {
    const row = rows[r];
    const n = rows.slice(0, r + 1).filter((x) => x.type === 'bar').length;
    sheet({
      title: `Bar ${n} · step ${k + 1}`,
      items: [
        { label: 'Insert a rest here', icon: 'plus', hint: 'Pushes the words from here one step later', onClick: () => { pushAt(r, k); commit(); } },
        { label: 'Delete this step', icon: 'minus', hint: 'Pulls the words after it one step earlier', onClick: () => { pullAt(row, k); commit(); } },
        ...(row.cells[k].trim() ? [{ label: 'Clear step', icon: 'x', onClick: () => { const w = row.cells[k]; row.cells[k] = ''; commit(); toast(`Cleared “${word(w)}”`, { label: 'Undo', fn: undo }); } }] : []),
      ],
    });
  }

  box.addEventListener('pointerdown', (e) => {
    const c = e.target.closest('.cell');
    if (!c || e.button > 0) return;
    dragEnd(false);
    drag.from = { r: rowOf(c), k: +c.dataset.k, el: c };
    drag.x = drag.sx = e.clientX;
    drag.y = drag.sy = e.clientY;
    drag.mouse = e.pointerType === 'mouse';
    const ms = drag.mouse ? HOLD_MS.mouse : HOLD_MS.touch;
    // a ring fills while you hold (it starts just past a tap's length, so taps don't flash it)
    c.style.setProperty('--hold', `${ms - 120}ms`);
    drag.ringT = setTimeout(() => { if (drag.from && drag.from.el === c && !drag.on) c.classList.add('holding'); }, 120);
    drag.t = setTimeout(dragStart, ms);
  });
  const onDragMove = (e) => {
    if (!drag.from) return;
    if (drag.on) { e.preventDefault(); dragMove(e.clientX, e.clientY); return; }
    const moved = Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy);
    if (drag.mouse && moved > 6 && (drag.from.word || rows[drag.from.r].cells[drag.from.k].trim())) { clearTimeout(drag.t); clearTimeout(drag.ringT); drag.x = e.clientX; drag.y = e.clientY; dragStart(); }
    else if (!drag.mouse && moved > 10) dragEnd(false); // a scroll or a swipe, not a hold
  };
  const onDragUp = (e) => dragEnd(e.type === 'pointerup');
  document.addEventListener('pointermove', onDragMove);
  document.addEventListener('pointerup', onDragUp);
  document.addEventListener('pointercancel', onDragUp);
  box.addEventListener('touchmove', (e) => { if (drag.on) e.preventDefault(); }, { passive: false }); // hold the page still while dragging
  box.addEventListener('contextmenu', (e) => { if (e.target.closest('.cell')) e.preventDefault(); });
  const swallowClick = (e) => { if (drag.suppress) { drag.suppress = false; e.stopPropagation(); e.preventDefault(); } };
  box.addEventListener('click', swallowClick, true);

  // a word chip: with a mouse, drag it; on a touchscreen, hold it until it lifts
  const onChipDown = (e) => {
    const c = e.target.closest('#rres [data-w], [data-a="ins"][data-w]');
    if (!c || e.button > 0 || !E) return;
    dragEnd(false);
    const pin = c.closest('#rres') ? () => { c.classList.toggle('pinned', toggleBank(c.dataset.w)); updateStrip(true); buzz(12); } : null;
    drag.from = { r: -1, k: -1, el: c, word: c.dataset.w, pin };
    drag.x = drag.sx = e.clientX;
    drag.y = drag.sy = e.clientY;
    drag.mouse = e.pointerType === 'mouse';
    if (!drag.mouse) drag.t = setTimeout(dragStart, HOLD_MS.touch);
  };
  const onChipTouch = (e) => { if (drag.on) e.preventDefault(); }; // the panel and the strip hold still too
  dock.addEventListener('pointerdown', onChipDown);
  dock.addEventListener('touchmove', onChipTouch, { passive: false });
  dock.addEventListener('click', swallowClick, true);

  // ----- drag a bar by its ≡: drop it between any two bars, in any section (one Undo) -----
  const bd = { row: null, el: null, ghost: null, mark: null, sy: 0, y: 0, dy: 0, on: false, slot: null, raf: 0, frame: 0 };
  box.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.bgrip');
    if (!g || e.button > 0) return;
    e.preventDefault();
    const el = g.closest('.blk.bar');
    Object.assign(bd, { row: rows[rowOf(el)], el, sy: e.clientY, y: e.clientY, on: false, slot: null });
  });
  /** Where a dragged bar can land: before any bar, after a label (a section's start), after a section's last bar. */
  function barSlots() {
    const out = [];
    for (const b of box.querySelectorAll('.blk[data-r]')) {
      const r = +b.dataset.r, x = rows[r];
      if (!x || x.type === 'blank') continue;
      const rc = b.getBoundingClientRect();
      if (x.type === 'label') { out.push({ y: rc.bottom + 2, ref: x, before: false }); continue; }
      out.push({ y: rc.top - 2, ref: x, before: true });
      let n = r + 1;
      while (n < rows.length && rows[n].type === 'blank') n++;
      if (n >= rows.length || rows[n].type === 'label') out.push({ y: rc.bottom + 2, ref: x, before: false });
    }
    return out;
  }
  function bdPlace() {
    bd.frame = 0;
    if (!bd.on) return;
    bd.ghost.style.transform = `translateY(${bd.y - bd.dy}px)`;
    let best = null;
    for (const s of barSlots()) if (!best || Math.abs(s.y - bd.y) < Math.abs(best.y - bd.y)) best = s;
    bd.slot = best;
    const still = !best || best.ref === bd.row || bdIndex() === rows.indexOf(bd.row);
    bd.mark.hidden = still;
    if (best && !still) {
      const br = box.getBoundingClientRect();
      Object.assign(bd.mark.style, { left: `${br.left}px`, width: `${br.width}px`, transform: `translateY(${best.y - 2}px)` });
    }
  }
  /** The row index the dragged bar would end up at. */
  function bdIndex() {
    const s = bd.slot, next = rows.filter((x) => x !== bd.row);
    const at = next.indexOf(s.ref);
    return s.before ? at : at + 1;
  }
  const bdScroll = () => {
    bd.raf = 0;
    if (!bd.on) return;
    const top = gs.getBoundingClientRect().top > 0 ? gs.getBoundingClientRect().top + 40 : 140, bot = dockTop() - 40;
    const v = bd.y < top ? -(top - bd.y) : bd.y > bot ? bd.y - bot : 0;
    if (!v) return;
    window.scrollBy(0, Math.max(-22, Math.min(22, v / 2.5)));
    bdPlace();
    bd.raf = requestAnimationFrame(bdScroll);
  };
  function bdStart() {
    bd.on = true;
    dragEnd(false);
    const rc = bd.el.getBoundingClientRect();
    bd.dy = bd.sy - rc.top;
    bd.ghost = bd.el.cloneNode(true);
    bd.ghost.classList.add('bghost');
    bd.ghost.removeAttribute('data-r');
    Object.assign(bd.ghost.style, { left: `${rc.left}px`, width: `${rc.width}px` });
    bd.mark = document.createElement('div');
    bd.mark.className = 'bdrop';
    document.body.append(bd.ghost, bd.mark);
    bd.el.classList.add('bdragged');
    document.body.classList.add('bar-dragging');
    buzz(10);
  }
  const onBarDragMove = (e) => {
    if (!bd.row) return;
    bd.y = e.clientY;
    if (!bd.on) { if (Math.abs(bd.y - bd.sy) < 5) return; bdStart(); }
    e.preventDefault();
    if (!bd.frame) bd.frame = requestAnimationFrame(bdPlace);
    if (!bd.raf) bd.raf = requestAnimationFrame(bdScroll);
  };
  const onBarDragUp = (e) => {
    if (!bd.row) return;
    const { row, on } = bd;
    bd.row = null;
    if (!on) return;
    bd.on = false;
    cancelAnimationFrame(bd.frame); cancelAnimationFrame(bd.raf);
    bd.frame = bd.raf = 0;
    if (e.type === 'pointerup') { bd.y = e.clientY; bd.on = true; bdPlace(); bd.on = false; }
    bd.ghost.remove(); bd.mark.remove();
    bd.el.classList.remove('bdragged');
    document.body.classList.remove('bar-dragging');
    drag.suppress = true;
    setTimeout(() => { drag.suppress = false; }, 300);
    if (e.type !== 'pointerup' || !bd.slot || bd.slot.ref === row) return;
    const at = bdIndex();
    if (at === rows.indexOf(row)) return;
    const was = secName(rows.indexOf(row));
    const next = rows.filter((x) => x !== row);
    next.splice(at, 0, row);
    if (!applyOrder(next, row)) return;
    sound('slot');
    const now = secName(rows.indexOf(row));
    toast(now !== was && now ? `Bar moved into ${now}` : 'Bar moved', { label: 'Undo', fn: undo });
  };
  /** The section a row is in (its label's text), or ''. */
  const secName = (r) => { for (let x = r; x >= 0; x--) if (rows[x].type === 'label') return rows[x].text; return ''; };
  document.addEventListener('pointermove', onBarDragMove, { passive: false });
  document.addEventListener('pointerup', onBarDragUp);
  document.addEventListener('pointercancel', onBarDragUp);
  const onBarKey = (e) => { if (e.key === 'Escape' && bd.on) onBarDragUp({ type: 'pointercancel' }); };
  document.addEventListener('keydown', onBarKey);

  // ----- swipe a bar: left to delete, right to duplicate (Undo in the message) -----
  const sw = { el: null, x0: 0, y0: 0, dx: 0, on: false, dead: false, armed: false };
  box.addEventListener('touchstart', (e) => {
    const b = e.target.closest('.blk.bar');
    if (!b || e.touches.length > 1 || e.target.closest('.bgrip')) { sw.el = null; return; }
    Object.assign(sw, { el: b, x0: e.touches[0].clientX, y0: e.touches[0].clientY, dx: 0, on: false, dead: false, armed: false });
  }, { passive: true });
  box.addEventListener('touchmove', (e) => {
    if (!sw.el || sw.dead || drag.on) return;
    const dx = e.touches[0].clientX - sw.x0, dy = e.touches[0].clientY - sw.y0;
    if (!sw.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { sw.dead = true; return; } // a scroll
      if (Math.abs(dx) < 16 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      sw.on = true;
      dragEnd(false);
      sw.el.classList.add('swiping');
    }
    e.preventDefault();
    sw.dx = dx;
    const p = Math.min(1, Math.abs(dx) / (sw.el.offsetWidth * 0.35));
    sw.el.dataset.swipe = dx < 0 ? 'del' : 'dup';
    sw.el.style.setProperty('--sw', p.toFixed(2));
    sw.el.style.transform = `translateX(${dx}px)`;
    if (p >= 1 && !sw.armed) { sw.armed = true; buzz(10); } else if (p < 1) sw.armed = false;
  }, { passive: false });
  const swipeEnd = () => {
    const { el, on, armed, dx } = sw;
    sw.el = null;
    if (!el || !on) return;
    drag.suppress = true;
    setTimeout(() => { drag.suppress = false; }, 300);
    const r = rowOf(el);
    const settle = () => { el.classList.remove('swiping'); el.style.transform = ''; delete el.dataset.swipe; };
    el.classList.add('spring');
    setTimeout(() => el.classList.remove('spring'), 380);
    if (!armed) { settle(); return; }
    if (dx < 0) {
      // slide away, then delete
      el.style.transform = `translateX(${-el.offsetWidth * 1.1}px)`;
      setTimeout(() => {
        const n = rows.filter((x) => x.type === 'bar').length;
        if (n <= 1) rows[r].cells = newBarRow().cells;
        else { rows.splice(r, 1); if (cur && cur.r === r) cur = null; else if (cur && cur.r > r) cur.r--; if (nowLine > r) nowLine--; }
        commit();
        sound('remove');
        toast(n <= 1 ? 'Bar cleared' : 'Bar deleted', { label: 'Undo', fn: undo });
      }, calm() ? 0 : 180);
    } else {
      settle();
      rows.splice(r + 1, 0, JSON.parse(JSON.stringify(rows[r])));
      if (cur && cur.r > r) cur.r++;
      if (nowLine > r) nowLine++;
      commit();
      toast('Bar duplicated', { label: 'Undo', fn: undo });
    }
  };
  box.addEventListener('touchend', swipeEnd);
  box.addEventListener('touchcancel', swipeEnd);

  // ----- pinch the grid: bigger steps to hit, or more of the song on screen -----
  const pinch = { on: false, d0: 1, z0: 1 };
  const spread = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
  box.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) return;
    Object.assign(pinch, { on: true, d0: spread(e.touches), z0: zoom() });
    dragEnd(false);
  }, { passive: true });
  box.addEventListener('touchmove', (e) => {
    if (!pinch.on || e.touches.length < 2) return;
    e.preventDefault();
    S.settings.zoom = clamp((pinch.z0 * spread(e.touches)) / pinch.d0, 0.8, 1.6);
    gs.style.setProperty('--cz', S.settings.zoom.toFixed(3));
    placeInput();
  }, { passive: false });
  const pinchEnd = (e) => {
    if (!pinch.on || e.touches.length) return;
    pinch.on = false;
    setZoom(Math.round(zoom() * 20) / 20);
  };
  box.addEventListener('touchend', pinchEnd);
  box.addEventListener('touchcancel', pinchEnd);
  function setZoom(z) {
    S.settings.zoom = clamp(z, 0.8, 1.6);
    saveSettings();
    gs.style.setProperty('--cz', S.settings.zoom);
    refitAll();
    placeInput();
    toast(`Steps at ${Math.round(S.settings.zoom * 100)}%`);
  }
  // a bar's number: tap it to hear the bar (its words as blips, twice over its beat)
  VA['hear-bar'] = (el) => hearBar(rowOf(el));
  VA['bar-go'] = (el) => {
    const r = rowOf(el), g = rows[r].guide, lf = lastFilled(r);
    // a guided bar opens at its next empty slot
    const rf = rhymeFirst(r);
    activate(r, rf >= 0 && lf < 0 ? rf : g ? (g.find((k) => k > lf) ?? g[g.length - 1]) : Math.min(lastStep(r), lf + 1));
  };
  VA['add-bar'] = () => activate(insertBar(rows.length), 0);
  VA['add-sec'] = async () => {
    const name = await ask({ title: 'New section', placeholder: 'Verse 2, Hook, Bridge…', ok: 'Add' });
    if (!name) return;
    const twin = rows.findIndex((x, i) => x.type === 'label' && sameName(x.text, name) && secRows(i).some((y) => y.type === 'bar' && y.cells.some((c) => c.trim())));
    if (twin >= 0 && await confirmBox({ title: `Another ${rows[twin].text}?`, message: `Copy its bars, and keep the two the same: change either one and the other follows. Unlink any time from the label.`, ok: 'Copy and link', cancel: 'Start empty' })) {
      const at = repeatLinked(twin, rows[twin].text);
      const b = blkEl(at);
      if (b) b.scrollIntoView({ block: 'start', behavior: 'smooth' });
      toast(`${rows[twin].text} copied and linked`, { label: 'Undo', fn: undo });
      return;
    }
    if (rows.length && rows[rows.length - 1].type !== 'blank') rows.push({ type: 'blank' });
    rows.push({ type: 'label', text: name }, newBarRow());
    commit();
    activate(rows.length - 1, 0);
  };
  VA.label = (el) => {
    const r = rowOf(el);
    sheet({
      title: rows[r].text,
      items: [
        { label: 'Rehearse', icon: 'loop', hint: 'Loop it over the beat, words lit as you go', onClick: () => { let z = r; while (z + 1 < rows.length && rows[z + 1].type !== 'label') z++; rehearse(r + 1, z, rows[r].text); } },
        { label: 'Write in Flow', icon: 'pen', hint: 'Over the beat, without stopping — each line into its next empty bar', onClick: () => openFlow(r) },
        { label: 'Write by template', icon: 'sparkle', hint: 'A stress shape on every bar, rhyme first, filled a beat at a time', onClick: () => { let b = r + 1; while (b < rows.length && rows[b].type === 'blank') b++; if (!isBarRow(b)) b = insertBar(r + 1); templateSheet(b, { section: true }); } },
        { label: 'Record this section', icon: 'mic', hint: 'A count-in, then just its bars over the beat — a take of its own', onClick: () => { let z = r; while (z + 1 < rows.length && rows[z + 1].type !== 'label') z++; recordSection(r + 1, z, rows[r].text); } },
        ...(S.bars.length ? [{ label: 'Fill…', icon: 'bank', hint: 'From your bar bank: its empty bars in one go, or the best fit for a bar', onClick: () => fillMenu(r) }] : []),
        ...(secRows(r).some((y) => y.type === 'bar' && y.cells.some((c) => c.trim())) ? [{ label: 'Repeat it, linked', icon: 'copy', hint: 'A copy at the end of the song that stays the same as this one', onClick: () => { const at = repeatLinked(r); const b = blkEl(at); if (b) b.scrollIntoView({ block: 'start', behavior: 'smooth' }); toast(`${rows[r].text} repeated and linked`, { label: 'Undo', fn: undo }); } }] : []),
        ...(rows.some((x, i) => x.type === 'label' && i !== r && sameName(x.text, rows[r].text) && (!x.link || x.link !== rows[r].link)) ? [{ label: `Link the other ${rows[r].text}s`, icon: 'loop', hint: 'They take these words, and stay the same from now on', onClick: () => { const n = linkOthers(r); toast(`${plural(n, 'section')} linked`, { label: 'Undo', fn: undo }); } }] : []),
        ...(rows[r].link ? [{ label: 'Unlink', icon: 'x', hint: 'Change this one without the others following', onClick: () => { const k = rows[r].link; delete rows[r].link; if (rows.filter((x) => x.type === 'label' && x.link === k).length < 2) rows.forEach((x) => { if (x.link === k) delete x.link; }); commit(); toast('Unlinked', { label: 'Undo', fn: undo }); } }] : []),
        { label: 'Move…', icon: 'order', hint: 'The whole section with its bars, or its bars one by one', onClick: () => rearrange(rows[r]) },
        { label: 'More…', icon: 'more', hint: 'Harvest lines, rename, remove the label', onClick: () => labelMore(r) },
      ],
    });
  };
  // the section actions you reach for less often
  function labelMore(r) {
    sheet({
      title: rows[r].text,
      items: [
        { label: 'Harvest lines…', icon: 'sparkle', hint: 'Pick the lines that hit, copy them on', onClick: () => { let z = r; while (z + 1 < rows.length && rows[z + 1].type !== 'label') z++; harvestSheet(ed, r + 1, z, rows[r].text); } },
        { label: 'Rename section', icon: 'edit', onClick: async () => { const v = await ask({ title: 'Rename section', value: rows[r].text }); if (v) { rows[r].text = v; commit(); } } },
        { label: 'Remove label', icon: 'trash', danger: true, onClick: () => { rows.splice(r, 1); if (cur && cur.r > r) cur.r--; commit(); } },
      ],
    });
  }
  VA['bar-menu'] = (el) => {
    const r = rowOf(el);
    const row = rows[r];
    sheet({
      title: `Bar ${el.dataset.n}`,
      items: [
        ...(S.bars.length ? [{ label: 'Fill…', icon: 'bank', hint: row.cells.some((c) => c.trim()) ? 'A banked bar below this one' : 'The banked bars that fit here, or its whole section', onClick: () => fillMenu(r) }] : []),
        { label: 'Rhythm…', icon: 'flow', hint: 'Cadences, triplets, mumble or tap one in', onClick: () => rhythmSheet(r) },
        row.shape ? { label: 'Build by template', icon: 'sparkle', hint: 'Rhyme first, then fill it a beat at a time', onClick: () => buildSheet(r) }
          : { label: 'Template…', icon: 'sparkle', hint: 'Its stress shape to write into — this bar’s, or one of yours', onClick: () => templateSheet(r) },
        { label: 'Move…', icon: 'order', hint: 'Up, down, into another section — or rearrange the whole song', onClick: () => rearrange(row) },
        ...(row.cells.some((c) => c.trim()) ? [{ label: 'Punch in from here…', icon: 'mic', hint: 'Re-record just these bars — the song’s take keeps the rest', onClick: () => punchSheet(r) }] : []),
        { label: 'Insert bar above', icon: 'plus', onClick: () => { if (cur && cur.r >= r) cur.r++; insertBar(r); activate(r, 0); } },
        { label: 'Insert bar below', icon: 'plus', onClick: () => { if (cur && cur.r > r) cur.r++; insertBar(r + 1); activate(r + 1, 0); } },
        { label: 'Clear bar', icon: 'x', onClick: () => { row.cells = newBarRow().cells; commit(); } },
        ...(row.cells.some((c) => c.trim()) ? [{ label: 'Move to bar bank', icon: 'bank', hint: 'Out of this song, kept for later', onClick: () => moveToBank(r) }] : []),
        {
          label: 'Delete bar', icon: 'trash', danger: true,
          onClick: () => {
            if (rows.filter((x) => x.type === 'bar').length <= 1) { row.cells = newBarRow().cells; commit(); return; }
            rows.splice(r, 1);
            if (cur && cur.r === r) cur = null; else if (cur && cur.r > r) cur.r--;
            commit();
          },
        },
      ],
    });
  };

  /** A bar out of the song and into the bar bank (an only bar is emptied instead). Undo puts it back. */
  async function moveToBank(r) {
    const row = rows[r];
    const b = await bankAdd(row.cells, f);
    if (ed.gone) return;
    if (rows.filter((x) => x.type === 'bar').length <= 1) row.cells = newBarRow().cells;
    else { rows.splice(r, 1); if (cur && cur.r === r) cur = null; else if (cur && cur.r > r) cur.r--; if (nowLine > r) nowLine--; }
    commit();
    sound('remove');
    toast('Moved to the bar bank', { label: 'Undo', fn: () => { undo(); bankRemove(b.id); } });
  }
  // ----- rearrange: bars up and down (across sections too), sections with all their bars -----
  /**
   * The song as sections: [{ label: row | null, bars: [[bar, ...blank rows under it]] }]. The first
   * is the bars above any label. Blank rows at a section's end aren't kept: unitRows puts one back
   * before each label.
   */
  function sectionUnits(list = rows) {
    const out = [{ label: null, bars: [] }];
    list.forEach((x) => {
      if (x.type === 'label') out.push({ label: x, bars: [] });
      else if (x.type === 'bar') out[out.length - 1].bars.push([x]);
      else { const s = out[out.length - 1]; if (s.bars.length) s.bars[s.bars.length - 1].push(x); }
    });
    out.forEach((s) => { const g = s.bars[s.bars.length - 1]; if (g) g.splice(1); });
    return out;
  }
  function unitRows(units) {
    const out = [];
    units.forEach((s) => {
      if (s.label) { if (out.length) out.push({ type: 'blank' }); out.push(s.label); }
      s.bars.forEach((g) => out.push(...g));
    });
    return out;
  }
  /** In units: bar bi of section si one place up (d -1) or down — past its neighbour, or over a section's edge. Its new [si, bi], or null at either end. */
  function stepBar(units, si, bi, d) {
    const s = units[si], g = s.bars[bi];
    let ti = si, tj = bi + d;
    if (tj < 0 || tj >= s.bars.length) {
      ti = si + d;
      if (ti < 0 || ti >= units.length || (ti === 0 && !units[0].bars.length)) return null;
      tj = d < 0 ? units[ti].bars.length : 0;
    }
    s.bars.splice(bi, 1);
    units[ti].bars.splice(tj, 0, g);
    return [ti, tj];
  }
  /** A whole section one place up or down (the bars above the first label stay first). Its new index, or null. */
  function stepSec(units, si, d) {
    const ti = si + d;
    if (si < 1 || ti < 1 || ti >= units.length) return null;
    units.splice(ti, 0, ...units.splice(si, 1));
    return ti;
  }
  /**
   * The sheet in a new order (the same row objects); false if nothing moved. moved: the bar that
   * moved, so a linked section it went into is the one the others copy (not the one it left).
   */
  function applyOrder(next, moved) {
    const key = (l) => l.filter((x) => x.type !== 'blank');
    const a = key(rows), b = key(next);
    if (a.length === b.length && a.every((x, i) => x === b[i])) return false;
    const at = cur ? rows[cur.r] : null, k = cur ? cur.k : 0;
    rows.splice(0, rows.length, ...next);
    const m = moved && moved.type === 'bar' ? rows.indexOf(moved) : -1;
    cur = m >= 0 ? { r: m, k: 0 } : null;
    nowLine = -1;
    commit();
    cur = null;
    const r = at ? rows.indexOf(at) : -1;
    if (r >= 0 && isBarRow(r)) activate(r, Math.min(k, lastStep(r)));
    return true;
  }
  /** Where a bar row sits in the units: [si, bi]. */
  const unitOf = (units, row) => { for (let i = 0; i < units.length; i++) { const j = units[i].bars.findIndex((g) => g[0] === row); if (j >= 0) return [i, j]; } return null; };
  /** Alt+↑ / Alt+↓ on the bar you're in. */
  function nudgeBar(r, d) {
    const units = sectionUnits(), p = unitOf(units, rows[r]);
    const to = p && stepBar(units, p[0], p[1], d);
    if (!to) return toast(d < 0 ? 'Already the first bar' : 'Already the last bar');
    const row = rows[r], k = cur ? cur.k : 0;
    applyOrder(unitRows(units), row);
    const nr = rows.indexOf(row);
    activate(nr, Math.min(k, lastStep(nr)));
    if (to[0] !== p[0]) toast(units[to[0]].label ? `Into ${units[to[0]].label.text}` : 'Above the first section', { label: 'Undo', fn: undo });
  }

  /**
   * Every bar and section in a list: drag one by its handle (a section takes its bars along), or
   * tap one and move it with ↑ ↓. The new order goes in when the sheet closes, in one Undo.
   * focus: the row to start on (a bar or a label).
   */
  function rearrange(focus) {
    let units = sectionUnits();
    let sel = null; // { s, b } — b -1 for a whole section
    if (focus) {
      if (focus.type === 'label') sel = { s: units.findIndex((u) => u.label === focus), b: -1 };
      else { const p = unitOf(units, focus); if (p) sel = { s: p[0], b: p[1] }; }
    }
    const line = (bar) => { const t = barView(bar.cells).text.trim(); return t ? esc(t) : '<i>empty bar</i>'; };
    const paint = () => {
      let n = 0;
      list.innerHTML = units.map((u, si) => {
        if (!u.label && !u.bars.length) return '';
        const head = u.label
          ? `<div class="rg-r rg-l${sel && sel.s === si && sel.b < 0 ? ' sel' : ''}" data-a="rgsel" data-s="${si}" data-b="-1"><button class="rg-h" aria-label="Move ${esc(u.label.text)}">${icon('grip')}</button><b>${esc(u.label.text)}</b>${u.label.link ? `<span class="lnk">${icon('loop', 'sm')}linked</span>` : ''}<small>${plural(u.bars.length, 'bar')}</small></div>`
          : '';
        const bars = u.bars.map((g, bi) => `<div class="rg-r rg-bar${sel && sel.s === si && sel.b === bi ? ' sel' : ''}" data-a="rgsel" data-s="${si}" data-b="${bi}"><button class="rg-h" aria-label="Move bar ${n + 1}">${icon('grip')}</button><span class="rg-n">${++n}</span><span class="rg-t">${line(g[0])}</span></div>`).join('');
        return `<div class="rg-s${u.label ? '' : ' top'}" data-s="${si}">${head}<div class="rg-bars">${bars}</div></div>`;
      }).join('');
      const q = sel && list.querySelector(`.rg-r[data-s="${sel.s}"][data-b="${sel.b}"]`);
      upB.disabled = dnB.disabled = !q;
      what.textContent = !sel ? 'Tap a bar or a section, then move it — or drag it by ≡' : sel.b < 0 ? `${units[sel.s].label.text}, with its ${plural(units[sel.s].bars.length, 'bar')}` : `Bar ${[...list.querySelectorAll('.rg-bar')].indexOf(q) + 1}`;
      return q;
    };
    const sh = sheet({
      title: 'Rearrange',
      cls: 'rg-sheet',
      html: `<div class="rg"></div><div class="rg-foot"><span class="rg-what"></span><button class="icon-btn" data-a="rgup" aria-label="Move up">${icon('up')}</button><button class="icon-btn" data-a="rgdn" aria-label="Move down">${icon('down')}</button><button class="btn primary" data-close>Done</button></div>`,
      actions: {
        rgsel: (el, e) => { if (e.target.closest('.rg-h')) return; sel = { s: +el.dataset.s, b: +el.dataset.b }; paint(); },
        rgup: () => move(-1),
        rgdn: () => move(1),
      },
    });
    const list = $('.rg', sh.el), upB = $('[data-a="rgup"]', sh.el), dnB = $('[data-a="rgdn"]', sh.el), what = $('.rg-what', sh.el);
    function move(d) {
      if (!sel) return;
      if (sel.b < 0) { const t = stepSec(units, sel.s, d); if (t == null) return buzz(8); sel.s = t; }
      else { const t = stepBar(units, sel.s, sel.b, d); if (!t) return buzz(8); sel = { s: t[0], b: t[1] }; }
      const q = paint();
      if (q) q.scrollIntoView({ block: 'nearest' });
    }
    // keys on a handle: ↑ ↓ move it
    list.addEventListener('keydown', (e) => {
      const h = e.target.closest('.rg-h');
      if (!h || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      const r = h.closest('.rg-r');
      sel = { s: +r.dataset.s, b: +r.dataset.b };
      move(e.key === 'ArrowUp' ? -1 : 1);
      const q = list.querySelector('.rg-r.sel .rg-h');
      if (q) q.focus();
    });

    // drag by the handle: the row (or the whole section) follows the pointer through the list
    const dg = { el: null, sec: false, y: 0, raf: 0 };
    const place = () => {
      const y = dg.y;
      if (dg.sec) {
        const secs = [...list.querySelectorAll('.rg-s:not(.top)')].filter((x) => x !== dg.el);
        const before = secs.find((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2 > y; });
        if (before ? dg.el.nextElementSibling !== before : list.lastElementChild !== dg.el) list.insertBefore(dg.el, before || null);
        return;
      }
      const secs = [...list.querySelectorAll('.rg-s')];
      const s = secs.filter((x) => x.getBoundingClientRect().top <= y).pop() || secs[0];
      const box = s.querySelector('.rg-bars');
      const before = [...box.children].filter((x) => x !== dg.el).find((x) => { const r = x.getBoundingClientRect(); return r.top + r.height / 2 > y; });
      if (dg.el.parentNode !== box || (before ? dg.el.nextElementSibling !== before : box.lastElementChild !== dg.el)) box.insertBefore(dg.el, before || null);
    };
    const scroll = () => {
      dg.raf = 0;
      if (!dg.el) return;
      const r = sh.el.getBoundingClientRect(), zone = 56;
      const v = dg.y < r.top + zone ? -(r.top + zone - dg.y) : dg.y > r.bottom - zone ? dg.y - (r.bottom - zone) : 0;
      if (!v) return;
      sh.el.scrollTop += Math.max(-18, Math.min(18, v / 3));
      place();
      dg.raf = requestAnimationFrame(scroll);
    };
    list.addEventListener('pointerdown', (e) => {
      const h = e.target.closest('.rg-h');
      if (!h || e.button > 0) return;
      e.preventDefault();
      const r = h.closest('.rg-r');
      dg.sec = r.classList.contains('rg-l');
      dg.el = dg.sec ? r.closest('.rg-s') : r;
      dg.y = e.clientY;
      sel = { s: +r.dataset.s, b: +r.dataset.b };
      list.querySelectorAll('.sel').forEach((x) => x.classList.remove('sel'));
      r.classList.add('sel');
      dg.el.classList.add('lift');
      list.classList.add('dragging');
      buzz(8);
    });
    const onMove = (e) => {
      if (!dg.el) return;
      e.preventDefault();
      dg.y = e.clientY;
      place();
      if (!dg.raf) dg.raf = requestAnimationFrame(scroll);
    };
    const onUp = () => {
      if (!dg.el) return;
      const el = dg.el;
      dg.el = null;
      el.classList.remove('lift');
      list.classList.remove('dragging');
      // read the new order off the list
      const was = units;
      const dragged = sel;
      units = [...list.querySelectorAll('.rg-s')].map((x) => ({ label: was[+x.dataset.s].label, bars: [...x.querySelectorAll('.rg-bar')].map((b) => was[+b.dataset.s].bars[+b.dataset.b]) }));
      if (!units.length || units[0].label) units.unshift({ label: null, bars: [] });
      if (dragged.b < 0) sel = { s: units.findIndex((u) => u.label === was[dragged.s].label), b: -1 };
      else { const p = unitOf(units, was[dragged.s].bars[dragged.b][0]); sel = p ? { s: p[0], b: p[1] } : null; }
      paint();
    };
    document.addEventListener('pointermove', onMove, { passive: false });
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
    list.addEventListener('touchmove', (e) => { if (dg.el) e.preventDefault(); }, { passive: false });

    const q = paint();
    if (q) setTimeout(() => q.scrollIntoView({ block: 'center' }), 30);
    sh.onclose = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      if (ed.gone) return;
      const s = sel && (sel.b < 0 ? units[sel.s].label : units[sel.s] && units[sel.s].bars[sel.b] && units[sel.s].bars[sel.b][0]);
      if (applyOrder(unitRows(units), s)) {
        sound('slot');
        toast('New order', { label: 'Undo', fn: undo });
        const b = s && blkEl(rows.indexOf(s));
        if (b) b.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
      }
    };
  }
  VA.rearrange = () => rearrange(cur ? rows[cur.r] : null);
  /** The words of the last written bar above row i (what a bar put at i would follow). */
  function lineBefore(i) {
    for (let x = i - 1; x >= 0; x--) {
      if (rows[x].type === 'label') return '';
      if (rows[x].type === 'bar' && rows[x].cells.some((c) => c.trim())) return barView(rows[x].cells).text;
    }
    return '';
  }
  /**
   * A banked bar into the song: into bar r if it's empty, otherwise just below it. It stays in the
   * bank, marked as in this song. fit: its words put onto this bar's drums.
   */
  function insertFromBank(r, b, { fit = false } = {}) {
    if (!b || ed.gone) return;
    let i = r;
    if (!rows[r].cells.some((c) => c.trim())) rows[r] = bankRow(b);
    else { i = r + 1; rows.splice(i, 0, bankRow(b)); if (cur && cur.r > r) cur.r++; if (nowLine > r) nowLine++; }
    if (fit) rows[i].cells = fitCells(b.text, i);
    commit();
    bankUse(b, f);
    toast(`Bar added from the bank${fit ? ', fitted to the beat' : ''}`, { label: 'Undo', fn: undo });
  }
  /**
   * Banked bars into the section that starts after label row `at`: into its empty bars first, then
   * as new bars at its end — fitted to the beat if asked. Returns how many went in.
   */
  function placeBank(at, list, fit) {
    let z = at;
    while (z + 1 < rows.length && rows[z + 1].type !== 'label') z++;
    let n = 0;
    for (const b of list) {
      let i = -1;
      for (let x = at + 1; x <= z; x++) if (rows[x].type === 'bar' && !rows[x].cells.some((c) => c.trim())) { i = x; break; }
      if (i < 0) {
        // after the section's last bar (a blank line at its end stays at the end)
        i = z + 1;
        while (i - 1 > at && rows[i - 1].type === 'blank') i--;
        rows.splice(i, 0, newBarRow());
        if (cur && cur.r >= i) cur.r++;
        if (nowLine >= i) nowLine++;
        z++;
      }
      rows[i] = bankRow(b);
      if (fit) rows[i].cells = fitCells(b.text, i);
      n++;
    }
    return n;
  }
  /** The bars of row r's section: [first row, last row]. */
  const secOf = (r) => { let a = r; while (a > 0 && rows[a - 1].type !== 'label') a--; let z = r; while (z + 1 < rows.length && rows[z + 1].type !== 'label') z++; return [a, z]; };
  /**
   * Banked bars for empty bar r, best first (FP.kit.scoreBars): a rhyme for the bar before it in its
   * section, the length (its guide's slots, the song's target, or its section's usual), its stresses
   * on this bar's drums once fitted, the song brief. Bars already in the song are left out.
   */
  function fillPicks(r) {
    if (!S.bars.length || !isBarRow(r)) return [];
    const prevText = lineBefore(r), prev = prevText ? lastWordOf(prevText) : '';
    const [a, z] = secOf(r);
    const lens = rows.slice(a, z + 1).filter((x) => x.type === 'bar' && x.cells.some((c) => c.trim())).map((x) => syl.count(barView(x.cells).text)).sort((p, q) => p - q);
    const want = rows[r].guide ? rows[r].guide.length : f.target || (lens.length >= 2 ? lens[lens.length >> 1] : null);
    const inSong = new Set(f.text.split('\n').map((l) => l.trim().toLowerCase()));
    const ctx = {
      prev, want, rhyme: rhymeMatch, lastWord: lastWordOf, count: (t) => syl.count(t), brief: briefSet(f),
      skip: (b) => inSong.has(b.text.trim().toLowerCase()),
    };
    const list = S.bars.map((b) => ({ id: b.id, text: b.text, unused: bankUnused(b) }));
    // the stresses on the beat (fitting each bar is the costly part): only for the leading ones
    const st = barSteps(f, r), d = f.track && !f.track.drums ? hitsFor(ord(r)) : st;
    const drums = d && new Set(range(16).filter((x) => ['kick', 'snare', 'clap'].some((t) => d[t] && d[t][x])));
    const pocket = (text) => { const p = FP.cadence.pocket(barView(fitCells(text, r)).cls, drums); return p.stressed ? p.inPocket / p.stressed : null; };
    const first = FP.kit.scoreBars(list, ctx).slice(0, 24).map((x) => x.b);
    return FP.kit.scoreBars(first, { ...ctx, pocket }).map((x) => ({ ...x, b: bankBar(x.b.id) })).filter((x) => x.b);
  }
  /**
   * Fill…: every way in from the bar bank, in one place. r: a bar, or a section's label (its first
   * empty bar, then). The section's empty bars in one go (unused bars in rhyming pairs), the best
   * fits for this bar (the rhyme, the length, the beat, the brief — with why), or the whole bank.
   */
  function fillMenu(r) {
    if (!S.bars.length) { toast('Your bar bank is empty — bank a few bars first'); return; }
    if (rows[r].type === 'label') {
      let first = -1, last = -1;
      for (let x = r + 1; x < rows.length && rows[x].type !== 'label'; x++) if (rows[x].type === 'bar') { last = x; if (first < 0 && !rows[x].cells.some((c) => c.trim())) first = x; }
      if (first < 0 && last < 0) { fillFromBank(r); return; }
      r = first >= 0 ? first : last;
    }
    const at = labelAbove(r), empty = !rows[r].cells.some((c) => c.trim());
    let empties = 0;
    for (let x = at + 1; at >= 0 && x < rows.length && rows[x].type !== 'label'; x++) if (rows[x].type === 'bar' && !rows[x].cells.some((c) => c.trim())) empties++;
    const picks = empty ? fillPicks(r).slice(0, 6) : [];
    const fit = S.settings.bankFit !== false;
    const sh = sheet({
      title: 'Fill',
      html: `${at >= 0 && empties >= 2 ? `<button class="menu-i" data-a="fsec">${icon('bank')}<span>Fill ${esc(rows[at].text)}’s ${empties} empty bars</span><small>Unused bars in rhyming pairs${/hook|chorus/i.test(rows[at].text) ? ', Hook bars first' : ''}${f.target ? `, near ${f.target} syllables` : ''}</small></button>` : ''}
        ${picks.length ? `<div class="sec-h">Best fit for bar ${ord(r) + 1}</div><ul class="list">${picks.map((x, i) => `<li class="row" data-fill="${i}"><span class="row-ic">${icon(i === 0 ? 'sparkle' : 'bank')}</span><div class="row-main"><div class="row-t wrap">${esc(x.b.text)}</div><div class="row-s">${x.why.map((t) => `<span class="tag fit">${esc(t)}</span>`).join('')}${esc(usedNote(x.b) || plural(syl.count(x.b.text), 'syllable'))}</div></div></li>`).join('')}</ul>` : ''}
        <button class="menu-i" data-a="fall">${icon('search')}<span>Pick from the whole bank…</span><small>${empty ? 'Into this bar' : 'Below this bar'} · search, unused only</small></button>
        <p class="src">${fit ? 'Fitted to the beat as it goes in' : 'Goes in as it was written'} · change it in the bank’s “Fit to the beat”</p>`,
      actions: {
        fsec: () => { sh.close(); fillFromBank(at); },
        fall: () => { sh.close(); bankPick((b, o) => insertFromBank(r, b, o), { prev: lineBefore(r + (empty ? 0 : 1)), target: f.target }); },
      },
    });
    sh.el.addEventListener('click', (e) => {
      const li = e.target.closest('[data-fill]');
      if (!li) return;
      sh.close();
      insertFromBank(r, picks[+li.dataset.fill].b, { fit });
    });
  }

  /**
   * Punch in: re-record bars from row r on — this bar, two, four, or to the end of its section. The
   * bar before plays as a lead-in; the song's take (Takes → Whole song) uses the new one for them.
   */
  function punchSheet(r) {
    let [, z] = secOf(r);
    while (z > r && !isBarRow(z)) z--; // its last bar (not a blank line after it)
    const bars = (a, b) => rows.slice(a, b + 1).filter((x) => x.type === 'bar').length;
    const upTo = (n) => { let i = r, c = 1; while (c < n && i + 1 <= z) { i++; if (isBarRow(i)) c++; } return i; };
    const label = (() => { for (let i = r; i >= 0; i--) if (rows[i].type === 'label') return rows[i].text; return f.title; })();
    const n0 = ord(r) + 1;
    const opts = [[r, 'This bar'], [upTo(2), 'This bar and the next'], [upTo(4), '4 bars from here'], [z, `To the end of ${label}`]]
      .filter(([e], i, all) => all.findIndex(([e2]) => bars(r, e2) === bars(r, e)) === i);
    sheet({
      title: `Punch in from bar ${n0}`,
      items: opts.map(([e, l]) => {
        const n = bars(r, e), title = n === 1 ? `${label} · bar ${n0}` : `${label} · bars ${n0}–${n0 + n - 1}`;
        return { label: l, icon: 'mic', hint: `${plural(n, 'bar')}${n0 > 1 ? ', after a bar of lead-in' : ', after a count-in'}`, onClick: () => recordSection(r, e, title, { punch: true }) };
      }),
    });
  }

  // ----- linked sections: copies of one section (hooks) that stay the same as you change any of them -----
  /** Rows (after its label) of the section labelled at row `at`. */
  const secRows = (at) => { const [, z] = linkBlock(at); return rows.slice(at + 1, z + 1); };
  const copyRows = (list) => list.map((x) => (x.type === 'bar' ? { ...JSON.parse(JSON.stringify(x)), c: 1 } : { ...x }));
  const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  /** Add section `name` at the end as a linked copy of the section labelled at `src`. */
  function repeatLinked(src, name = rows[src].text) {
    const key = rows[src].link || FP.uid();
    rows[src].link = key;
    const body = copyRows(secRows(src));
    while (body.length && body[body.length - 1].type === 'blank') body.pop();
    if (rows.length && rows[rows.length - 1].type !== 'blank') rows.push({ type: 'blank' });
    rows.push({ type: 'label', text: name, link: key }, ...body);
    commit();
    return rows.length - body.length - 1;
  }
  /** The other sections named like the one at `src` take its words, and all of them stay linked. Returns how many are linked now. */
  function linkOthers(src) {
    const key = rows[src].link || FP.uid();
    rows[src].link = key;
    const body = secRows(src).filter((x, i, all) => x.type !== 'blank' || all.slice(i).some((y) => y.type !== 'blank'));
    // bottom up, so the rows above keep their places
    const ats = rows.map((x, i) => (x.type === 'label' && i !== src && sameName(x.text, rows[src].text) && x.link !== key ? i : -1)).filter((i) => i >= 0).reverse();
    for (const at of ats) {
      const [a, z] = linkBlock(at), rep = copyRows(body), d = rep.length - (z - a + 1);
      rows.splice(a, z - a + 1, ...rep);
      rows[at].link = key;
      if (cur && cur.r > z) cur.r += d; else if (cur && cur.r >= a) cur = null;
      if (nowLine > z) nowLine += d;
    }
    commit();
    return rows.filter((x) => x.type === 'label' && x.link === key).length;
  }

  /** A section's empty bars, filled from the bank: unused bars, in rhyming pairs (a hook takes Hook bars first). */
  function fillFromBank(at) {
    let z = at, empties = 0;
    while (z + 1 < rows.length && rows[z + 1].type !== 'label') { z++; if (rows[z].type === 'bar' && !rows[z].cells.some((c) => c.trim())) empties++; }
    const want = empties || 4;
    const list = bankPairs(want, { f, hook: /hook|chorus/i.test(rows[at].text), target: f.target });
    if (!list.length) { toast('Nothing in the bank to use here yet'); return; }
    const fit = S.settings.bankFit !== false;
    placeBank(at, list, fit);
    commit();
    list.forEach((b) => bankUse(b, f));
    const blk = blkEl(at);
    if (blk) blk.scrollIntoView({ block: 'start', behavior: 'smooth' });
    toast(`${plural(list.length, 'bar')} from the bank${fit ? ', fitted to the beat' : ''}`, { label: 'Undo', fn: undo });
  }
  /**
   * Sections sent from elsewhere (Build verse, a new song's hooks, a harvest):
   * S.bankIn = { id, parts: [{ name, ids (banked bars) | texts (lines), add (a new section) | k (the k-th of that name) }] }.
   */
  function takeBankIn() {
    const job = S.bankIn;
    if (!job || job.id !== f.id) return;
    S.bankIn = null;
    const fit = job.fit != null ? job.fit : S.settings.bankFit !== false, seen = {};
    let first = -1, total = 0;
    // a brand-new song's one empty bar gives way to the sections
    if (job.parts.some((p) => p.add) && rows.length === 1 && rows[0].type === 'bar' && !rows[0].cells.some((c) => c.trim())) { rows.length = 0; cur = null; }
    for (const p of job.parts) {
      const list = p.texts ? p.texts.map((t) => ({ text: t, cells: spreadCells(t, 'even') })) : p.ids.map(bankBar).filter(Boolean);
      let at;
      if (p.add) {
        if (rows.length && rows[rows.length - 1].type !== 'blank') rows.push({ type: 'blank' });
        rows.push({ type: 'label', text: p.name });
        at = rows.length - 1;
      } else {
        // the k-th section with this name (two hooks: the first, then the second)
        const k = p.k || (seen[p.name] = (seen[p.name] || 0) + 1);
        at = rows.map((x, i) => (x.type === 'label' && x.text === p.name ? i : -1)).filter((i) => i >= 0)[k - 1];
        if (at == null) continue;
      }
      if (first < 0) first = at;
      total += placeBank(at, list, fit);
      list.forEach((b) => { if (b.id) bankUse(b, f); });
    }
    if (!total) return;
    commit();
    setTimeout(() => { const b = blkEl(first); if (b && !ed.gone) b.scrollIntoView({ block: 'start' }); }, 80);
    toast(`${plural(total, 'bar')} ${job.parts.some((p) => p.texts) ? `into “${job.parts[0].name}”` : 'from the bank'}${fit ? ', fitted to the beat' : ''}`, { label: 'Undo', fn: undo });
  }
  /** Something to do once the song is open (from the finish checklist, the Continue card): S.edNext = { id, act, at }. */
  function takeNext() {
    const job = S.edNext;
    if (!job || job.id !== f.id) return;
    S.edNext = null;
    const at = job.at != null && rows[job.at] && rows[job.at].type === 'label' ? job.at : null;
    const secEnd = (a) => { let z = a; while (z + 1 < rows.length && rows[z + 1].type !== 'label') z++; return z; };
    if (job.act === 'flow') openFlow(at, job.goal || null);
    else if (job.act === 'fill' && at != null) fillMenu(at);
    else if (job.act === 'beat') { if (S.panel !== 'beat') togglePanel('beat'); }
    else if (job.act === 'mix') { if (S.panel !== 'takes') togglePanel('takes'); compSheet(); }
    else if (job.act === 'rehearse') { if (at != null) rehearse(at + 1, secEnd(at), rows[at].text); else rehearse(0, rows.length - 1, f.title); }
    else if (job.act === 'takes') { if (S.panel !== 'takes') togglePanel('takes'); }
    else if (job.act === 'jump') {
      // to the first empty bar (in the section, if one was given)
      let r = -1;
      for (let x = at != null ? at + 1 : 0; x < rows.length; x++) if (rows[x].type === 'bar' && !rows[x].cells.some((c) => c.trim())) { r = x; break; }
      if (r >= 0) setTimeout(() => { if (!ed.gone) activate(r, 0); }, 80);
    }
  }

  /** What a bar's header chip means — each with what to do about it. */
  VA['bar-info'] = (el) => {
    const r = rowOf(el), R = rows[r], N = R.cells.length, v = barView(R.cells);
    const rep = repNow.get(r) || 1, pk = S.settings.pocket ? pocketOf(r, v, +el.dataset.n) : null;
    const items = [];
    if (N !== 16) items.push(['gtag', GRID_NAMES[N], N === 12 ? '12 steps: every beat split in three, the rolling triplet flow.' : '24 steps: every 8th split in three, for fast stuttering flows.', 'Change the grid', 'rhythm']);
    if (R.guide) items.push(['gtag guide', 'Guide', `${plural(R.guide.length, 'slot')} from a cadence you tapped in. Each word you type lands in the next one.`, 'Clear the guide', 'unguide']);
    if (rep >= 3) items.push(['rp', `Same cadence ×${rep}`, `This bar has the rhythm of the ${plural(rep - 1, 'bar')} before it. Switching it up keeps a verse moving.`, 'Pick another cadence', 'rhythm']);
    if (R.shape) {
      const tc = FP.tpl.check(R.shape, R.cells, v.cls), blk = blockNow.get(r) || 1, er = endNow.get(r);
      items.push(['tp', tc && tc.miss.length ? `${plural(tc.miss.length, 'step')} off the template` : 'Template', tc && tc.miss.length ? `${tc.miss.slice(0, 3).map((m) => missText(m)).join('; ')}. Stresses and the rhyme land on their steps; weak syllables can flex.` : `${FP.tpl.pretty(R.shape)}. ${tc ? 'Every stress and the rhyme on their steps.' : 'Rhyme first, then fill it a beat at a time.'}`, 'Build this bar', 'build']);
      if (blk > 4) items.push(['tp', `Same template ×${blk}`, 'Hold a cadence for a 4-bar block, then vary it — the rhyme stays on the same step.', 'Vary it', 'tpl']);
      if (er && er.miss) items.push(['er', 'No end rhyme', 'Its last word rhymes with neither bar beside it. End rhymes are required; internal ones are a bonus.', 'Pick the rhyme', 'rhyme']);
      else if (er && er.run >= 4) items.push(['er', `${er.run} bars on this sound`, 'The rhyme sound can change every 2–4 bars — the next bar can switch. Same step, new sound.', 'Hear vs template', 'vs']);
    }
    if (pk && pk.off.length) items.push(['pk', `${pk.inPocket} of ${pk.stressed} in the pocket`, `${plural(pk.off.length, 'stressed syllable')} ${pk.off.length === 1 ? 'lands' : 'land'} between the 8ths and off the kick and snare (wavy underline). On the beat hits harder; off it sounds lazier. Your call.`, 'Hear this bar', 'hear']);
    const sh = sheet({
      title: `Bar ${el.dataset.n}`,
      html: items.map(([c, t, d, b, a]) => `<div class="bi"><span class="bi-t ${c}">${esc(t)}</span><p>${esc(d)}</p><button class="btn" data-a="bi-${a}">${esc(b)}</button></div>`).join(''),
      actions: {
        'bi-rhythm': () => { sh.close(); rhythmSheet(r); },
        'bi-unguide': () => { sh.close(); delete rows[r].guide; commit(); toast('Guide cleared', { label: 'Undo', fn: undo }); },
        'bi-hear': () => { sh.close(); hearBar(r); },
        'bi-build': () => { sh.close(); buildSheet(r); },
        'bi-tpl': () => { sh.close(); templateSheet(r); },
        'bi-rhyme': () => { sh.close(); rhymeSheet(r); },
        'bi-vs': () => { sh.close(); hearBar(r, 'vs'); },
      },
    });
  };

  // ---------------- coach marks: the next thing worth knowing, once ----------------
  function coachNext(r) {
    const c = S.settings.coached || {};
    if (ed.gone) return;
    const written = rows.filter((x) => x.type === 'bar' && x.cells.some((y) => y.trim())).length;
    setTimeout(() => {
      const b = blkEl(r);
      if (!b || ed.gone) return;
      if (!c.hold && lastFilled(r) >= 3) coach('hold', cellEl(r, lastFilled(r) - 1), '<b>Hold a step</b> to pick it up, then drag it. Drop it on words to shift them along.');
      else if (!c.rhythm && written >= 2) coach('rhythm', b.querySelector('.bm'), 'Try <b>⋯ → Rhythm</b>: cadences to write into, triplets, or tap your own in.');
      else if (!c.play && written >= 3) coach('play', $('#dplay'), '<b>Play</b> loops the beat under your bars. Turn on <b>Words</b> in the Beat panel to hear your flow.');
      else if (!c.swipe && written >= 4) coach('swipe', b.querySelector('.bline'), '<b>Swipe a bar</b> left to delete it, right to duplicate it.');
    }, 400);
  }

  // ---------------- cadences: a bar's rhythm, from the library, tapped in, or saved ----------------
  const FLOWS = [
    { id: 'f-beat', name: 'On the beat', note: 'Four hits, square on the beat', steps: [0, 4, 8, 12] },
    { id: 'f-half', name: 'Half time', note: 'Two heavy hits — slow and big', steps: [0, 8] },
    { id: 'f-8ths', name: 'Straight 8ths', note: 'Steady, like talking', steps: [0, 2, 4, 6, 8, 10, 12, 14] },
    { id: 'f-lazy', name: 'Laid back', note: 'Behind the beat, relaxed', steps: [2, 6, 10, 14] },
    { id: 'f-push', name: 'Syncopated', note: 'Off-beat pushes, bouncy', steps: [0, 3, 6, 8, 11, 14] },
    { id: 'f-bap', name: 'Boom bap bounce', note: 'The 90s swing between hits', steps: [0, 3, 4, 7, 8, 11, 12, 14] },
    { id: 'f-16ths', name: 'Double time', note: 'Every 16th — fast', steps: range(16) },
    { id: 'f-trip', name: 'Triplet', note: 'Rolling threes — trap flow', n: 12, steps: range(12) },
    { id: 'f-trip2', name: 'Triplet bounce', note: 'Two of every three', n: 12, steps: [0, 1, 3, 4, 6, 7, 9, 10] },
    { id: 'f-trip3', name: 'Triplet stutter', note: 'Fast threes, spaced', n: 24, steps: [0, 2, 4, 8, 10, 12, 16, 18, 20] },
  ];
  const GRID_NAMES = { 16: '16ths', 12: 'Triplets', 24: 'Fast triplets' };
  const flowDots = (steps, n = 16) => `<span class="fdots" data-n="${n}" aria-hidden="true">${range(n).map((k) => `<i class="${steps.includes(k) ? 'on' : ''}${k % (n / 4) === 0 ? ' b' : ''}"></i>`).join('')}</span>`;
  const keepFlows = () => db.put('kv', { id: 'flows', list: S.flows });

  /**
   * Everything about a bar's cadence in one sheet: its grid (16ths or triplets), tapping a new one
   * in, the cadence library (with a ▶ to hear each), spreading or packing the words, a guide to
   * write into, and saving this bar's rhythm. For this bar, or its whole section.
   */
  /** Row i's place among the song's bars (0 = bar 1): where it sits in an imported beat. */
  const ord = (i) => rows.slice(0, i + 1).filter((x) => x.type === 'bar').length - 1;
  /**
   * A line fitted onto a bar's drums: its stressed syllables on the kicks and snares (or the beats).
   * n: the bar's place in the song (for an imported beat's drums); st: its drum pattern's steps.
   */
  function fitText(text, n, st) {
    if (SH.sylPieces(text).length > 16) return spreadCells(text, 'pack', 16); // too many to fit: one a step
    const packed = spreadCells(text, 'pack', 16), v = barView(packed);
    const stress = packed.map((c, k) => (c.trim() ? v.cls[k] === 's1' : null)).filter((x) => x !== null);
    const d = f.track && !f.track.drums ? hitsFor(n) : st;
    const drums = d && new Set(range(16).filter((x) => ['kick', 'snare', 'clap'].some((t) => d[t] && d[t][x])));
    const steps = FP.cadence.fit(stress, drums);
    return steps ? SH.applyFlow(text, steps, 16) : packed;
  }
  const fitCells = (text, i) => fitText(text, ord(i), barSteps(f, i));
  function rhythmSheet(r) {
    const SPREAD = [
      { name: 'Spread evenly', mode: 'even', note: 'Across the whole bar' },
      { name: 'One syllable per step', mode: 'pack', note: 'Fast, from the first step' },
      { name: 'Fit to the beat', mode: 'fit', note: 'Stressed syllables on the kicks and snares' },
    ];
    // an imported beat: rhythms from its own drums in this bar (and, over a section, in each bar)
    const beatSteps = (i, pick) => { const h = hitsFor(ord(i)); return h ? range(16).filter((x) => pick.some((t) => h[t][x])) : []; };
    const seen = new Set();
    const BEAT = !f.track ? [] : [
      { name: 'On the kicks', pick: ['kick'] },
      { name: 'On the snares', pick: ['snare'] },
      { name: 'Kicks and snares', pick: ['kick', 'snare'] },
      { name: 'On the hats', pick: ['hat'] },
    ].map((x) => ({ ...x, steps: beatSteps(r, x.pick), n: 16, note: 'Your beat’s drums in this bar' }))
      .filter((x) => x.steps.length >= 2 && !seen.has(x.steps.join()) && seen.add(x.steps.join()));
    const all = [...SPREAD, ...BEAT, ...S.flows, ...FLOWS];
    const R = rows[r], N = R.cells.length, has = SH.flowOf(R.cells).length > 0;
    const sh = sheet({
      title: 'Rhythm',
      html: `<div class="set-row"><div class="lbl">Grid</div><div class="seg" id="fgrid">${SH.GRIDS.map((g) => `<button data-g="${g}" class="${g === N ? 'on' : ''}">${GRID_NAMES[g]}</button>`).join('')}</div></div>
        <label class="set-row"><div><div class="lbl">Whole section</div><div class="sub">Every bar until the next blank line or label</div></div><input type="checkbox" class="switch" id="fwhole"></label>
        <div class="ftaps"><button class="btn ftap" data-a="ftap">${icon('drum', 'sm')}Tap one in</button>${rec.supported() ? `<button class="btn ftap" data-a="fmum">${icon('mic', 'sm')}Mumble one</button>` : ''}</div>
        ${R.guide ? `<button class="btn block" data-a="fguide">${icon('x', 'sm')}Clear this bar’s guide</button>` : ''}
        ${all.map((fl, i) => `${BEAT.length && i === SPREAD.length ? '<div class="sec-h">From your beat’s drums</div>' : ''}${BEAT.length && i === SPREAD.length + BEAT.length ? '<div class="sec-h">Cadences</div>' : ''}<div class="flow-i"><button class="menu-i" data-fi="${i}">${fl.mode ? `${icon(fl.mode === 'even' ? 'flow' : fl.mode === 'fit' ? 'sparkle' : 'drum')}<span>${esc(fl.name)}</span>` : `${flowDots(fl.steps, fl.n)}<span>${esc(fl.name)}</span>`}${fl.note ? `<small>${esc(fl.note)}</small>` : ''}</button>${fl.steps ? `<button class="icon-btn muted" data-fplay="${i}" aria-label="Hear ${esc(fl.name)}">${icon('play', 'sm')}</button>` : ''}${fl.user ? `<button class="icon-btn muted" data-fdel="${i}" aria-label="Delete ${esc(fl.name)}">${icon('x')}</button>` : ''}</div>`).join('')}
        ${has ? `<button class="btn block fsave" data-a="fsave">${icon('bank', 'sm')}Save this bar’s rhythm</button>` : ''}`,
      actions: {
        fsave: () => { sh.close(); saveFlow(r); },
        ftap: () => { sh.close(); tapCadence(r); },
        fmum: () => { sh.close(); tapCadence(r, 'mumble'); },
        fguide: () => { sh.close(); delete rows[r].guide; commit(); toast('Guide cleared', { label: 'Undo', fn: undo }); },
      },
    });
    const range0 = () => {
      let a = r, z = r;
      if ($('#fwhole', sh.el).checked) { while (isBarRow(a - 1)) a--; while (isBarRow(z + 1)) z++; }
      return [a, z];
    };
    sh.el.addEventListener('click', (e) => {
      const g = e.target.closest('[data-g]');
      if (g) {
        // switch the grid: every syllable keeps its moment in the bar
        const n = +g.dataset.g, [a, z] = range0();
        for (let i = a; i <= z; i++) { rows[i].cells = SH.regrid(rows[i].cells, n); if (rows[i].guide) delete rows[i].guide; if (rows[i].shape && rows[i].shape.length !== n) delete rows[i].shape; }
        sh.close();
        commit();
        toast(`${z > a ? 'Section' : 'Bar'} on ${GRID_NAMES[n].toLowerCase()}`, { label: 'Undo', fn: undo });
        return;
      }
      const pl = e.target.closest('[data-fplay]');
      if (pl) { const fl = all[+pl.dataset.fplay]; audio.previewRhythm({ steps: fl.steps, n: fl.n || 16, bpm: f.bpm }); return; }
      const del = e.target.closest('[data-fdel]');
      if (del) {
        const fl = all[+del.dataset.fdel];
        S.flows = S.flows.filter((x) => x !== fl);
        keepFlows();
        sh.close();
        toast(`Deleted “${fl.name}”`);
        return;
      }
      const b = e.target.closest('[data-fi]');
      if (!b) return;
      const fl = all[+b.dataset.fi], [a, z] = range0();
      if (z > a) snapshot(f, 'Before a flow over a section');
      for (let i = a; i <= z; i++) {
        const text = barView(rows[i].cells).text;
        // the beat's drums: each bar on its own bar of the beat
        const steps = fl.pick ? (i === r ? fl.steps : beatSteps(i, fl.pick)) : fl.steps;
        if (text && (fl.mode || steps.length)) rows[i].cells = fl.mode === 'fit' ? fitCells(text, i) : fl.mode ? spreadCells(text, fl.mode, rows[i].cells.length) : SH.applyFlow(text, steps, fl.n || 16);
      }
      sh.close();
      commit();
      toast(`“${fl.name}” applied`, { label: 'Undo', fn: undo });
    });
  }
  // ---------------- templates: a bar's stress shape — template, rhyme first, fill by shape ----------------
  const TPL = FP.tpl;
  const keepTemplates = () => db.put('kv', { id: 'templates', list: S.templates });
  const keepPhrases = () => db.put('kv', { id: 'phrases', list: S.phrases });
  /** A shape as a strip of letters, a beat apart; with a bar's syllables under it, and its misses marked. */
  function tplStrip(shape, cells, miss) {
    const bad = new Set((miss || []).map((m) => m.k));
    return `<span class="tstrip${cells ? ' big' : ''}" style="--n:${shape.length}" aria-label="${esc(TPL.pretty(shape))}">${shape.split('').map((c, k) => `<i class="t${c === TPL.REST ? 'r' : c}${k % (shape.length / 4) === 0 ? ' b' : ''}${bad.has(k) ? ' x' : ''}"><b>${c === TPL.REST ? '' : c}</b>${cells ? `<span>${esc((cells[k] || '').trim().replace(/-$/, ''))}</span>` : ''}</i>`).join('')}</span>`;
  }
  /** The bar rows of row r's section, in order (blank lines skipped). */
  const secBars = (r) => {
    let a = r, z = r;
    while (a - 1 >= 0 && rows[a - 1].type !== 'label') a--;
    while (z + 1 < rows.length && rows[z + 1].type !== 'label') z++;
    const out = [];
    for (let i = a; i <= z; i++) if (rows[i].type === 'bar') out.push(i);
    return out;
  };
  /** Row r and the next n-1 bars of its section — new bars added at its end when it runs out. */
  function barsFrom(r, n) {
    const out = secBars(r).filter((i) => i >= r).slice(0, n);
    while (out.length < n) {
      let at = out[out.length - 1] + 1;
      rows.splice(at, 0, newBarRow());
      if (cur && cur.r >= at) cur.r++;
      if (nowLine >= at) nowLine++;
      out.push(at);
    }
    return out;
  }
  /** Put a shape on bars (their grid follows the shape: 16 steps, or 12 / 24 for triplets). */
  function setShape(list, shape) {
    list.forEach((i) => {
      const R = rows[i];
      if (R.cells.length !== shape.length) R.cells = SH.regrid(R.cells, shape.length);
      R.shape = shape;
      delete R.guide;
    });
  }
  /** The bar's rhyme slot first: where the cursor goes in an empty templated bar. */
  const rhymeFirst = (r) => { const w = rows[r].shape && TPL.rhymeWants(rows[r].shape); return w && !rows[r].cells[w.k].trim() ? w.k : -1; };

  /**
   * Template… for a bar: this bar's own shape, your saved ones, starters and the cadences as
   * templates (each with a ▶ to hear it). Held for a 4-bar block by default; over a whole section
   * every other block takes a variation. Then the bar opens on its rhyme slot.
   */
  function templateSheet(r, { section = false } = {}) {
    const R = rows[r], v = barView(R.cells), own = v.text ? TPL.fromBar(R.cells, v.cls) : null;
    const cads = FLOWS.filter((x) => x.steps.length >= 3).map((x) => ({ id: `c-${x.id}`, name: x.name, note: 'A cadence, with its stresses', shape: TPL.fromSteps(x.steps, x.n || 16) }));
    const groups = [['Yours', S.templates], ['Starters', TPL.STARTERS], ['From the cadences', cads]].filter(([, l]) => l.length);
    const all = groups.flatMap(([, l]) => l);
    const vars = R.shape ? TPL.variations(R.shape) : [];
    const row = (t, i, kind) => `<div class="tpl-i"><button class="menu-i" data-${kind}="${i}">${tplStrip(t.shape)}<span>${esc(t.name)}</span>${t.note ? `<small>${esc(t.note)}</small>` : ''}</button><button class="icon-btn muted" data-tplay="${esc(t.shape)}" aria-label="Hear ${esc(t.name)}">${icon('play', 'sm')}</button>${t.user ? `<button class="icon-btn muted" data-tdel="${i}" aria-label="Delete ${esc(t.name)}">${icon('x')}</button>` : ''}</div>`;
    let k = 0;
    const sh = sheet({
      title: section ? 'Write by template' : 'Template',
      cls: 'tpl-sheet',
      html: `<p class="msg">Stresses (S) and the rhyme (R) land on their steps; weak syllables (w) can flex; rests (·) stay rests.</p>
        ${own ? `<div class="tpl-own"><div class="lbl">This bar’s shape</div>${tplStrip(own)}<div class="tpl-acts"><button class="btn sm primary" data-a="tuse">Use it</button><button class="btn sm" data-a="tsave">${icon('bank', 'sm')}Save it</button></div></div>` : ''}
        <label class="set-row"><div><div class="lbl">${section ? 'Every bar of the section' : 'Hold it for 4 bars'}</div><div class="sub">${section ? 'In blocks of 4 — every other block a variation' : 'The same cadence for a block, then vary it'}</div></div><input type="checkbox" class="switch" id="thold" checked></label>
        ${vars.length ? `<div class="sec-h">Vary it for the next block</div>${vars.map((x, i) => row(x, i, 'tv')).join('')}` : ''}
        ${groups.map(([h, l]) => `<div class="sec-h">${h}</div>${l.map((t) => row(t, k++, 'ti')).join('')}`).join('')}
        ${R.shape ? `<button class="btn block" data-a="tclear">${icon('x', 'sm')}Clear this bar’s template</button>` : ''}`,
      actions: {
        tuse: () => apply(own),
        tsave: async () => {
          const name = await ask({ title: 'Name this template', value: `Template ${S.templates.length + 1}`, ok: 'Save' });
          if (!name) return;
          S.templates.unshift({ id: FP.uid(), name, shape: own, user: true });
          keepTemplates();
          sh.close();
          sound('save');
          toast('Saved — it’s first under Template in any bar’s ⋯ menu');
        },
        tclear: () => {
          sh.close();
          const s0 = R.shape;
          for (const i of secBars(r).filter((x) => x >= r)) { if (rows[i].shape !== s0) break; delete rows[i].shape; }
          commit();
          toast('Template cleared', { label: 'Undo', fn: undo });
        },
      },
    });
    sh.el.addEventListener('click', (e) => {
      const pl = e.target.closest('[data-tplay]');
      if (pl) { hearShape(pl.dataset.tplay); return; }
      const del = e.target.closest('[data-tdel]');
      if (del) { const t = all[+del.dataset.tdel]; S.templates = S.templates.filter((x) => x !== t); keepTemplates(); sh.close(); toast(`Deleted “${t.name}”`); return; }
      const b = e.target.closest('[data-ti], [data-tv]');
      if (b) apply(b.dataset.ti != null ? all[+b.dataset.ti].shape : vars[+b.dataset.tv].shape, b.dataset.tv != null);
    });
    function apply(shape, vary = false) {
      const hold = $('#thold', sh.el).checked;
      sh.close();
      const target = rows[r];
      let list;
      if (section) {
        // the whole section: blocks of 4, every other one a variation of the template
        const bars = secBars(r), alt = TPL.variations(shape)[0];
        if (bars.length % 4) bars.push(...barsFrom(bars[bars.length - 1], 1 + (4 - (bars.length % 4))).slice(1));
        bars.forEach((i, j) => setShape([i], Math.floor(j / 4) % 2 && alt ? alt.shape : shape));
        list = bars;
      } else {
        // a variation starts the next block: the bar after this block
        let at = r;
        if (vary) { const sb = secBars(r); let j = sb.indexOf(r); while (j + 1 < sb.length && rows[sb[j + 1]].shape === R.shape) j++; at = j + 1 < sb.length ? sb[j + 1] : barsFrom(sb[j], 2)[1]; }
        list = barsFrom(at, hold ? 4 : 1);
        setShape(list, shape);
      }
      const objs = list.map((i) => rows[i]);
      commit(); // (linked sections may move rows: go by the rows themselves from here)
      const ns = objs.map((o) => lastPaint.n.get(o)).filter(Boolean);
      toast(`Template on ${ns.length > 1 ? `bars ${ns[0]}–${ns[ns.length - 1]}` : `bar ${ns[0] || ''}`} · rhyme first`, { label: 'Undo', fn: undo });
      let first = vary ? objs[0] : target;
      if (section) first = objs.find((o) => !o.cells.some((c) => c.trim())) || target;
      if (rows.indexOf(first) >= 0) buildSheet(rows.indexOf(first));
    }
  }

  /**
   * One bar, built by its template: the shape with the bar's syllables under it (misses marked),
   * its rhyme slot first, then a slot a beat to fill by shape; hear it against the template; on to
   * the next bar.
   */
  function buildSheet(r0) {
    let row = rows[r0];
    const sh = sheet({ title: 'Build the bar', cls: 'tpl-sheet build', html: '<div class="bld"></div>' });
    const box2 = $('.bld', sh.el);
    const at = () => rows.indexOf(row);
    function render() {
      const r = at();
      if (r < 0 || !row.shape) { sh.close(); return; }
      const v = barView(row.cells), chk = TPL.check(row.shape, row.cells, v.cls), want = TPL.rhymeWants(row.shape);
      const end = want ? row.cells.slice(want.k, want.z + 1).join('').replace(/-/g, '').trim() : '';
      const prev = prevEnd(r);
      const n = lastPaint.n.get(row) || '';
      sh.el.querySelector('.sheet-h h2').textContent = `Build bar ${n}`;
      box2.innerHTML = `${tplStrip(row.shape, row.cells, chk && chk.miss)}
        <p class="bld-st">${!chk ? 'Rhyme first, then fill a beat at a time.' : chk.fits ? '<b class="ok">✓ On the template</b>' : chk.miss.length ? `<b class="bad">${plural(chk.miss.length, 'step')} off</b> — ${esc(missText(chk.miss[0]))}` : `${plural(chk.todo.length, 'stress slot')} still to go${end ? '' : ', the rhyme first'}`}</p>
        ${want ? `<button class="menu-i brh" data-a="brhyme">${icon('rhyme')}<span>${end ? `Rhyme: <b>${esc(end)}</b>` : 'Pick the rhyme'}</span><small>Step ${want.k + 1} · ${want.pattern === 'S' ? 'one stressed syllable' : `${want.pattern.length} syllables, stress on the first`}${prev ? ` · rhymes with “${esc(prev.word)}”` : ' · a new sound'}</small></button>` : ''}
        ${TPL.beats(row.shape).map((b, i) => { const t = beatText(r, b); return `<button class="menu-i bb" data-a="bbeat" data-b="${i}"><span class="bb-n">Beat ${i + 1}</span><code>${esc(b.shape.split('').join(' '))}</code><span class="bb-t">${t ? esc(t) : '<i>empty</i>'}</span></button>`; }).join('')}
        <div class="bld-acts">
          <button class="btn sm" data-a="bhear">${icon('play', 'sm')}Template</button>
          ${v.text ? `<button class="btn sm" data-a="bvs">${icon('play', 'sm')}Mine vs template</button><button class="btn sm" data-a="bsave">${icon('bank', 'sm')}Save phrases</button>` : ''}
          <button class="btn sm" data-a="binner">${S.settings.inner ? 'Inner rhymes: on' : 'Inner rhymes'}</button>
          <button class="btn sm" data-a="btpl">Template…</button>
        </div>
        <button class="btn primary block" data-a="bnext">Next bar →</button>`;
    }
    const sub = (s) => { if (s) s.onclose = () => { if (!sh.closed) render(); }; };
    sh.el.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]');
      if (!a) return;
      const r = at();
      if (r < 0) return;
      const act = a.dataset.a;
      if (act === 'brhyme') sub(rhymeSheet(r));
      else if (act === 'bbeat') sub(beatSheet(r, +a.dataset.b));
      else if (act === 'bhear') hearShape(row.shape);
      else if (act === 'bvs') hearBar(r, 'vs');
      else if (act === 'bsave') savePhrases(r);
      else if (act === 'binner') { S.settings.inner = !S.settings.inner; saveSettings(); paintAll(); render(); }
      else if (act === 'btpl') { sh.close(); templateSheet(r); }
      else if (act === 'bnext') {
        const sb = secBars(r), j = sb.indexOf(r);
        let nx = j + 1 < sb.length ? sb[j + 1] : -1;
        if (nx < 0) { nx = barsFrom(r, 2)[1]; commit(); }
        if (!rows[nx].shape) { setShape([nx], row.shape); commit(); }
        row = rows[nx];
        const k = rhymeFirst(nx);
        activate(nx, k >= 0 ? k : Math.min(lastStep(nx), lastFilled(nx) + 1));
        render();
      }
    });
    render();
    const k = rhymeFirst(r0);
    if (k >= 0) activate(r0, k);
    return sh;
  }
  const missText = (m) => ({ weak: `step ${m.k + 1} has a weak syllable where a stress goes`, rhyme: `the rhyme slot (step ${m.k + 1}) wants a stressed syllable`, off: `a stress on step ${m.k + 1}, a weak slot` }[m.kind]);
  /** A beat's words in bar r. */
  const beatText = (r, b) => rows[r].cells.slice(b.a, b.z + 1).map((c) => c.trim()).filter(Boolean).join(' ').replace(/- /g, '').replace(/-$/, '');
  /** A bar's last word. */
  const endWord = (r) => { const w = TPL.wordsOf(rows[r].cells); return w.length ? w[w.length - 1].text.replace(/[^A-Za-z'’]/g, '') : ''; };
  /** The written bar before row r in its section, and how its rhyme sound runs: { r, word, run }. */
  function prevEnd(r) {
    const sb = secBars(r);
    for (let j = sb.indexOf(r) - 1; j >= 0; j--) {
      const w = endWord(sb[j]);
      if (w) return { r: sb[j], word: w, run: (endNow.get(sb[j]) || {}).run || 1 };
    }
    return null;
  }
  /** Write a phrase onto steps a.. of bar r, on the shape's slots (or spread over them when it doesn't fit). */
  function putPhrase(r, a, z, text, slot) {
    const R = rows[r], n = z - a + 1;
    let steps = TPL.fit(text, slot);
    const fits = !!steps;
    if (!steps) steps = slot.split('').map((c, i) => (c === TPL.REST ? -1 : i)).filter((i) => i >= 0);
    if (!steps.length) steps = range(n);
    const cells = TPL.place(text, steps, n);
    for (let i = 0; i < n; i++) R.cells[a + i] = cells[i];
    // a word left hanging before it ("for-") ends where the phrase starts
    let p = a - 1;
    while (p >= 0 && !R.cells[p].trim()) p--;
    if (p >= 0 && /\S-$/.test(R.cells[p].trim())) R.cells[p] = R.cells[p].trim().slice(0, -1);
    commit();
    sound('slot');
    if (!fits) toast('That doesn’t match the shape — the marks show where', { label: 'Undo', fn: undo });
    return fits;
  }

  /**
   * The rhyme slot: what it wants (its stressed syllable, and any weak ones after it), the words
   * that fit — rhyming with the bar before, or a new sound after a few bars on one — the brief's
   * words first. Or type one.
   */
  function rhymeSheet(r) {
    const R = rows[r], shape = R.shape || TPL.fromBar(R.cells, barView(R.cells).cls), want = TPL.rhymeWants(shape);
    if (!want) { toast('Write the bar first — its last word is the rhyme'); return null; }
    const prev = prevEnd(r);
    let mode = prev && prev.run < 4 ? 'same' : 'new';
    const bw = briefSet(f);
    const sh = sheet({
      title: 'The rhyme',
      cls: 'tpl-sheet',
      html: `<p class="msg">Step ${want.k + 1}: ${want.pattern === 'S' ? 'one stressed syllable' : `${want.pattern.length} syllables, stressed on the first`}. Decide what the bar says, then pick the word that says it.</p>
        ${prev ? `<div class="seg wide" id="rmode"><button data-m="same">Rhymes with “${esc(prev.word)}” <i class="vw">${esc(syl.sound(prev.word))}</i></button><button data-m="new">A new sound</button></div>${prev.run >= 4 ? `<p class="hint">${prev.run} bars on this sound — switch it here if you like. The rhyme stays on the same step.</p>` : ''}` : ''}
        <form class="search sm" id="rtf">${icon('pen', 'sm')}<input id="rtq" placeholder="Or type the word" autocomplete="off" autocapitalize="off" aria-label="Rhyme word"></form>
        <div class="chips" id="rtl"><span class="hint-t">…</span></div>`,
    });
    const list = $('#rtl', sh.el);
    const put = (w) => { putPhrase(r, want.k, want.z, w, shape.slice(want.k, want.z + 1).replace('R', 'S')); sh.close(); };
    async function fill() {
      $$('#rmode button', sh.el).forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
      list.innerHTML = '<span class="hint-t">…</span>';
      let cands = [];
      if (mode === 'same' && prev) {
        const [p, n, vw] = await Promise.all([words.rhymes(prev.word, 'perfect'), words.rhymes(prev.word, 'near'), words.vowels(prev.word)]);
        cands = [...p.list, ...n.list, ...vw.list].map((x) => x.word);
      } else {
        cands = [...bw, ...words.pool()];
      }
      if (sh.closed) return;
      const seen = new Set();
      let out = cands.filter((w) => w && !w.includes(' ') && !seen.has(w.toLowerCase()) && seen.add(w.toLowerCase()) && TPL.wordFits(w, want.pattern));
      const on = (w) => bw.has(w.toLowerCase().replace(/[’']/g, ''));
      out = [...out.filter(on), ...out.filter((w) => !on(w))].slice(0, 48);
      const mine = prev && mode === 'same' ? syl.sound(prev.word) : '';
      list.innerHTML = out.length ? out.map((w) => { const s = syl.sound(w); return `<button class="chip sm${on(w) ? ' br' : ''}" data-w="${esc(w)}">${esc(w)}${s ? `<i class="vw${s === mine ? ' same' : ''}">${esc(s)}</i>` : ''}</button>`; }).join('') : `<span class="hint-t">Nothing that fits ${want.pattern === 'S' ? 'one stressed syllable' : 'the shape'} — type one</span>`;
    }
    sh.el.addEventListener('click', (e) => {
      const m = e.target.closest('[data-m]');
      if (m) { mode = m.dataset.m; fill(); return; }
      const c = e.target.closest('[data-w]');
      if (c) put(c.dataset.w);
    });
    $('#rtf', sh.el).addEventListener('submit', (e) => { e.preventDefault(); const w = $('#rtq', sh.el).value.trim(); if (w) put(w); });
    fill();
    return sh;
  }

  /** Every written bar in your songs, a phrase a beat (cached until a song changes). */
  let harvestMemo = { key: '', list: [] };
  function harvested() {
    const key = S.files.map((x) => `${x.id}:${x.updated || 0}`).join();
    if (harvestMemo.key === key) return harvestMemo.list;
    const seen = new Set(), list = [];
    S.files.forEach((x) => (x.sheet || []).forEach((row0) => {
      if (row0.type !== 'bar' || !row0.cells.some((c) => c.trim())) return;
      TPL.beatPhrases(row0.cells, barView(row0.cells).cls).forEach((p) => { const k = p.text.toLowerCase(); if (!seen.has(k)) { seen.add(k); list.push(p); } });
    }));
    harvestMemo = { key, list };
    return list;
  }
  /** Phrases from a bar's beats into your phrase bank, filed by shape. */
  function savePhrases(r) {
    const R = rows[r], ps = TPL.beatPhrases(R.cells, barView(R.cells).cls);
    const have = new Set(S.phrases.map((p) => p.text.toLowerCase()));
    const add = ps.filter((p) => !have.has(p.text.toLowerCase()));
    if (!add.length) { toast(ps.length ? 'Those phrases are already saved' : 'No whole phrases in its beats yet'); return; }
    S.phrases.unshift(...add.map((p) => ({ id: FP.uid(), text: p.text, shape: p.shape })));
    keepPhrases();
    sound('save');
    toast(`${plural(add.length, 'phrase')} saved, filed by shape`);
  }

  /**
   * One beat of a templated bar: its shape, and what fits it — your saved phrases, phrases from your
   * songs, then words and little-word pairs (the brief's first). Type one to check it.
   */
  function beatSheet(r, bi) {
    const R = rows[r], b = TPL.beats(R.shape)[bi], slot = b.shape;
    const bw = briefSet(f), on = (t) => t.toLowerCase().split(/\s+/).some((w) => bw.has(w.replace(/[’']/g, '')));
    const now = beatText(r, b);
    const exact = (p) => p.shape === slot;
    const mine = S.phrases.filter((p) => TPL.fit(p.text, slot)).sort((x, y) => exact(y) - exact(x)).slice(0, 20);
    const theirs = harvested().filter((p) => TPL.fit(p.text, slot) && !mine.some((m) => m.text === p.text)).sort((x, y) => on(y.text) - on(x.text) || exact(y) - exact(x)).slice(0, 24);
    // single words that fit, and a little word in front of one when the beat starts weak
    const pool = [...new Set([...bw, ...words.pool()])].slice(0, 2500);
    const single = pool.filter((w) => TPL.fit(w, slot)).sort((x, y) => on(y) - on(x)).slice(0, 24);
    const lead = slot.replace(/·/g, '')[0] === 'w' ? TPL.SMALL.slice(0, 6).flatMap((s) => single.concat(pool.slice(0, 800)).filter((w) => TPL.fit(`${s} ${w}`, slot)).slice(0, 3).map((w) => `${s} ${w}`)).slice(0, 12) : [];
    const chips = (l, cls = '') => l.map((t) => `<button class="chip sm${on(t.text || t) ? ' br' : ''} ${cls}" data-p="${esc(t.text || t)}">${esc(t.text || t)}${t.id ? `<span class="x" data-pdel="${t.id}" aria-label="Delete">×</span>` : ''}</button>`).join('');
    const sh = sheet({
      title: `Beat ${bi + 1}`,
      cls: 'tpl-sheet',
      html: `${tplStrip(slot)}<p class="msg">${esc(slot.split('').join(' '))} — stresses on the S, little words (the, I, to, it’s) on the w.${now ? ` Now: <b>${esc(now)}</b>` : ''}</p>
        <form class="search sm" id="bpf">${icon('pen', 'sm')}<input id="bpq" placeholder="Type a phrase to check it" autocomplete="off" aria-label="Phrase"></form><p class="hint" id="bpok"></p>
        ${mine.length ? `<div class="sec-h">Your phrases</div><div class="chips">${chips(mine)}</div>` : ''}
        ${theirs.length ? `<div class="sec-h">From your songs</div><div class="chips">${chips(theirs)}</div>` : ''}
        ${single.length || lead.length ? `<div class="sec-h">Words that fit</div><div class="chips">${chips([...single, ...lead])}</div>` : ''}
        ${!mine.length && !theirs.length && !single.length && !lead.length ? '<p class="hint">Nothing saved fits this beat yet — type a phrase. Save phrases from finished bars and they’ll show here.</p>' : ''}
        ${now ? `<button class="btn block" data-a="bpsave">${icon('bank', 'sm')}Save “${esc(now)}” as a phrase</button>` : ''}`,
      actions: {
        bpsave: () => {
          if (S.phrases.some((p) => p.text.toLowerCase() === now.toLowerCase())) { toast('Already saved'); return; }
          const cells = R.cells.slice(b.a, b.z + 1), v = barView(R.cells);
          S.phrases.unshift({ id: FP.uid(), text: now, shape: cells.map((c, i) => (!c.trim() ? TPL.REST : v.cls[b.a + i] === 's1' ? 'S' : 'w')).join('') });
          keepPhrases();
          sh.close();
          toast('Phrase saved, filed by its shape');
        },
      },
    });
    const q = $('#bpq', sh.el), ok = $('#bpok', sh.el);
    q.addEventListener('input', () => { const t = q.value.trim(); ok.textContent = !t ? '' : TPL.fit(t, slot) ? `✓ Fits: ${TPL.phraseShape(t).split('').join(' ')}` : `✗ ${TPL.phraseShape(t).split('').join(' ')} doesn’t fit ${slot.split('').join(' ')}`; });
    $('#bpf', sh.el).addEventListener('submit', (e) => { e.preventDefault(); const t = q.value.trim(); if (t) { putPhrase(r, b.a, b.z, t, slot); sh.close(); } });
    sh.el.addEventListener('click', (e) => {
      const d = e.target.closest('[data-pdel]');
      if (d) { e.stopPropagation(); S.phrases = S.phrases.filter((p) => p.id !== d.dataset.pdel); keepPhrases(); d.closest('.chip').remove(); return; }
      const c = e.target.closest('[data-p]');
      if (c) { putPhrase(r, b.a, b.z, c.dataset.p, slot); sh.close(); }
    });
    return sh;
  }

  /** Hear a shape: a bar of clicks, then its syllables as blips (stresses and the rhyme loud). */
  const hearShape = (shape) => {
    const steps = [], strong = [];
    shape.split('').forEach((c, k) => { if (c !== TPL.REST) steps.push(k); if (c === 'S' || c === 'R') strong.push(k); });
    audio.previewRhythm({ steps, strong, n: shape.length, bpm: f.bpm });
  };

  /**
   * Rhyme sounds by section: each written bar's end word, a letter for its sound (A, B…), whether it
   * rhymes with the bar before or after (end rhymes are required), how long its sound has run; the
   * section's chain for its label; and, with inner rhymes on, the stressed steps where one could go.
   */
  function rhymeMaps() {
    const ends = new Map(), chainsOf = new Map(), inner = new Map(), blocks = new Map();
    const vk = (w) => (w ? syl.vowelKey(w) : '');
    // two words rhyme (or nearly) on their vowel sound; when only one has its dictionary sound yet, by spelling
    const offV = (w) => { const k = syl.offlineKey(w).slice(2), m = k.match(/^[aeiouyAEIOUWYR]+/); return m ? m[0] : k; };
    const rhymeish = (a, b) => vk(a) === vk(b) || (syl.rhymeKey(a)[0] !== syl.rhymeKey(b)[0] && offV(a) === offV(b));
    let label = -1, sec = [];
    const close = () => {
      const reps = [], letters = [];
      sec.forEach((i) => { const w = endWord(i); let at = reps.findIndex((x) => rhymeish(x, w)); if (at < 0) { reps.push(w); at = reps.length - 1; } letters.push(String.fromCharCode(65 + (at % 26))); });
      sec.forEach((i, j) => {
        const same = (o) => o >= 0 && o < sec.length && letters[o] === letters[j];
        let run = 1;
        while (j - run >= 0 && letters[j - run] === letters[j]) run++;
        ends.set(i, { letter: letters[j], miss: sec.length > 1 && !same(j - 1) && !same(j + 1), run });
      });
      if (label >= 0 && letters.length > 1) chainsOf.set(label, letters.join(''));
    };
    rows.forEach((row, i) => {
      if (row.type === 'label') { close(); label = i; sec = []; return; }
      if (row.type !== 'bar') return;
      if (row.shape) {
        // the bar's place in its block: how many bars before it, in this section, share its shape
        let p = i - 1;
        while (p >= 0 && rows[p].type === 'blank') p--;
        blocks.set(i, p >= 0 && rows[p].type === 'bar' && rows[p].shape === row.shape ? (blocks.get(p) || 1) + 1 : 1);
      }
      if (!endWord(i)) return;
      sec.push(i);
      if (S.settings.inner) {
        const ws = TPL.wordsOf(row.cells), cls = barView(row.cells).cls, clean = (w) => w.text.replace(/[^A-Za-z'’]/g, ''), endW = clean(ws[ws.length - 1]);
        const spots = new Set();
        ws.slice(0, -1).forEach((w) => { if (clean(w) && !rhymeish(clean(w), endW)) w.ks.forEach((k) => { if (cls[k] === 's1') spots.add(k); }); });
        if (spots.size) inner.set(i, spots);
      }
    });
    close();
    return { ends, chainsOf, inner, blocks };
  }
  let endNow = new Map(), chainNow = new Map(), innerNow = new Map(), blockNow = new Map();
  /** With inner rhymes on, on one of the bar's stressed steps: its end word, for the strip to rhyme with. */
  const innerTarget = () => (S.settings.inner && cur && innerNow.get(cur.r) && innerNow.get(cur.r).has(cur.k) ? endWord(cur.r) : '');
  VA.inner = () => { S.settings.inner = !S.settings.inner; saveSettings(); paintAll(); const b = $('#innerb'); if (b) b.textContent = S.settings.inner ? 'on' : 'off'; updateStrip(true); };
  async function saveFlow(r) {
    const steps = SH.flowOf(rows[r].cells), n = rows[r].cells.length;
    const name = await ask({ title: 'Name this flow', value: `Flow ${S.flows.length + 1}`, ok: 'Save' });
    if (!name) return;
    S.flows.unshift({ id: FP.uid(), name, steps, n, user: true });
    keepFlows();
    sound('save');
    toast('Saved — find it under Rhythm in any bar’s ⋯ menu');
  }

  // ---------------- stats and the syllable target ----------------
  /** How varied the song's cadences are, and where a run of the same one could switch up. */
  function cadenceLine() {
    const bars = rows.filter((r) => r.type === 'bar').map((r) => r.cells);
    if (bars.filter((c) => c.some((x) => x.trim())).length < 2) return '';
    const v = FP.cadence.variety(bars);
    const runs = v.runs.map(([a, z]) => `Bars ${a + 1}–${z + 1} share one cadence — switch it up around bar ${z + 1}?`);
    return `<p class="cadv"><b>Cadence variety ${Math.round(v.score * 100)}%</b>${runs.length ? runs.map((x) => `<span>${esc(x)}</span>`).join('') : '<span>Your bars switch their cadence up regularly.</span>'}</p>`;
  }
  VA.stats = () => {
    // sections by their labels (bars before the first label are the top of the song)
    const parts = [];
    rows.forEach((row) => {
      if (row.type === 'label') parts.push({ name: row.text, lines: [] });
      else if (row.type === 'bar') {
        if (!parts.length) parts.push({ name: 'Top', lines: [] });
        const t = barView(row.cells).text;
        if (t) parts[parts.length - 1].lines.push(t);
      }
    });
    const lines = parts.flatMap((p) => p.lines);
    const all = syl.stats(lines);
    const pct = (x) => `${Math.round(x * 100)}%`;
    const avg = (st) => (st.lines ? Math.round(st.syllables / st.lines) : 0);
    const sh = sheet({
      title: 'Song stats',
      html: `<div class="set-row"><div><div class="lbl">Syllables per bar</div><div class="sub">Bars more than 1 off the target get marked</div></div>
          <span class="nudge"><button type="button" class="btn" data-a="tdn" aria-label="Lower target">−</button><b id="tgv">${f.target || 'Off'}</b><button type="button" class="btn" data-a="tup" aria-label="Raise target">+</button><button type="button" class="btn" data-a="toff">Off</button></span></div>
        <div class="tiles">
          <div><b>${all.lines}</b><span>bars written</span></div>
          <div><b>${avg(all)}</b><span>syllables / bar</span></div>
          <div><b>${pct(all.density)}</b><span>words that rhyme</span></div>
          <div><b>${all.multis}</b><span>multi-syllable rhymes</span></div>
        </div>
        ${cadenceLine()}
        ${all.top.length ? `<div class="sec-h">Top rhyme sounds</div>${all.top.map((fam) => `<p class="fam">${fam.slice(0, 8).map(esc).join(' · ')}</p>`).join('')}` : ''}
        ${parts.length > 1 ? `<div class="sec-h">Sections</div><table class="st-t"><tr><th></th><th>bars</th><th>syl / bar</th><th>rhyme</th></tr>${parts.filter((p) => p.lines.length).map((p) => { const st = syl.stats(p.lines); return `<tr><td>${esc(p.name)}</td><td>${st.lines}</td><td>${avg(st)}</td><td>${pct(st.density)}</td></tr>`; }).join('')}</table>` : ''}
        <p class="src">Words that rhyme: share a rhyme sound with a different word nearby. Multis: runs of 2–3 syllables whose vowels repeat across lines.</p>
        <div class="sec-h">What the sheet shows</div>
        <div class="legend"><span><b>CAPS</b> = stressed</span><span>Grey = unstressed</span><span>Underline = rhyme family</span><span><i class="lg mcl"></i>Shade = rhyme chain <button class="link" data-a="chains" id="chainsb">${S.settings.chains === false ? 'off' : 'on'}</button></span><span><i class="lg pkl"></i>Pocket check <button class="link" data-a="pocket" id="pocketb">${S.settings.pocket ? 'on' : 'off'}</button></span><span><i class="lg inl"></i>Inner rhyme spots <button class="link" data-a="inner" id="innerb">${S.settings.inner ? 'on' : 'off'}</button></span><span><i class="lg k"></i>kick <i class="lg s"></i>snare <i class="lg h"></i>hat</span></div>`,
      actions: {
        pocket: () => VA.pocket(),
        inner: () => VA.inner(),
        chains: () => VA.chains(),
        tdn: () => setTarget((f.target || avg(all) || 12) - 1),
        tup: () => setTarget((f.target || avg(all) || 12) + 1),
        toff: () => setTarget(null),
      },
    });
    function setTarget(v) {
      f.target = v == null ? null : clamp(v, 4, 32);
      saveSoon('files', f);
      $('#tgv', sh.el).textContent = f.target || 'Off';
      paintAll();
    }
  };

  let lastW = 0;
  // the sheet changed size: wider / narrower refits the step text; and since bars off-screen only
  // take their real height once drawn, anything shifting moves the step box back over its step
  const ro = new ResizeObserver(() => {
    const w = box.clientWidth;
    if (w !== lastW) { lastW = w; refitAll(); }
    placeInput();
  });
  ro.observe(box);

  /**
   * A word from the strip, rhymes or bank goes onto the selected step: into a rest, finishing a
   * half-typed word, or — when the step already holds a word — in its place (the strip shows
   * rhymes for that word, so this swaps take → bake). Then the cursor moves on.
   */
  function insertWord(w) {
    if (!cur) { const r = rows.findIndex((x) => x.type === 'bar'); if (r < 0) return; cur = { r, k: Math.min(lastStep(r), lastFilled(r) + 1) }; }
    const row = rows[cur.r], k = cur.k;
    const ex = (row.cells[k] || '').trim().replace(/-$/, '');
    let p, swapped = null;
    if (!ex || w.toLowerCase().startsWith(ex.toLowerCase())) p = placeWords(cur.r, k, [w]);
    else {
      const old = wordAt(cur.r, k);
      for (let i = old.k0; i <= old.k1; i++) row.cells[i] = '';
      p = placeWords(cur.r, old.k0, [w]);
      swapped = old.text;
    }
    commit();
    sound();
    activate(p.r, Math.min(lastStep(p.r), p.k + 1), { focus: document.activeElement === inp });
    if (swapped) toast(`Swapped “${swapped}” for “${w}”`, { label: 'Undo', fn: undo });
  }

  // ---------------- beat placement ----------------
  function beatChanged() {
    paintAll();
    $('#songbeat').textContent = patName(f.beat.def);
    if (S.panel === 'beat') PBeat();
  }
  VA.fdef = () => { if (S.panel !== 'beat') togglePanel('beat'); }; // one place for the beat: its panel
  VA['bar-pat'] = (el) => {
    const i = rowOf(el);
    const cur0 = rows[i].pat || null;
    const opts = [{ id: null, label: `Song beat · ${patName(f.beat.def)}` }, ...patternsSorted().map((p) => ({ id: p.id, label: p.name })), { id: 'rest', label: 'Rest — no drums' }];
    const sh = sheet({
      title: `Bar ${el.dataset.n}`,
      html: `<label class="set-row"><div><div class="lbl">Whole section</div><div class="sub">Apply to every bar until the next blank line or label</div></div><input type="checkbox" class="switch" id="whole"></label>
        ${opts.map((o) => `<button class="menu-i ${o.id === cur0 ? 'on' : ''}" data-id="${o.id ?? ''}">${icon(o.id === 'rest' ? 'minus' : 'drum')}<span>${esc(o.label)}</span>${o.id === cur0 ? icon('check', 'chk') : ''}</button>`).join('')}`,
    });
    sh.el.addEventListener('click', (e) => {
      const b = e.target.closest('.menu-i');
      if (!b) return;
      const id = b.dataset.id || null;
      let a = i, z = i;
      if ($('#whole', sh.el).checked) { while (isBarRow(a - 1)) a--; while (isBarRow(z + 1)) z++; }
      for (let t = a; t <= z; t++) rows[t].pat = id;
      sh.close();
      commit();
    });
  };

  // ---------------- rhyme / bank strip ----------------
  let stripMode = S.stripMode || 'rhymes', stripWord = null, stripReq = 0, stripT = 0;
  const forcedMode = () => (S.panel === 'rhymes' ? 'bank' : S.panel === 'bank' ? 'rhymes' : null);
  const target = () => {
    if (!cur || !isBarRow(cur.r)) return '';
    const start = f.text.split('\n').slice(0, cur.r).reduce((n, l) => n + l.length + 1, 0);
    const upto = barView(rows[cur.r].cells.map((c, k) => (k <= cur.k ? c : ''))).text;
    return rhymeTarget(f.text, start + upto.length);
  };
  const queueStrip = () => { clearTimeout(stripT); stripT = setTimeout(updateStrip, 200); };

  async function updateStrip(force) {
    const mode = forcedMode() || stripMode;
    const w = innerTarget() || target();
    followRhymes(w);
    const modeBtn = `<button class="strip-mode" data-a="strip-mode" ${forcedMode() ? 'disabled' : ''} aria-label="Switch between rhymes and your saved words">${icon(mode === 'bank' ? 'bank' : 'rhyme')}${mode === 'bank' ? 'Saved' : 'Rhymes'}</button>`;
    if (mode === 'bank') {
      stripWord = null;
      stripEl.innerHTML = modeBtn + (f.bank.length
        ? f.bank.map((b) => `<button class="chip sm" data-a="ins" data-w="${esc(b)}">${esc(b)}<sup>${syl.count(b)}</sup></button>`).join('')
        : '<span class="hint-t">Hold a rhyme to save it here</span>');
      return;
    }
    // on an empty bar: the banked bars that fit it come first — rhyming with the bar before, or
    // (a section's first bar) the right length, on the beat, on the brief
    const onEmpty = !!cur && isBarRow(cur.r) && isEmptyRow(cur.r);
    const key = `${w.toLowerCase()}${onEmpty ? `|e${cur.r}` : ''}|${briefLine(f)}|${cur && rows[cur.r] && rows[cur.r].shape ? `${cur.r}:${cur.k}` : ''}`;
    if (!force && key === stripWord) return;
    stripWord = key;
    const banked = onEmpty ? fillPicks(cur.r).filter((x) => (w ? x.m === 2 : x.score >= 4)).slice(0, 3) : [];
    const R0 = cur && isBarRow(cur.r) ? rows[cur.r] : null;
    const weak = R0 && R0.shape && R0.shape[cur.k] === 'w' && !R0.cells[cur.k].trim();
    const smallChips = weak ? FP.tpl.SMALL.map((x) => `<button class="chip sm sw" data-a="ins" data-w="${esc(x)}" title="A little word for a weak slot">${esc(x)}</button>`).join('') : '';
    const bankChips = smallChips + banked.map((x) => `<button class="chip sm bkc" data-a="bkins" data-id="${x.b.id}" title="From your bar bank${x.why.length ? ` — ${esc(x.why.join(', '))}` : ''}">${icon('bank', 'sm')}${esc(x.b.text)}</button>`).join('');
    if (!w) { stripEl.innerHTML = `${modeBtn}${bankChips}${bankChips ? '' : '<span class="hint-t">Rhymes show up here as you write</span>'}`; return; }
    const snd = syl.sound(w);
    const head = `${modeBtn}<button class="strip-mode" data-a="rhymes-open" aria-label="More rhymes for ${esc(w)}"><small>for</small>${esc(w)}${snd ? `<i class="vw">${esc(snd)}</i>` : ''}</button>${bankChips}`;
    const my = ++stripReq;
    stripEl.innerHTML = `${head}<span class="hint-t">…</span>`;
    const r = await words.rhymes(w, 'perfect');
    if (my !== stripReq || E === null) return;
    // the song's brief: rhymes on it first, marked
    const bw = briefSet(f), onBrief = (x) => bw.has(x.word.toLowerCase().replace(/[’']/g, ''));
    let list = r.list.filter((x) => !x.word.includes(' ')).slice(0, 40);
    if (bw.size) list = [...list.filter(onBrief), ...list.filter((x) => !onBrief(x))];
    stripEl.innerHTML = head + (list.length
      ? list.map((x) => `<button class="chip sm${onBrief(x) ? ' br' : ''}" data-a="ins" data-w="${esc(x.word)}"${onBrief(x) ? ' title="On your brief"' : ''}>${esc(x.word)}<sup>${x.n}</sup></button>`).join('')
      : '<span class="hint-t">No perfect rhymes — tap the word for near rhymes</span>');
    stripEl.scrollLeft = 0;
    // then words with the same vowel sound: the assonance that rides along with a rhyme
    const vw = await words.vowels(w, { quick: true });
    if (my !== stripReq || E === null || !vw.list.length) return;
    const have = new Set(list.map((x) => x.word.toLowerCase()));
    const more = vw.list.filter((x) => !have.has(x.word.toLowerCase())).slice(0, 16);
    if (more.length) stripEl.insertAdjacentHTML('beforeend', `<span class="strip-sep" title="Same vowel sound, other consonants">same vowel <i class="vw">${esc(vw.sound)}</i></span>${more.map((x) => `<button class="chip sm as" data-a="ins" data-w="${esc(x.word)}">${esc(x.word)}<sup>${x.n}</sup></button>`).join('')}`);
  }
  VA['strip-mode'] = () => { stripMode = S.stripMode = stripMode === 'rhymes' ? 'bank' : 'rhymes'; updateStrip(true); };
  VA.bkins = (el) => { const b = bankBar(el.dataset.id); if (b && cur) insertFromBank(cur.r, b, { fit: S.settings.bankFit !== false }); };
  VA['rhymes-open'] = () => { rhy.q = (stripWord || '').replace(/\|e$/, ''); rhy.follow = true; if (S.panel !== 'rhymes') togglePanel('rhymes'); else PRhymes(); };
  VA.ins = (el) => insertWord(el.dataset.w);
  // keep the line focused (keyboard up) when tapping dock buttons
  dock.addEventListener('mousedown', (e) => { if (e.target.closest('.strip button, .dockbar button') && document.activeElement === inp) e.preventDefault(); });

  // ---------------- panels ----------------
  const closeBtn = `<button class="icon-btn muted" data-a="pclose" aria-label="Close panel">${icon('x')}</button>`;
  function togglePanel(k) {
    S.panel = S.panel === k ? null : k;
    $$('.dk-p', dock).forEach((b) => { const on = b.dataset.v === S.panel; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    renderPanel();
    updateStrip(true);
    setTimeout(ensureVisible, 30);
  }
  function renderPanel() {
    document.body.classList.toggle('pan', !!S.panel);
    if (!S.panel) {
      // closing: let it drop away first (opening slides up by itself, in the CSS)
      if (panel.hidden || calm()) { panel.hidden = true; panel.innerHTML = ''; return; }
      panel.classList.add('out');
      setTimeout(() => { panel.classList.remove('out'); if (!S.panel) { panel.hidden = true; panel.innerHTML = ''; } }, 150);
      return;
    }
    panel.classList.remove('out');
    panel.hidden = false;
    panel.scrollTop = 0;
    ({ rhymes: PRhymes, beat: PBeat, takes: PTakes, bank: PBank })[S.panel]();
  }
  VA.panel = (el) => togglePanel(el.dataset.v);
  VA.pclose = () => togglePanel(S.panel);
  // swipe a panel down by its header (or anywhere once it's scrolled to the top) to close it
  swipeDown(panel, {
    canStart: (e) => !!e.target.closest('.ph') || panel.scrollTop <= 0,
    onClose: () => { panel.style.transform = ''; if (S.panel) togglePanel(S.panel); },
  });

  // ----- Rhymes panel: follows the line you're writing unless you search -----
  const rhy = { q: '', kind: 'perfect', follow: true, req: 0 };
  /** What Multis rhymes on: the word you're on, with the word before it when it's one syllable ("pen tight"). */
  const multiTarget = () => {
    const w = target();
    if (!w || syl.count(w) >= 2 || !cur || !isBarRow(cur.r)) return w;
    const start = f.text.split('\n').slice(0, cur.r).reduce((n, l) => n + l.length + 1, 0);
    const upto = barView(rows[cur.r].cells.map((c, k) => (k <= cur.k ? c : ''))).text;
    const before = f.text.slice(0, start + upto.length), i = before.toLowerCase().lastIndexOf(w.toLowerCase());
    const prev = i > 0 && before.slice(0, i).match(/([A-Za-z'’]+)[^A-Za-z'’\n]*$/);
    return prev ? `${prev[1]} ${w}` : w;
  };
  const followed = () => (rhy.kind === 'multi' ? multiTarget() : target());
  function PRhymes() {
    if (rhy.follow && !rhy.q) rhy.q = followed();
    panel.innerHTML = `<div class="ph"><form class="search sm grow" id="rf">${icon('search', 'sm')}<input id="rq" value="${esc(rhy.q)}" placeholder="Rhymes for…" autocomplete="off" autocapitalize="off" enterkeyhint="search" aria-label="Word to rhyme"></form>${closeBtn}</div>
      <div class="seg wide" id="rk">${[['perfect', 'Perfect'], ['near', 'Near'], ['vowel', 'Vowels'], ['multi', 'Multis'], ['sound', 'Sounds']].map(([k, l]) => `<button type="button" data-k="${k}" class="${rhy.kind === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="rres"></div>`;
    const rq = $('#rq');
    let t = 0;
    rq.addEventListener('input', () => { rhy.q = rq.value.trim(); rhy.follow = !rhy.q; clearTimeout(t); t = setTimeout(runRhymes, 350); });
    $('#rf').addEventListener('submit', (e) => { e.preventDefault(); rq.blur(); runRhymes(); });
    $('#rk').addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]');
      if (!b) return;
      rhy.kind = b.dataset.k;
      $$('#rk button').forEach((x) => x.classList.toggle('on', x === b));
      if (rhy.follow) { const q = followed(); if (q) { rhy.q = q; $('#rq').value = q; } } // Multis: the phrase, not just the word
      runRhymes();
    });
    bindWordChips($('#rres'), {
      onTap: (c) => insertWord(c.dataset.w),
      // a held mouse pins it; a held finger lifts it to drag, and pins it if let go there
      onHold: (c) => { if (drag.on) return; c.classList.toggle('pinned', toggleBank(c.dataset.w)); updateStrip(true); },
    });
    runRhymes();
  }
  function followRhymes(w) {
    if (rhy.kind === 'multi') w = multiTarget();
    if (S.panel !== 'rhymes' || !rhy.follow || !w || w.toLowerCase() === rhy.q.toLowerCase()) return;
    rhy.q = w;
    const rq = $('#rq');
    if (rq && document.activeElement !== rq) rq.value = w;
    runRhymes();
  }
  async function runRhymes() {
    if (!$('#rres')) return;
    const w = rhy.q;
    if (!w) { $('#rres').innerHTML = '<div class="loading">Write a line, or type a word above.</div>'; return; }
    const my = ++rhy.req;
    $('#rres').innerHTML = '<div class="loading">Finding rhymes…</div>';
    const r = rhy.kind === 'multi' ? await words.multis(w) : rhy.kind === 'vowel' ? await words.vowels(w) : await words.rhymes(w, rhy.kind);
    const res = $('#rres');
    if (my !== rhy.req || !res) return;
    // the sound you're rhyming on; words that don't share it (near rhymes, sounds-like, multis) show theirs
    const multi = rhy.kind === 'multi', mine = multi ? syl.sound(w, Math.min(3, syl.count(w))) : syl.sound(w.split(/\s+/).pop());
    const head = mine ? `<p class="vw-h"><b>${esc(w)}</b> · vowel sound <i class="vw">${esc(mine)}</i>${rhy.kind === 'vowel' ? ' — the same vowels, other consonants' : ''}</p>` : '';
    const tag = (x) => { if (rhy.kind === 'perfect' || rhy.kind === 'vowel') return ''; const s = multi ? syl.sound(x.word, x.n) : syl.sound(x.word); return s ? `<i class="vw${s === mine ? ' same' : ''}">${esc(s)}</i>` : ''; };
    if (!r.list.length) { res.innerHTML = head + `<div class="loading">${rhy.kind === 'multi' && syl.count(w) < 2 ? 'Multis rhyme over two or three syllables — type a phrase like “pen tight”.' : `Nothing found for “${esc(w)}”.${rhy.kind === 'perfect' ? ' Try Near or Vowels.' : ''}`}</div>`; return; }
    const by = {};
    r.list.forEach((x) => { (by[x.n] = by[x.n] || []).push(x); });
    const bw = briefSet(f), onBrief = (x) => bw.has(x.word.toLowerCase().replace(/[’']/g, ''));
    const briefHits = bw.size ? r.list.filter(onBrief) : [];
    res.innerHTML = head + (briefHits.length ? `<div class="grp"><div class="grp-h">On your brief</div><div class="chips">${briefHits.map((x) => `<button class="chip sm br ${bankHas(x.word) ? 'pinned' : ''}" data-w="${esc(x.word)}">${esc(x.word)}${tag(x)}</button>`).join('')}</div></div>` : '')
      + Object.keys(by).sort((a, b) => a - b).map((n) =>
      `<div class="grp"><div class="grp-h">${plural(+n, 'syllable')}</div><div class="chips">${by[n].map((x) => `<button class="chip sm ${bankHas(x.word) ? 'pinned' : ''}${onBrief(x) ? ' br' : ''}" data-w="${esc(x.word)}">${esc(x.word)}${tag(x)}</button>`).join('')}</div></div>`).join('')
      + `<p class="src">Tap to insert · hold to save it${r.source === 'offline' ? ' · offline suggestions' : ''}</p>`;
  }


  // ---------------- the audio side (js/app/editor-audio.js) ----------------
  // It shares this song and the cursor / playhead through `ed`: plain values, functions,
  // and getters/setters onto this function's own state.
  /** Bars a..z as the sheet shows their words — rhyme underlines, rhyme chains — for the harvest. */
  function linesFor(a, z) {
    const views = rows.map((x) => (x.type === 'bar' ? barView(x.cells) : null));
    const fams = rhymeFamilies(views), marks = chainMarks(views), out = [];
    for (let i = a; i <= z && i < rows.length; i++) {
      if (!views[i] || !views[i].text) continue;
      const mk = marks.get(i), html = lineHTML(views[i].text, fams.get(i) || {}, mk);
      out.push({ r: i, text: views[i].text, html, rhyme: /data-r=/.test(html), multi: !!(mk && mk.some((m) => m >= 0)) });
    }
    return out;
  }
  const ed = {
    f, rows, box, inp, panel, stripEl, closeBtn, gone: false, linesFor,
    commit, paintAll, blkEl, updateStrip, beatChanged,
    get cur() { return cur; }, set cur(v) { cur = v; },
    get nowLine() { return nowLine; }, set nowLine(v) { nowLine = v; },
    get nowStep() { return nowStep; }, set nowStep(v) { nowStep = v; },
    get nowCell() { return nowCell; }, set nowCell(v) { nowCell = v; },
    undo: () => undo(), fitCells: (text, i) => fitCells(text, i), fitText: (text, n, st) => fitText(text, n, st), saveFlow: (r) => saveFlow(r), flowDots: (s0, n) => flowDots(s0, n), activate: (r, k) => activate(r, k),
  };
  const { PBeat, PTakes, syncTransport, updateTransportUI, stopPlayer, finishRec, loadTrack, hearBar, tapCadence, hitsFor: beatHits, sayTake, rehearse, recordSection, compSheet } = editorAudio(ed);
  hitsFor = beatHits;

  // ----- Flow mode: write without stopping (js/app/flow.js) -----
  let flow = null;
  /** Flow mode: at the end of the song, or (at: a section's label row) into that section's empty bars. */
  function openFlow(at = null, goal = null) {
    if (flow) return;
    if (S.panel) togglePanel(S.panel);
    inp.blur();
    flow = flowMode(ed, { syncTransport, stopPlayer, updateTransportUI, sayTake, at, goal, onClose: () => { flow = null; } });
  }
  VA.flow = () => openFlow();

  // ----- the song brief (js/app/writing.js): a line at the top, and what it changes -----
  let briefShown = null;
  function showBrief() {
    const el = $('#briefl');
    if (!el) return;
    const line = briefLine(f), fresh = !rows.some((x) => x.type === 'bar' && x.cells.some((c) => c.trim()));
    if (briefShown === `${line}|${fresh}`) return;
    briefShown = `${line}|${fresh}`;
    el.hidden = !line && !fresh;
    el.classList.toggle('empty', !line);
    el.innerHTML = line ? `${icon('pen', 'sm')}<span>${esc(line)}</span>` : `${icon('plus', 'sm')}<span>What’s this song about? Add a brief</span>`;
    el.setAttribute('aria-label', line ? `Song brief: ${line}` : 'Add a song brief');
  }
  function briefChanged() {
    showBrief();
    updateStrip(true);
    if (S.panel === 'bank' || S.panel === 'rhymes') renderPanel();
  }
  VA.brief = () => briefSheet(f, briefChanged);

  // ----- Bank panel -----
  function PBank() {
    const saved = S.assoc[f.id] || { seed: '', res: null };
    const bwords = hasBrief(f) ? [...new Set([...(f.brief.words || []), ...(f.brief.rel || [])])].slice(0, 24) : [];
    panel.innerHTML = `<div class="ph"><span class="ph-t">Saved words</span><span class="count" id="bc"></span><span class="grow"></span>${closeBtn}</div>
      <div class="chips" id="bank"></div>
      ${hasBrief(f) ? `<div class="sec-h">From your brief <button class="link" data-a="brief">${esc(f.brief.topic || 'Edit')}</button></div><div class="chips" id="brw">${bwords.length ? bwords.map((w) => `<button class="chip sm br ${bankHas(w) ? 'pinned' : ''}" data-a="apin" data-w="${esc(w)}">${esc(w)}</button>`).join('') : '<span class="muted sm">Words it brings to mind show here once they’re found.</span>'}</div>` : ''}
      <form class="form-row" id="addf"><input class="field" id="addw" placeholder="Add a word or phrase" autocomplete="off" autocapitalize="off" enterkeyhint="done" aria-label="Add a word"><button class="btn">Add</button></form>
      <div class="sec-h">Explore associations</div>
      <form class="form-row" id="assf"><input class="field" id="seed" placeholder="A theme or word — e.g. money" value="${esc(saved.seed)}" autocomplete="off" autocapitalize="off" enterkeyhint="search" aria-label="Theme"><button class="btn primary">Explore</button></form>
      <div class="chips scroll">${words.themes.map((t) => `<button class="chip sm ghost" data-a="theme" data-w="${t}">${t}</button>`).join('')}</div>
      <div id="assoc"></div>`;
    $('#addf').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = $('#addw');
      const w = inp.value.trim();
      if (!w) return;
      if (!bankHas(w)) { f.bank.push(w); saveSoon('files', f); }
      inp.value = '';
      renderBank();
    });
    $('#assf').addEventListener('submit', (e) => { e.preventDefault(); $('#seed').blur(); explore($('#seed').value); });
    renderBank();
    renderAssoc(saved.res);
    if (!saved.seed && hasBrief(f) && f.brief.topic) explore(f.brief.topic); // the theme to start from: the song's topic
  }
  function renderBank() {
    if (!$('#bank')) return;
    $('#bc').textContent = f.bank.length || '';
    $('#bank').innerHTML = f.bank.length
      ? f.bank.map((w) => `<span class="chip-x"><button class="chip" data-a="ins" data-w="${esc(w)}" aria-label="Insert ${esc(w)}">${esc(w)}<sup>${syl.count(w)}</sup></button><button class="x" data-a="bdel" data-w="${esc(w)}" aria-label="Remove ${esc(w)}">${icon('x')}</button></span>`).join('')
      : '<p class="muted sm" style="margin:2px 0 4px">Collect words for this song’s theme. Tap one to drop it into your lyrics.</p>';
    updateStrip(true);
  }
  function renderAssoc(r) {
    const bx = $('#assoc');
    if (!bx) return;
    if (!r) { bx.innerHTML = ''; return; }
    if (!r.groups.length) { bx.innerHTML = `<div class="loading">${r.source === 'offline' ? 'Offline — try one of the themes above.' : 'No associations found. Try another word.'}</div>`; return; }
    bx.innerHTML = r.groups.map((g) => `<div class="grp"><div class="grp-h">${esc(g.title)}</div><div class="chips">${g.list.map((x) => `<button class="chip sm ${bankHas(x.word) ? 'pinned' : ''}" data-a="apin" data-w="${esc(x.word)}">${esc(x.word)}<sup>${x.n}</sup></button>`).join('')}</div></div>`).join('')
      + `<p class="src">Tap to save it${r.source === 'offline' ? ' · offline theme list' : ''}</p>`;
  }
  async function explore(seed) {
    seed = seed.trim();
    if (!seed || !$('#assoc')) return;
    $('#seed').value = seed;
    $('#assoc').innerHTML = '<div class="loading">Exploring…</div>';
    const r = await words.associate(seed);
    S.assoc[f.id] = { seed, res: r };
    if (S.panel === 'bank') renderAssoc(r);
  }
  VA.theme = (el) => explore(el.dataset.w);
  VA.bdel = (el) => {
    const i = f.bank.findIndex((x) => x === el.dataset.w);
    if (i >= 0) { f.bank.splice(i, 1); saveSoon('files', f); }
    renderBank();
    $$('#assoc [data-w], #brw [data-w]').forEach((c) => c.classList.toggle('pinned', bankHas(c.dataset.w)));
  };
  VA.apin = (el) => { el.classList.toggle('pinned', toggleBank(el.dataset.w)); renderBank(); };


  E = { f, spb: 4, briefChanged, syncTransport, updateTransportUI, openBeat: () => { if (S.panel !== 'beat') togglePanel('beat'); }, rehearse: () => rehearse(0, rows.length - 1, f.title) };
  // new pronunciations repaint the sheet — but not mid-drag, which would pull the steps out from under it
  S.lex = () => { if (drag.on) drag.lexLater = true; else paintAll(); };
  loadTrack();
  const onResize = () => placeInput();
  window.addEventListener('resize', onResize);
  onLeave(() => {
    ed.gone = true;
    if (flow) flow.close();
    // for Continue on the home screen: this song, at the bar you were on (or its last bar)
    if (file(f.id)) {
      const lastBar = rows.reduce((a, x, i) => (x.type === 'bar' ? i : a), null);
      S.settings.lastSong = { id: f.id, r: cur && rows[cur.r] ? cur.r : lastBar };
      saveSettings();
    }
    if (versionKey(f) !== openedAs) snapshot(f, 'Edited'); // the song as this session left it
    onScreen.disconnect();
    dragEnd(false);
    document.removeEventListener('keydown', onUndoKey);
    document.removeEventListener('pointermove', onDragMove);
    document.removeEventListener('pointerup', onDragUp);
    document.removeEventListener('pointermove', onBarDragMove);
    document.removeEventListener('pointerup', onBarDragUp);
    document.removeEventListener('pointercancel', onBarDragUp);
    document.removeEventListener('keydown', onBarKey);
    if (bd.ghost) { bd.ghost.remove(); bd.mark.remove(); document.body.classList.remove('bar-dragging'); }
    document.removeEventListener('pointercancel', onDragUp);
    dock.removeEventListener('pointerdown', onChipDown);
    dock.removeEventListener('touchmove', onChipTouch);
    dock.removeEventListener('click', swallowClick, true);
    finishRec();
    T.drums = T.click = false;
    audio.stop();
    stopPlayer();
    ro.disconnect();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('resize', onViewW);
    clearTimeout(fullT);
    clearTimeout(stripT);
    E = null;
    S.cur = null;
    if (f.title === 'Untitled' && file(f.id)) {
      const l = firstLine(f);
      if (l) { f.title = l.length > 40 ? `${l.slice(0, 40).trim()}…` : l; saveSoon('files', f); }
    }
  });

  const start = () => {
    if (ed.gone) return;
    paintAll();
    showBrief();
    if (hasBrief(f) && f.brief.topic && !f.brief.rel) briefRelated(f).catch(() => {});
    if (cur) activate(cur.r, cur.k, { focus: false });
    renderPanel();
    updateStrip(true);
    updateTransportUI();
    if (S.flowNext) { S.flowNext = false; VA.flow(); } // Freewrite from the home screen
    takeBankIn(); // a verse built from the bank, a new song's hooks, lines from a harvest
    takeNext(); // the next step, from the finish checklist or the Continue card
    // already here when one of those is sent: it happens straight away
    S.edRun = () => { if (!ed.gone && S.cur === f) { takeBankIn(); takeNext(); } };
    // from search: straight to the line, lit for a moment
    const j = S.jump;
    S.jump = null;
    if (j && j.id === f.id && rows[j.r]) {
      setTimeout(() => {
        const b = blkEl(j.r);
        if (!b || ed.gone) return;
        b.scrollIntoView({ block: 'center' });
        b.classList.add('found');
        setTimeout(() => b.classList.remove('found'), 1800);
      }, 80);
    }
  };
  // a long song: the screen comes up at once with placeholder bars, and fills in on the next frame
  if (rows.length > 60) {
    box.innerHTML = '<div class="skel-bar"></div>'.repeat(5);
    requestAnimationFrame(() => setTimeout(start, 0));
  } else start();
}
