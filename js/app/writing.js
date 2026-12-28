/* LosSoulx FlowPad — writing every day: the rule of 100, the bar bank, freewrites, and search. */
'use strict';

// ---------- days (local, so "today" ends at your midnight) ----------
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (k, n) => { const d = dayOf(k); d.setDate(d.getDate() + n); return dayKey(d); };
const daysBetween = (a, b) => Math.round((dayOf(b) - dayOf(a)) / 864e5);

// =====================================================================
// THE RULE OF 100 — Alex Hormozi's: do the work 100 times a day, for 100 days, before you judge
// whether it works. Here a rep is a bar: every bar you write (in a song or a freewrite) counts once,
// the first time it gets words. Copies, harvests and bars put back from the bank don't count again.
// =====================================================================
const repTarget = () => S.settings.repTarget || 100;
const barsOn = (k) => S.reps.days[k] || 0;
const barsToday = () => barsOn(dayKey());
const barsTotal = () => Object.values(S.reps.days).reduce((a, n) => a + n, 0);

/** n more bars written today. */
function countBars(n) {
  if (!n) return;
  const k = dayKey(), before = barsOn(k), t = repTarget();
  S.reps.days[k] = before + n;
  if (!S.reps.start) S.reps.start = k;
  saveSoon('kv', S.reps);
  if (before < t && before + n >= t) {
    window.dispatchEvent(new CustomEvent('fp:reps', { detail: { target: t } })); // Flow mode says so its own way
    buzz([30, 60, 30]);
    const st = streak();
    toast(`${t} bars today ✓${st > 1 ? ` — ${st}-day streak` : ''}`);
  }
}
/** Days in a row at the target, up to today (or yesterday, while today's still going). */
function streak() {
  const t = repTarget();
  let k = dayKey(), n = 0;
  const met = (d) => barsOn(d) >= t;
  if (!met(k)) k = addDays(k, -1);
  while (met(k)) { n++; k = addDays(k, -1); }
  return n;
}
/** Where this run of 100 days stands. */
function repRun() {
  const today = dayKey(), start = S.reps.start || today, t = repTarget();
  const day = daysBetween(start, today) + 1;
  let hit = 0;
  for (let i = 0; i < Math.min(day, 100); i++) if (barsOn(addDays(start, i)) >= t) hit++;
  return { start, today, day, hit, done: day > 100 };
}

function repsCard() {
  if (!S.settings.repsOnHome) return ''; // off the home screen unless you turn it on: songs are the goal, bars the means
  const t = repTarget(), n = barsToday(), st = streak(), { start, today, day, hit, done } = repRun();
  const cells = range(100).map((i) => {
    const k = addDays(start, i), m = barsOn(k);
    const c = k > today ? 'fut' : m >= t ? 'met' : m > 0 ? 'part' : k === today ? '' : 'miss';
    return `<i class="${c}${k === today ? ' now' : ''}"></i>`;
  }).join('');
  return `<div class="reps" data-a="reps" role="button" tabindex="0" aria-label="Rule of 100: ${n} of ${t} bars today. Day ${Math.min(day, 100)} of 100.">
    <span class="reps-h"><span class="reps-t">Rule of 100</span><span class="reps-d">${done ? `100 days done · ${hit} hit` : `Day ${day} of 100`}</span></span>
    <span class="reps-row"><span class="reps-n"><b>${n}</b> / ${t} bars today${n >= t ? ' ✓' : ''}</span><button class="btn primary reps-go" data-a="fwgo">${icon('pen', 'sm')}Freewrite</button></span>
    <span class="reps-bar${n >= t ? ' met' : ''}"><i style="width:${Math.min(100, (n / t) * 100)}%"></i></span>
    <span class="reps-s">${st ? `${plural(st, 'day')} in a row · ` : ''}${barsTotal().toLocaleString()} bars total</span>
    <span class="reps-grid" aria-hidden="true">${cells}</span>
  </div>`;
}

/** What it is, the daily target, a fresh 100 days, and whether it shows on the home screen. */
function repsSheet(after) {
  const { day, hit, done } = repRun(), best = Math.max(0, ...Object.values(S.reps.days));
  const sh = sheet({
    title: 'Rule of 100',
    html: `<p class="msg">Alex Hormozi’s rule of 100: do the work 100 times a day for 100 days before you decide whether it’s working. Volume first — getting good comes from the reps.</p>
      <p class="msg">Here a rep is a bar. Every bar you write counts once, in a song or a freewrite. Copies, harvests and bars from the bank don’t count again.</p>
      <div class="set-row"><div class="lbl">Bars a day</div><div class="seg" id="rt">${[25, 50, 100, 200].map((v) => `<button data-v="${v}" class="${repTarget() === v ? 'on' : ''}">${v}</button>`).join('')}</div></div>
      <label class="set-row"><div><div class="lbl">On the home screen</div><div class="sub">Today’s bars and your 100 days</div></div><input type="checkbox" class="switch" id="rshow" ${S.settings.repsOnHome ? 'checked' : ''}></label>
      <p class="src">${done ? '100 days done' : `Day ${day} of 100`} · ${plural(hit, 'day')} at the target · ${barsTotal().toLocaleString()} bars total · best day ${best}</p>
      <div class="sheet-actions"><button class="btn" data-a="rweek">${icon('sparkle', 'sm')}This week</button><button class="btn" data-a="rnew">Start a new 100 days</button></div>`,
    actions: {
      rweek: () => { sh.close(); recapSheet(); },
      rnew: async () => {
        if (!(await confirmBox({ title: 'Start a new 100 days?', message: 'Day 1 is today. Every bar you’ve written stays counted.', ok: 'Start' }))) return;
        S.reps.start = dayKey();
        saveSoon('kv', S.reps);
        sh.close();
        if (after) after();
      },
    },
  });
  $('#rt', sh.el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    S.settings.repTarget = +b.dataset.v;
    saveSettings();
    $$('#rt button', sh.el).forEach((x) => x.classList.toggle('on', x === b));
    if (after) after();
  });
  $('#rshow', sh.el).addEventListener('change', (e) => { S.settings.repsOnHome = e.target.checked; saveSettings(); if (after) after(); });
}
/** The home screen's card, redrawn where it is (a full redraw would close the sheet you're in). */
function refreshRepsCard() {
  const main = $('#home-main');
  if (!main) return;
  const old = $('.reps', main), html = repsCard();
  if (old) { if (html) old.outerHTML = html; else old.remove(); } else if (html) main.insertAdjacentHTML('afterbegin', html);
}
GA.reps = () => repsSheet(refreshRepsCard);

// =====================================================================
// THE BAR BANK — single bars kept for later: their words on their steps, and where they came from.
// =====================================================================
const bankBar = (id) => S.bars.find((b) => b.id === id);
const bankSorted = () => [...S.bars].sort((a, b) => (b.created || 0) - (a.created || 0));

async function bankAdd(cells, from) {
  const now = Date.now();
  const b = { id: FP.uid(), cells: [...cells], text: barView(cells).text, fileId: from ? from.id : null, fileTitle: from ? from.title : '', created: now, updated: now };
  S.bars.push(b);
  await db.put('bars', b);
  return b;
}
async function bankRemove(id) {
  S.bars = S.bars.filter((b) => b.id !== id);
  await db.del('bars', id);
}
/** The banked bar this line repeats, word for word or nearly (see FP.kit.alike), if any. */
function bankTwin(text) {
  let best = null, top = 0;
  for (const b of S.bars) { const s = FP.kit.alike(text, b.text); if (s > top) { top = s; best = b; } }
  return best && { bar: best, same: top === 1 };
}
/**
 * Before banking a line you nearly have: keep both, or not. Resolves 'both', 'skip', or null if
 * the sheet was closed (do nothing).
 */
function twinAsk(text, twin, { skip = 'Don’t bank it', skipHint = 'The one you have is enough' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const fin = (v) => { done = true; sh.close(); resolve(v); };
    const b = twin.bar;
    const sh = sheet({
      title: twin.same ? 'Already in your bank' : 'Nearly in your bank',
      cls: 'twin',
      html: `<p class="msg">${twin.same ? 'You banked this line' : 'You banked a line very like this one'}${b.fileTitle ? ` from ${esc(b.fileTitle)}` : ''}:</p>
        <p class="twin-l">“${esc(b.text)}”</p>${twin.same ? '' : `<p class="twin-l new">“${esc(text)}”</p>`}
        <div class="twin-a"><button class="menu-i" data-a="twboth">${icon('copy')}<span>Keep both</span><small>Bank this one too</small></button><button class="menu-i" data-a="twskip">${icon('x')}<span>${esc(skip)}</span><small>${esc(skipHint)}</small></button></div>`,
      actions: { twboth: () => fin('both'), twskip: () => fin('skip') },
    });
    sh.onclose = () => { if (!done) resolve(null); };
  });
}
/** A bar from the bank as a row of a song (already counted: it was written once). */
const bankRow = (b) => ({ type: 'bar', cells: [...b.cells], pat: null, c: 1 });

// ---------- where a banked bar went: the songs it's in now ----------
const sameLine = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The songs a banked bar was put into that still have it, word for word (reworked or deleted: it's free again). */
function bankUses(b) {
  return [...new Set(b.uses || [])].map(file).filter((f) => f && f.text.split('\n').some((l) => sameLine(l, b.text)));
}
const bankUnused = (b) => !bankUses(b).length;
/** Bar b went into song f. */
async function bankUse(b, f) {
  if (!b || !f || (b.uses || []).includes(f.id)) return;
  b.uses = [...(b.uses || []), f.id];
  await saveNow('bars', b);
}

// ---------- which banked bars fit where: by rhyme, then by length ----------
/**
 * How banked bar b fits after a line ending on `prev` in a song aiming at `target` syllables a bar:
 * m 2 = rhymes, 1 = slant; off = syllables from the target. Higher score fits better.
 */
function bankFit(b, prev, target) {
  const lw = lastWordOf(b.text), n = syl.count(b.text);
  const m = prev && lw ? rhymeMatch(lw, prev) : 0;
  const off = target ? Math.abs(n - target) : 0;
  return { m, n, off, lw, score: m * 10 + (target ? (off <= 1 ? 3 : -Math.min(off, 6)) : 0) + (bankUnused(b) ? 1 : 0) };
}
/** Bars grouped by the sound they end on (each group rhymes with its first bar); biggest first. */
function soundGroups(list) {
  const groups = [];
  for (const b of list) {
    const lw = lastWordOf(b.text);
    if (!lw) continue;
    const g = groups.find((x) => syl.clean(x.word) === syl.clean(lw) || rhymeMatch(x.word, lw) === 2);
    if (g) g.bars.push(b); else groups.push({ word: lw, bars: [b] });
  }
  for (const g of groups) g.words = [...new Set(g.bars.map((b) => syl.clean(lastWordOf(b.text))))];
  return groups.sort((a, b) => b.bars.length - a.bars.length);
}
/**
 * n bars to fill a section with, in rhyming pairs: the unused ones first, from the biggest sound
 * groups down (a hook takes Hook-tagged bars first). Bars already in the song are left out.
 */
function bankPairs(n, { f = null, hook = false, target = null } = {}) {
  const inSong = (b) => f && f.text.split('\n').some((l) => sameLine(l, b.text));
  let pool = S.bars.filter((b) => !inSong(b));
  const fresh = pool.filter(bankUnused);
  if (fresh.length >= Math.min(n, 2)) pool = fresh;
  if (hook) { const h = pool.filter((b) => (b.tags || []).includes('Hook')); if (h.length) pool = h; }
  // the song's length: bars within 3 syllables of its target, when there are enough of them
  if (target) {
    const near = pool.filter((b) => Math.abs(syl.count(b.text) - target) <= 3);
    if (near.length >= Math.min(n, 2)) pool = near;
    pool = [...pool].sort((a, b) => Math.abs(syl.count(a.text) - target) - Math.abs(syl.count(b.text) - target));
  }
  const out = [], rest = [];
  for (const g of soundGroups(pool)) {
    const even = g.bars.length - (g.bars.length % 2);
    out.push(...g.bars.slice(0, even));
    rest.push(...g.bars.slice(even));
  }
  return [...out, ...rest].slice(0, n);
}

/** A song's text and per-bar beats, from its rows (what the editor does as you type). */
function syncSheet(f) {
  const bars = {};
  f.text = f.sheet.map((row, i) => {
    if (row.type === 'bar') { if (row.pat) bars[i] = row.pat; return barView(row.cells).text; }
    return row.type === 'label' ? `[${row.text}]` : '';
  }).join('\n');
  f.beat.bars = bars;
}

const hl = (text, q) => {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  return i < 0 ? esc(text) : `${esc(text.slice(0, i))}<mark>${esc(text.slice(i, i + q.length))}</mark>${esc(text.slice(i + q.length))}`;
};
/** Where a banked bar is now: "in Song" (and how many more), or unused. */
function usedNote(b) {
  const u = bankUses(b);
  return u.length ? `in ${u[0].title}${u.length > 1 ? ` +${u.length - 1}` : ''}` : '';
}
// ---------- a banked bar's grid: its syllables on their steps, stresses lit, a beat's drums under them ----------
/** The pattern a banked bar is shown against: the one picked last, else the first. */
const bankPat = () => pattern(S.settings.bankPat) || patternsSorted().find((p) => p.id !== 'p-blank') || patternsSorted()[0];
// ---------- rhyme colours: banked bars that rhyme with each other share one, as in the editor ----------
let rcMemo = { key: '', map: new Map() };
function bankColors() {
  const key = `${S.bars.length}:${S.bars.reduce((a, b) => a + b.text.length, 0)}:${S.bars.length ? S.bars[S.bars.length - 1].id : ''}`;
  if (rcMemo.key !== key) {
    const map = new Map();
    soundGroups(S.bars).filter((g) => g.bars.length >= 2).forEach((g, i) => g.bars.forEach((b) => map.set(b.id, i % 6)));
    rcMemo = { key, map };
  }
  return rcMemo.map;
}
/** The steps of a bar's last word (the syllables that rhyme). */
function endSteps(cells) {
  let k = cells.length - 1;
  while (k >= 0 && !cells[k].trim()) k--;
  const out = [];
  if (k < 0) return out;
  out.push(k);
  for (let j = k - 1; j >= 0; j--) { if (!cells[j].trim()) continue; if (/-$/.test(cells[j].trim())) out.push(j); else break; }
  return out;
}
function bankGrid(b, p = bankPat(), big = false) {
  const N = b.cells.length, v = barView(b.cells), st = p && p.steps;
  const rc = bankColors().get(b.id), end = rc != null ? new Set(endSteps(b.cells)) : null;
  // drum hits under step k: any of the 16ths it covers (patterns are 16 steps)
  const has = (k, ...ts) => st && ts.some((t) => st[t] && range(16).some((x) => Math.floor((x * N) / 16) === k && st[t][x]));
  return `<div class="bgrid bk-grid${big ? ' big' : ''}" data-n="${N}" aria-hidden="true">${range(N).map((k) => {
    const raw = (b.cells[k] || '').trim(), cont = /\S-$/.test(raw);
    return `<div class="cell ${k % (N / 4) === 0 ? 'b' : ''}${end && end.has(k) ? ' rh' : ''}" data-k="${k}"${end && end.has(k) ? ` style="--rc:var(--r${rc})"` : ''}><span class="dr">${has(k, 'kick') ? '<i class="k"></i>' : ''}${has(k, 'snare', 'clap') ? '<i class="s"></i>' : ''}${has(k, 'hat', 'open') ? '<i class="h"></i>' : ''}</span><span class="ct ${v.cls[k] || ''}">${esc(cont ? raw.slice(0, -1) : raw)}${cont ? '<i class="hy">-</i>' : ''}</span></div>`;
  }).join('')}</div>`;
}
/** Hear a banked bar: twice over a pattern, its syllables as blips, the step lit as it plays. */
function hearBank(b, p, gridEl, onEnd) {
  const N = b.cells.length, v = barView(b.cells);
  const cells = gridEl ? [...gridEl.children] : [];
  audio.play({
    kind: 'bar', bpm: (p && p.bpm) || S.settings.bpm || 90, swing: 0, stepsPerBeat: 4, stepsPerBar: 16, bars: 2, loop: false, click: !p,
    getBar: p ? () => p.steps : null,
    words: (bar, t, barDur) => b.cells.forEach((c, k) => { if (c.trim()) audio.blipAt(t + (k / N) * barDur, v.cls[k] === 's1'); }),
    onStep: (bar, k) => { if (bar < 0) return; const at = Math.floor((k * N) / 16); cells.forEach((c, i) => c.classList.toggle('now', i === at)); },
    onStop: () => { cells.forEach((c) => c.classList.remove('now')); if (onEnd) onEnd(); },
  });
}
/**
 * A banked bar, everything in one place: its grid big against any of your patterns, heard, put into
 * a song, tagged, its words changed or copied, or let go.
 */
function bankGridSheet(b) {
  let p = bankPat(), playing = false;
  const pats = patternsSorted().filter((x) => x.id !== 'p-blank');
  const sh = sheet({
    title: b.text.length > 40 ? `${b.text.slice(0, 40).trim()}…` : b.text,
    cls: 'bkgs',
    html: `<p class="msg">${esc([plural(syl.count(b.text), 'syllable'), b.cells.length === 16 ? '16 steps' : b.cells.length === 12 ? 'triplets' : 'fast triplets', usedNote(b) || (b.fileTitle ? `from ${b.fileTitle}` : '')].filter(Boolean).join(' · '))}</p>
      ${(b.tags || []).length ? `<div class="chips bkg-tags">${b.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      <div id="bkgg"></div>
      <div class="chips scroll" id="bkgp">${pats.map((x) => `<button class="chip sm" data-pat="${x.id}">${icon('drum', 'sm')}${esc(x.name)}</button>`).join('')}</div>
      <div class="sheet-actions"><button class="btn" data-a="bkgplay">${icon('play', 'sm')}Hear it</button><button class="btn primary" data-a="bkginto">${icon('plus', 'sm')}Into a song</button></div>
      <div class="bkg-more">
        <button class="menu-i" data-a="bkgtag">${icon('sparkle')}<span>Tags</span><small>${esc((b.tags || []).join(', ') || 'Punchline, hook, metaphor…')}</small></button>
        <button class="menu-i" data-a="bkgtpl">${icon('tpl')}<span>Save as template</span><small>Its stresses, rests and rhyme, to write new bars into</small></button>
        <button class="menu-i" data-a="bkgedit">${icon('edit')}<span>Edit words</span><small>Spread evenly over the bar again</small></button>
        <button class="menu-i" data-a="bkgcopy">${icon('copy')}<span>Copy words</span></button>
        <button class="menu-i danger" data-a="bkgdel">${icon('trash')}<span>Delete</span></button>
      </div>`,
    actions: {
      bkgplay: (btn) => {
        if (playing) { audio.stop(); return; }
        playing = true;
        btn.innerHTML = `${icon('stop', 'sm')}Stop`;
        hearBank(b, p, $('#bkgg .bgrid', sh.el), () => { playing = false; if (btn.isConnected) btn.innerHTML = `${icon('play', 'sm')}Hear it`; });
      },
      bkginto: () => { sh.close(); intoSection([b.text], { title: 'Into a song', ids: [b.id] }); },
      bkgtag: () => { sh.close(); tagSheet(b); },
      bkgtpl: async () => {
        const v = barView(b.cells), shape = v.text ? FP.tpl.fromBar(b.cells, v.cls) : null;
        if (!shape) { toast('This bar has no words to take a shape from'); return; }
        const name = await ask({ title: 'Name this template', value: b.text.split(/\s+/).slice(0, 4).join(' '), ok: 'Save' });
        if (!name) return;
        S.templates.splice(S.templates.filter((x) => x.pin).length, 0, { id: FP.uid(), name, shape, note: b.text, user: true });
        await db.put('kv', { id: 'templates', list: S.templates });
        if (S.settings.sounds) audio.ui('save');
        toast('Saved as a template — under Use on any bar’s template button');
      },
      bkgcopy: async () => { try { await navigator.clipboard.writeText(b.text); toast('Copied'); } catch (e) { toast('Clipboard unavailable'); } },
      bkgedit: async () => {
        sh.close();
        const v = await ask({ title: 'Edit bar', value: b.text });
        if (!v || v === b.text) return;
        b.cells = SH.spreadCells(v, 'even');
        b.text = barView(b.cells).text;
        await saveNow('bars', b);
        rerender();
      },
      bkgdel: async () => {
        sh.close();
        await bankRemove(b.id);
        rerender();
        toast('Bar deleted', { label: 'Undo', fn: async () => { S.bars.push(b); await db.put('bars', b); rerender(); } });
      },
    },
  });
  const draw = () => {
    $('#bkgg', sh.el).innerHTML = bankGrid(b, p, true);
    $$('#bkgp [data-pat]', sh.el).forEach((c) => { const on = p && c.dataset.pat === p.id; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
  };
  $('#bkgp', sh.el).addEventListener('click', (e) => {
    const c = e.target.closest('[data-pat]');
    if (!c) return;
    p = pattern(c.dataset.pat);
    S.settings.bankPat = p.id;
    saveSettings();
    if (playing) audio.stop();
    buzz(6);
    draw();
  });
  sh.onclose = () => { if (playing) audio.stop(); };
  draw();
}
/** A bar typed straight into the bank (no song needed). */
async function bankNew() {
  const v = ((await ask({ title: 'New bar', placeholder: 'A line worth keeping', ok: 'Bank it' })) || '').trim();
  if (!v) return;
  const tw = bankTwin(v);
  if (tw && (await twinAsk(v, tw)) !== 'both') return;
  await bankAdd(SH.spreadCells(v, 'even'), null);
  if (S.settings.sounds) audio.ui('save');
  rerender();
  toast('Banked');
}
GA.bknew = () => bankNew();

function bankItem(b, q = '', pick = null) {
  const used = usedNote(b);
  const sub = [used || (b.fileTitle && `from ${b.fileTitle}`), plural(syl.count(b.text), 'syllable'), ago(b.created)].filter(Boolean).join(' · ');
  const tags = (b.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  // picking several: the row toggles instead of opening its menu
  const grid = S.settings.bankGrids ? bankGrid(b) : ''; // Grids on: each bar's steps under its words
  if (pick) return `<li class="row bk-pk${pick.has(b.id) ? ' on' : ''}" data-pk="${b.id}" aria-pressed="${pick.has(b.id)}"><span class="row-ic">${icon(pick.has(b.id) ? 'check' : 'bank')}</span><div class="row-main"><div class="row-t wrap">${hl(b.text, q)}</div><div class="row-s">${tags}${esc(sub)}</div>${grid}</div></li>`;
  const rc = bankColors().get(b.id);
  return `<li class="row${used ? ' used' : ''}${rc != null ? ' rc' : ''}" data-a="bk" data-id="${b.id}"${rc != null ? ` style="--rc:var(--r${rc})"` : ''}><span class="row-ic">${icon(used ? 'check' : 'bank')}</span><div class="row-main"><div class="row-t wrap">${hl(b.text, q)}</div><div class="row-s">${tags}${esc(sub)}</div>${grid}</div></li>`;
}

// ---------- the bank's views and orders ----------
const BANK_VIEWS = [['list', 'All bars'], ['sound', 'By sound'], ['tag', 'By tag'], ['song', 'By song']];
const BANK_SORTS = [['new', 'Newest'], ['old', 'Oldest'], ['short', 'Shortest'], ['long', 'Longest']];
function bankOrder(list) {
  const k = S.settings.bankSort || 'new', n = (b) => syl.count(b.text);
  const by = { new: (a, b) => (b.created || 0) - (a.created || 0), old: (a, b) => (a.created || 0) - (b.created || 0), short: (a, b) => n(a) - n(b), long: (a, b) => n(b) - n(a) }[k];
  return [...list].sort(by);
}
/** Bars into groups for a view: [{ title, sub, bars, verse }] (verse: a Build verse button). */
function bankGroups(view, hits) {
  if (view === 'sound') {
    return soundGroups(hits).filter((g) => g.bars.length >= 2).map((g) => ({ title: `${g.words.slice(0, 4).join(' · ')}${g.words.length > 4 ? ' …' : ''}`, mono: true, bars: bankOrder(g.bars), verse: true, rc: bankColors().get(g.bars[0].id) }));
  }
  if (view === 'tag') {
    const out = tagsUsed().map((t) => ({ title: t, bars: bankOrder(hits.filter((b) => (b.tags || []).includes(t))), verse: true })).filter((g) => g.bars.length);
    const none = hits.filter((b) => !(b.tags || []).length);
    if (none.length) out.push({ title: 'No tag yet', bars: bankOrder(none) });
    return out;
  }
  // by song: where each bar is now (in a song) — then the ones waiting for one
  const m = new Map();
  for (const b of hits) { const u = bankUses(b)[0]; const k = u ? u.id : ''; if (!m.has(k)) m.set(k, { title: u ? `In ${u.title}` : 'Not in a song yet', bars: [], go: u ? u.id : null, verse: !u }); m.get(k).bars.push(b); }
  return [...m.values()].map((g) => ({ ...g, bars: bankOrder(g.bars) })).sort((a, b) => (a.go ? 1 : 0) - (b.go ? 1 : 0) || b.bars.length - a.bars.length);
}

function BarBank() {
  const nUnused = S.bars.filter(bankUnused).length;
  setTop({ back: '#/', title: 'Bar bank', sub: `${plural(S.bars.length, 'bar')}${S.bars.length ? ` · ${nUnused} unused` : ''}`, right: `<button class="icon-btn" data-a="bknew" aria-label="New bar" title="Type a bar into the bank">${icon('plus')}</button>` });
  if (!BANK_VIEWS.some(([k]) => k === S.bankView)) S.bankView = 'list';
  const sortName = () => BANK_SORTS.find(([k]) => k === (S.settings.bankSort || 'new'))[1];
  view.innerHTML = `<div class="page no-tabs bkp">
    ${S.bars.length
      ? `<label class="search sm">${icon('search')}<input id="bq" type="search" placeholder="Search your bars" autocomplete="off" aria-label="Search your bars"></label>
        <div class="chips scroll bkv" id="bkv">${BANK_VIEWS.map(([k, l]) => `<button class="chip sm${S.bankView === k ? ' on' : ''}" data-view="${k}" aria-pressed="${S.bankView === k}">${k === 'sound' ? icon('rhyme', 'sm') : ''}${l}</button>`).join('')}</div>
        <div class="chips scroll bkv bko"><button class="chip sm" id="bks" aria-label="Order">${icon('flow', 'sm')}<span>${sortName()}</span></button><button class="chip sm${S.settings.bankUnused ? ' on' : ''}" id="bku" aria-pressed="${!!S.settings.bankUnused}">Unused only</button><button class="chip sm${S.settings.bankGrids ? ' on' : ''}" id="bkgr" aria-pressed="${!!S.settings.bankGrids}">${icon('drum', 'sm')}Grids</button><span class="grow"></span><button class="chip sm" id="bksel" aria-pressed="false">Select</button></div>
        ${tagsUsed().length ? `<div class="chips tagf" id="tagf">${tagsUsed().map((t) => `<button class="chip sm" data-tag="${esc(t)}" aria-pressed="false">${esc(t)}</button>`).join('')}</div>` : ''}<p class="src bk-hint">Tap a bar to see its grid, hear it, tag it or put it in a song.</p><div id="bgs"></div><ul class="list" id="bl"></ul>
        <div class="bk-act" id="bkact" hidden><span id="bkn"></span><span class="grow"></span><button class="btn sm" data-a="bkstag">${icon('sparkle', 'sm')}Tag</button><button class="btn sm" data-a="bksverse">${icon('plus', 'sm')}Verse</button><button class="btn sm danger" data-a="bksdel">${icon('trash', 'sm')}Delete</button></div>`
      : `${empty('bank', 'No bars banked yet', 'In a song, tap the bookmark on a bar to move it here (or copy it). After a freewrite, the lines you pick can go here too.')}<div class="bk-new"><button class="btn primary" data-a="bknew">${icon('plus', 'sm')}Type a bar in</button></div>`}
  </div>`;
  const list = $('#bl'), q = $('#bq'), gs = $('#bgs');
  if (!list) return;
  let groups = [], tag = null, pick = null; // pick: the ids picked, while selecting
  const show = () => {
    const s = q.value.trim().toLowerCase();
    const hits = bankOrder(S.bars).filter((b) => (!tag || (b.tags || []).includes(tag)) && (!S.settings.bankUnused || bankUnused(b)) && (!s || `${b.text}\n${b.fileTitle}\n${(b.tags || []).join(' ')}`.toLowerCase().includes(s)));
    if (pick) { $('#bkact').hidden = false; $('#bkn').textContent = `${pick.size} picked`; $$('#bkact .btn').forEach((x) => { x.disabled = !pick.size; }); } else $('#bkact').hidden = true;
    if (S.bankView === 'list') {
      gs.innerHTML = '';
      list.innerHTML = hits.length ? hits.map((b) => bankItem(b, s, pick)).join('') : `<li>${empty('search', 'No matches', 'Try another word.')}</li>`;
      return;
    }
    groups = bankGroups(S.bankView, hits);
    list.innerHTML = '';
    const head = (g, i) => `<div class="sec-h bkg-h"${g.rc != null ? ` style="--rc:var(--r${g.rc})"` : ''}>${g.rc != null ? '<i class="bkg-dot"></i>' : ''}<span class="${g.mono ? 'bkg-w' : 'bkg-t'}">${esc(g.title)}</span> <span class="count">${g.bars.length}</span><span class="grow"></span>${g.go ? `<button class="btn sm" data-go="#/e/${g.go}">${icon('file', 'sm')}Open</button>` : ''}${g.verse && g.bars.length >= 2 && !pick ? `<button class="btn sm" data-a="bkverse" data-g="${i}">${icon('plus', 'sm')}Build verse</button>` : ''}</div>`;
    const alone = S.bankView === 'sound' ? soundGroups(hits).filter((g) => g.bars.length < 2).length : 0;
    gs.innerHTML = (groups.length
      ? groups.map((g, i) => `${head(g, i)}<ul class="list">${g.bars.map((b) => bankItem(b, s, pick)).join('')}</ul>`).join('')
      : S.bankView === 'sound' ? empty('rhyme', 'No rhyming bars yet', 'Bars that end on the same sound group up here. Bank a few more and they’ll pair up.') : empty('search', 'No matches', 'Try another word.'))
      + (alone ? `<p class="msg bkg-n">${plural(alone, 'bar')} with no rhyme partner yet — a freewrite on its sound finds one.</p>` : '');
  };
  VA.bkverse = (el) => { const g = groups[+el.dataset.g]; if (g) buildVerse(g.bars); };
  // ----- picking several: tag them, make a verse of them, or delete them -----
  const picked = () => S.bars.filter((b) => pick && pick.has(b.id));
  const endPick = () => { pick = null; const b = $('#bksel'); b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); b.textContent = 'Select'; show(); };
  $('.bkp').addEventListener('click', (e) => {
    const r = pick && e.target.closest('[data-pk]');
    if (!r) return;
    const id = r.dataset.pk;
    if (pick.has(id)) pick.delete(id); else pick.add(id);
    buzz(6);
    show();
  });
  VA.bkstag = () => bulkTags(picked(), () => { endPick(); rerender(); });
  VA.bksverse = () => { const bs = picked(); if (bs.length) buildVerse(bs); };
  VA.bksdel = async () => {
    const bs = picked();
    if (!bs.length) return;
    for (const b of bs) await bankRemove(b.id);
    pick = null;
    rerender();
    toast(`${plural(bs.length, 'bar')} deleted`, { label: 'Undo', fn: async () => { for (const b of bs) { S.bars.push(b); await db.put('bars', b); } rerender(); } });
  };
  const tf = $('#tagf');
  if (tf) tf.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tag]');
    if (!b) return;
    tag = tag === b.dataset.tag ? null : b.dataset.tag;
    $$('[data-tag]', tf).forEach((x) => { x.classList.toggle('on', x.dataset.tag === tag); x.setAttribute('aria-pressed', String(x.dataset.tag === tag)); });
    show();
  });
  $('#bkv').addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]');
    if (!v) return;
    S.bankView = v.dataset.view;
    $$('[data-view]', $('#bkv')).forEach((x) => { x.classList.toggle('on', x === v); x.setAttribute('aria-pressed', String(x === v)); });
    buzz(6);
    show();
  });
  $('#bks').addEventListener('click', () => {
    const i = BANK_SORTS.findIndex(([k]) => k === (S.settings.bankSort || 'new'));
    S.settings.bankSort = BANK_SORTS[(i + 1) % BANK_SORTS.length][0];
    saveSettings();
    $('#bks span').textContent = sortName();
    buzz(6);
    show();
  });
  $('#bku').addEventListener('click', (e) => {
    S.settings.bankUnused = !S.settings.bankUnused;
    saveSettings();
    e.currentTarget.classList.toggle('on', S.settings.bankUnused);
    e.currentTarget.setAttribute('aria-pressed', String(S.settings.bankUnused));
    buzz(6);
    show();
  });
  $('#bkgr').addEventListener('click', (e) => {
    S.settings.bankGrids = !S.settings.bankGrids;
    saveSettings();
    e.currentTarget.classList.toggle('on', S.settings.bankGrids);
    e.currentTarget.setAttribute('aria-pressed', String(S.settings.bankGrids));
    buzz(6);
    show();
  });
  $('#bksel').addEventListener('click', (e) => {
    if (pick) { endPick(); return; }
    pick = new Set();
    e.currentTarget.classList.add('on');
    e.currentTarget.setAttribute('aria-pressed', 'true');
    e.currentTarget.textContent = 'Cancel';
    show();
  });
  q.addEventListener('input', show);
  show();
}

/** Tags for several bars at once: a tag on all of them, or (on all already) off all of them. */
function bulkTags(bars, after) {
  if (!bars.length) return;
  const all = () => [...new Set([...TAGS, ...tagsUsed()])];
  const on = (t) => bars.every((b) => (b.tags || []).includes(t));
  const sh = sheet({
    title: `Tags · ${plural(bars.length, 'bar')}`,
    html: `<div class="chips" id="btgs"></div><div class="sheet-actions"><button class="btn" data-a="btgnew">${icon('plus', 'sm')}New tag</button><button class="btn primary" data-close>Done</button></div>`,
    actions: {
      btgnew: async () => {
        const v = (await ask({ title: 'New tag', placeholder: 'Flex, story, closer…', ok: 'Add' }) || '').trim();
        if (!v) return;
        await set(v[0].toUpperCase() + v.slice(1), true);
      },
    },
  });
  const box = $('#btgs', sh.el);
  const draw = () => { box.innerHTML = all().map((t) => `<button class="chip sm${on(t) ? ' on' : ''}" data-t="${esc(t)}" aria-pressed="${on(t)}">${esc(t)}</button>`).join(''); };
  async function set(t, yes) {
    for (const b of bars) {
      const has = (b.tags || []).includes(t);
      if (yes && !has) b.tags = [...(b.tags || []), t];
      else if (!yes && has) b.tags = b.tags.filter((x) => x !== t);
      else continue;
      await saveNow('bars', b);
    }
    buzz(6);
    draw();
  }
  box.addEventListener('click', (e) => { const c = e.target.closest('[data-t]'); if (c) set(c.dataset.t, !on(c.dataset.t)); });
  sh.onclose = after;
  draw();
}

/**
 * Bars that rhyme, as a new section of a song: a new one or one of the latest. The editor puts them
 * in — fitted to that song's beat — so they land on its drums.
 */
function buildVerse(bars) {
  const songs = [...S.files].filter((f) => !isFreewrite(f)).sort(byUpd).slice(0, 8);
  const into = async (f) => {
    const name = await ask({ title: 'Name the section', value: 'Verse', ok: 'Add' });
    if (!name) return;
    if (!f) {
      const p = await scratchProject(), now = Date.now();
      f = normFile({ id: FP.uid(), projectId: p.id, folderId: null, title: name, created: now, updated: now, status: 'draft', bpm: S.settings.bpm, beat: { def: patternsSorted()[0]?.id || 'p-boombap', bars: {} } });
      S.files.push(f);
      await saveNow('files', f);
    }
    S.bankIn = { id: f.id, parts: [{ name, ids: bars.map((b) => b.id), add: true }] };
    go(`#/e/${f.id}`);
  };
  sheet({
    title: `Build a verse · ${plural(bars.length, 'bar')}`,
    items: [
      { label: 'New song', icon: 'plus', hint: 'These bars as its first section', onClick: () => into(null) },
      ...songs.map((f) => ({ label: f.title, icon: 'file', hint: `A new section at the end · ${pathOf(f)}`, onClick: () => into(f) })),
    ],
  });
}

// ---------- tags: what kind of bar it is, to find it again once the bank is big ----------
const TAGS = ['Punchline', 'Hook', 'Metaphor', 'Wordplay', 'Multi', 'Intro', 'Outro', 'Storytelling'];
const tagsUsed = () => [...new Set(S.bars.flatMap((b) => b.tags || []))].sort();
function tagSheet(b) {
  const all = () => [...new Set([...TAGS, ...tagsUsed()])];
  const sh = sheet({
    title: 'Tags',
    html: `<div class="chips" id="tgs"></div><div class="sheet-actions"><button class="btn" data-a="tgnew">${icon('plus', 'sm')}New tag</button><button class="btn primary" data-close>Done</button></div>`,
    actions: {
      tgnew: async () => {
        const v = (await ask({ title: 'New tag', placeholder: 'Flex, story, closer…', ok: 'Add' }) || '').trim();
        if (!v) return;
        b.tags = [...new Set([...(b.tags || []), v[0].toUpperCase() + v.slice(1)])];
        await saveNow('bars', b);
        draw();
      },
    },
  });
  const box = $('#tgs', sh.el);
  const draw = () => { box.innerHTML = all().map((t) => `<button class="chip sm${(b.tags || []).includes(t) ? ' on' : ''}" data-t="${esc(t)}" aria-pressed="${(b.tags || []).includes(t)}">${esc(t)}</button>`).join(''); };
  box.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-t]');
    if (!c) return;
    const t = c.dataset.t, has = (b.tags || []).includes(t);
    b.tags = has ? b.tags.filter((x) => x !== t) : [...(b.tags || []), t];
    await saveNow('bars', b);
    buzz(6);
    draw();
  });
  sh.onclose = () => { if (location.hash === '#/b') rerender(); };
  draw();
}

/** A banked bar: tap it for its grid, to hear it, put it in a song, tag it, edit or delete it. */
GA.bk = (el) => { const b = bankBar(el.dataset.id); if (b) bankGridSheet(b); };

/**
 * Pick a banked bar (for the editor's "Insert from bar bank"). With `prev` (the line it follows) and
 * `target` (the song's syllables a bar), the ones that fit come first: rhymes, then the right length.
 * onPick(bar, { fit }) — fit: put it onto this song's beat.
 */
function bankPick(onPick, { prev = '', target = null } = {}) {
  const pw = lastWordOf(prev);
  const sh = sheet({
    title: 'Bar bank',
    html: `<label class="search sm">${icon('search')}<input id="bpq" type="search" placeholder="Search your bars" autocomplete="off" aria-label="Search your bars"></label>
      <div class="chips bkv"><button class="chip sm${S.settings.bankUnused ? ' on' : ''}" id="bpu" aria-pressed="${!!S.settings.bankUnused}">Unused only</button><span class="grow"></span><label class="hv-fit"><input type="checkbox" class="switch" id="bpfit" ${S.settings.bankFit === false ? '' : 'checked'}><span>Fit to the beat</span></label></div>
      <div id="bpl"></div>`,
  });
  const q = $('#bpq', sh.el), list = $('#bpl', sh.el);
  const row = (b, s, why = '') => {
    const used = usedNote(b);
    return `<li class="row${used ? ' used' : ''}" data-pick="${b.id}"><span class="row-ic">${icon(used ? 'check' : 'bank')}</span><div class="row-main"><div class="row-t wrap">${hl(b.text, s)}</div><div class="row-s">${why}${esc([used || (b.fileTitle ? `from ${b.fileTitle}` : ago(b.created)), plural(syl.count(b.text), 'syl')].join(' · '))}</div>${S.settings.bankGrids ? bankGrid(b) : ''}</div></li>`;
  };
  const show = () => {
    const s = q.value.trim().toLowerCase();
    const hits = bankSorted().filter((b) => (!S.settings.bankUnused || bankUnused(b)) && (!s || b.text.toLowerCase().includes(s)));
    if (!hits.length) { list.innerHTML = `<ul class="list"><li>${empty('search', 'No matches', S.settings.bankUnused ? 'Every bar here is in a song already. Turn off Unused only.' : 'Try another word.')}</li></ul>`; return; }
    // what fits here: a rhyme for the line before, or the song's length — up to five, best first
    const fits = (pw || target) && !s ? hits.map((b) => ({ b, ...bankFit(b, pw, target) })).filter((x) => x.m || (target && x.off <= 1)).sort((a, z) => z.score - a.score).slice(0, 5) : [];
    const why = (x) => [x.m === 2 ? `rhymes with “${pw}”` : x.m === 1 ? `slant on “${pw}”` : '', target && x.off <= 1 ? 'your length' : ''].filter(Boolean).map((t) => `<span class="tag fit">${esc(t)}</span>`).join('');
    list.innerHTML = (fits.length ? `<div class="sec-h">Fits here <span class="count">${fits.length}</span></div><ul class="list">${fits.map((x) => row(x.b, s, why(x))).join('')}</ul><div class="sec-h">All bars</div>` : '')
      + `<ul class="list">${hits.map((b) => row(b, s)).join('')}</ul>`;
  };
  q.addEventListener('input', show);
  $('#bpu', sh.el).addEventListener('click', (e) => {
    S.settings.bankUnused = !S.settings.bankUnused;
    saveSettings();
    e.currentTarget.classList.toggle('on', S.settings.bankUnused);
    e.currentTarget.setAttribute('aria-pressed', String(S.settings.bankUnused));
    show();
  });
  $('#bpfit', sh.el).addEventListener('change', (e) => { S.settings.bankFit = e.target.checked; saveSettings(); });
  list.addEventListener('click', (e) => {
    const r = e.target.closest('[data-pick]');
    if (!r) return;
    sh.close();
    onPick(bankBar(r.dataset.pick), { fit: S.settings.bankFit !== false });
  });
  show();
}

// =====================================================================
// THE SONG BRIEF — what a song is about before you write it: the topic, its mood, a hook line and
// key words. The rhymes that fit it come first, the Words panel starts from it, Flow mode prompts
// from it when you stall, and banked bars that use it rank higher.
// =====================================================================
const BRIEF_MOODS = ['Hungry', 'Proud', 'Dark', 'Hurt', 'Grateful', 'Angry', 'Chill', 'Bittersweet', 'Hype', 'Reflective'];
const hasBrief = (f) => !!(f && f.brief && (f.brief.topic || f.brief.hook || f.brief.mood || (f.brief.words || []).length));
/** A brief in one line: About · mood · “hook”. */
const briefLine = (f) => (hasBrief(f) ? [f.brief.topic, f.brief.mood, f.brief.hook ? `“${f.brief.hook}”` : ''].filter(Boolean).join(' · ') || (f.brief.words || []).join(', ') : '');
/** The brief's words (and what its topic brings to mind) as a set — cached per brief. */
let briefMemo = { key: '', set: new Set() };
function briefSet(f) {
  if (!hasBrief(f)) return new Set();
  const key = JSON.stringify(f.brief);
  if (briefMemo.key !== key) briefMemo = { key, set: FP.kit.briefWords(f.brief) };
  return briefMemo.set;
}
/** What the topic brings to mind (online, or the offline themes), kept on the brief so it works offline after. */
async function briefRelated(f) {
  const t = f.brief && f.brief.topic;
  if (!t) { if (f.brief) delete f.brief.rel; return; }
  const seeds = [t, ...t.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3)].slice(0, 3);
  const out = [];
  for (const s of seeds) {
    const r = await words.associate(s);
    r.groups.filter((g) => !/Describing/.test(g.title)).forEach((g) => g.list.slice(0, 12).forEach((x) => { if (!x.word.includes(' ') && !out.includes(x.word)) out.push(x.word); }));
    if (out.length >= 30) break;
  }
  if (f.brief && f.brief.topic === t) { f.brief.rel = out.slice(0, 30); saveSoon('files', f); }
}
/** Edit a song's brief. onDone() after it's saved. */
function briefSheet(f, onDone) {
  const b = f.brief || {};
  let mood = b.mood || '';
  const sh = sheet({
    title: 'Song brief',
    html: `<p class="msg">What it’s about before you write it. The rhymes that fit it come first, and Flow mode prompts from it when you stall.</p>
      <label class="fld"><span>About</span><input class="field" id="brt" value="${esc(b.topic || '')}" placeholder="Leaving my hometown, a night that changed things…" autocomplete="off" enterkeyhint="next"></label>
      <div class="fld"><span>Mood</span><div class="chips" id="brm">${BRIEF_MOODS.map((m) => `<button type="button" class="chip sm${m === mood ? ' on' : ''}" data-m="${m}" aria-pressed="${m === mood}">${m}</button>`).join('')}</div></div>
      <label class="fld"><span>Hook line</span><input class="field" id="brh" value="${esc(b.hook || '')}" placeholder="The line it all comes back to" autocomplete="off" enterkeyhint="next"></label>
      <label class="fld"><span>Key words</span><input class="field" id="brw" value="${esc((b.words || []).join(', '))}" placeholder="highway, Mama, receipts" autocomplete="off" enterkeyhint="done"></label>
      <div class="sheet-actions">${hasBrief(f) ? '<button type="button" class="btn" data-a="brclr">Clear</button>' : '<button type="button" class="btn" data-close>Cancel</button>'}<button type="button" class="btn primary" data-a="brsave">Save</button></div>`,
    actions: {
      brclr: () => { delete f.brief; saveSoon('files', f); sh.close(); toast('Brief cleared'); if (onDone) onDone(); },
      brsave: () => {
        const v = (id) => $(id, sh.el).value.trim();
        const topicWas = b.topic;
        f.brief = { topic: v('#brt'), mood, hook: v('#brh'), words: v('#brw').split(/\s*,\s*/).map((x) => x.trim()).filter(Boolean).slice(0, 20) };
        if (b.rel && topicWas === f.brief.topic) f.brief.rel = b.rel;
        if (!hasBrief(f)) delete f.brief;
        saveSoon('files', f);
        sh.close();
        toast(hasBrief(f) ? 'Brief saved — rhymes on it come first' : 'Brief cleared');
        if (hasBrief(f) && !f.brief.rel) briefRelated(f).catch(() => {});
        if (onDone) onDone();
      },
    },
  });
  $('#brm', sh.el).addEventListener('click', (e) => {
    const c = e.target.closest('[data-m]');
    if (!c) return;
    mood = mood === c.dataset.m ? '' : c.dataset.m;
    $$('#brm [data-m]', sh.el).forEach((x) => { x.classList.toggle('on', x.dataset.m === mood); x.setAttribute('aria-pressed', String(x.dataset.m === mood)); });
  });
  setTimeout(() => { const t = $('#brt', sh.el); if (t && !b.topic) t.focus(); }, 60);
}

// =====================================================================
// FREEWRITES — every one in the Freewrites folder on the home screen, named by when you wrote it.
// =====================================================================
const fwProject = () => S.projects.find((p) => p.kind === 'freewrites');
const isFreewrite = (f) => { const p = proj(f.projectId); return !!p && p.kind === 'freewrites'; };
async function ensureFwProject() {
  let p = fwProject();
  if (!p) {
    p = { id: FP.uid(), name: 'Freewrites', kind: 'freewrites', created: Date.now(), updated: Date.now() };
    S.projects.push(p);
    await db.put('projects', p);
  }
  return p;
}
async function scratchProject() {
  // where new songs go: a plain project called Songs (it was "Scratchpad"; boot renames that one)
  let p = S.projects.find((x) => x.kind === 'songs');
  if (!p) {
    p = { id: FP.uid(), name: 'Songs', kind: 'songs', created: Date.now(), updated: Date.now() };
    S.projects.push(p);
    await db.put('projects', p);
  }
  return p;
}
const fwTitle = (d = new Date()) => `Freewrite · ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;

/** A new freewrite: into the Freewrites folder, straight into Flow mode. */
async function newFreewrite({ pat = null, track = null, bpm = null } = {}) {
  const p = await ensureFwProject(), now = Date.now();
  const f = normFile({ id: FP.uid(), projectId: p.id, folderId: null, title: fwTitle(), created: now, updated: now, status: 'idea', bpm: bpm || S.settings.bpm, beat: { def: pat || patternsSorted()[0]?.id || 'p-boombap', bars: {} } });
  if (track) f.track = { id: track, drums: false };
  S.files.push(f);
  await db.put('files', f);
  S.flowNext = true;
  go(`#/e/${f.id}`);
}

const writtenBars = (f) => f.sheet.filter((r) => r.type === 'bar' && r.cells.some((c) => c.trim())).length;
function fwRow(f) {
  const fw = f.fw || {}, mins = Math.round((fw.secs || 0) / 60);
  const sub = [plural(writtenBars(f), 'bar'), mins ? `${mins} min` : '', firstLine(f) || 'Empty'].filter(Boolean).join(' · ');
  return `<li class="row" data-go="#/e/${f.id}"><span class="row-ic accent">${icon('pen')}</span><div class="row-main"><div class="row-t">${esc(f.title)}</div><div class="row-s">${esc(sub)}</div></div><button class="icon-btn" data-a="more-file" data-id="${f.id}" aria-label="Options for ${esc(f.title)}">${icon('more')}</button></li>`;
}

function Freewrites(p) {
  setTop({
    back: '#/', title: p.name, sub: 'Write without stopping',
    onTitle: async () => { const v = await ask({ title: 'Rename folder', value: p.name }); if (v) { p.name = v; await saveNow('projects', p); rerender(); } },
  });
  const fis = S.files.filter((f) => f.projectId === p.id).sort((a, b) => (b.created || 0) - (a.created || 0));
  view.innerHTML = `<div class="page no-tabs">
    ${fis.length
      ? `<div class="sec-h">Freewrites <span class="count">${fis.length}</span></div><ul class="list">${fis.map(fwRow).join('')}</ul>`
      : empty('pen', 'No freewrites yet', 'Pick a goal, start the beat, and write without stopping. Every freewrite lands here.', [['Start a freewrite', 'fwnew', true]])}
  </div>
  <button class="fab" data-a="fwgo" aria-label="New freewrite">${icon('plus')}</button>`;
  VA.fwnew = freewriteSetup;
}

/** The home screen's way into freewrites and the bank. */
function writingRows() {
  const p = fwProject(), fws = p ? S.files.filter((f) => f.projectId === p.id) : [];
  const lastFw = fws.reduce((a, f) => Math.max(a, f.created || 0), 0);
  return `<ul class="list">
    <li class="row" data-a="fwopen"><span class="row-ic accent">${icon('pen')}</span><div class="row-main"><div class="row-t">${esc(p ? p.name : 'Freewrites')}</div><div class="row-s">${fws.length ? `${plural(fws.length, 'freewrite')} · last ${ago(lastFw)}` : 'Write without stopping over a beat'}</div></div></li>
    <li class="row" data-go="#/beats"><span class="row-ic">${icon('drum')}</span><div class="row-main"><div class="row-t">Beats</div><div class="row-s">${S.beatN ? `${plural(S.beatN, 'beat')} · tempo, key, drums and sections read` : 'Your beat library — tempo, key and drums read for you'}</div></div></li>
    <li class="row" data-go="#/b"><span class="row-ic">${icon('bank')}</span><div class="row-main"><div class="row-t">Bar bank</div><div class="row-s">${S.bars.length ? `${plural(S.bars.length, 'bar')} saved` : 'Bars you move out of songs, kept for later'}</div></div></li>
    <li class="row" data-go="#/stats"><span class="row-ic">${icon('sparkle')}</span><div class="row-main"><div class="row-t">Stats</div><div class="row-s">Bars a week, songs finished, your pace and streaks</div></div></li>
  </ul>`;
}
GA.fwopen = async () => go(`#/p/${(await ensureFwProject()).id}`);

// =====================================================================
// SEARCH — everything: songs, freewrites, the bar bank, templates, beats, projects and folders, by
// words; or lines (songs, freewrites, the bank) by the sound they end on.
// =====================================================================
/** Open a song at a line: the editor scrolls to it and flashes it. */
GA.hit = (el) => {
  S.jump = { id: el.dataset.id, r: +el.dataset.r };
  go(`#/e/${el.dataset.id}`);
};

function hitRow(f, s) {
  const lines = f.text.split('\n'), r = lines.findIndex((l) => l.toLowerCase().includes(s));
  const sub = r >= 0 ? snippet(f, s) : esc(pathOf(f));
  return `<li class="row" data-a="hit" data-id="${f.id}" data-r="${r}"><span class="row-ic accent">${icon(isFreewrite(f) ? 'pen' : 'file')}</span><div class="row-main"><div class="row-t">${hl(f.title, s)}</div><div class="row-s">${sub}</div></div></li>`;
}

function searchWords(q) {
  const s = q.toLowerCase();
  const hits = S.files.filter((f) => `${f.title}\n${f.text}`.toLowerCase().includes(s)).sort(byUpd);
  const songs = hits.filter((f) => !isFreewrite(f)), fws = hits.filter(isFreewrite);
  const bars = bankSorted().filter((b) => `${b.text}\n${(b.tags || []).join(' ')}`.toLowerCase().includes(s));
  const tpls = S.templates.filter((t) => `${t.name}\n${t.note || ''}`.toLowerCase().includes(s));
  const beats = (beatsCache || []).filter((b) => `${b.name}\n${beatSub(b)}\n${(b.tags || []).join(' ')}`.toLowerCase().includes(s));
  const places = [...S.projects.filter((p) => p.name.toLowerCase().includes(s)).map((p) => ['p', p]), ...S.folders.filter((fo) => fo.name.toLowerCase().includes(s)).map((fo) => ['f', fo])];
  const sec = (title, list, row) => (list.length ? `<div class="sec-h">${title} <span class="count">${list.length}</span></div><ul class="list">${list.slice(0, 40).map(row).join('')}</ul>` : '');
  return (sec('Songs', songs, (f) => hitRow(f, s)) + sec('Freewrites', fws, (f) => hitRow(f, s)) + sec('Bar bank', bars, (b) => bankItem(b, s))
    + sec('Templates', tpls, (t) => `<li class="row" data-a="tplhit" data-id="${esc(t.id)}"><span class="row-ic">${icon('tpl')}</span><div class="row-main"><div class="row-t">${hl(t.name, s)}</div><div class="row-s">${esc(tplUseNote(t))}</div></div></li>`)
    + sec('Beats', beats, (b) => `<li class="row" data-a="beathit" data-id="${esc(b.id)}"><span class="row-ic">${icon('drum')}</span><div class="row-main"><div class="row-t">${hl(b.name, s)}</div><div class="row-s">${esc(beatSub(b))}</div></div></li>`)
    + sec('Projects and folders', places, ([k, x]) => (k === 'p' ? projRow(x) : folderRow(x))))
    || empty('search', 'No matches', 'Try another word, or search by rhyme.');
}
/** Where a template is used: "On 12 bars in 3 songs". */
function tplUsage(t) {
  const shapes = new Set(t.shapes || [t.shape]), songs = [];
  let bars = 0;
  for (const f of S.files) {
    const n = (f.sheet || []).filter((r) => r.type === 'bar' && r.shape && shapes.has(r.shape)).length;
    if (n) { bars += n; songs.push(f); }
  }
  return { bars, songs };
}
const tplUseNote = (t) => { const u = tplUsage(t); return u.bars ? `Template · on ${plural(u.bars, 'bar')} in ${plural(u.songs.length, 'song')}` : `Template · ${(t.shapes || [t.shape]).length > 1 ? `${(t.shapes || []).length} bars · ` : ''}not on any bars yet`; };
/** A template from search: its shape, and the songs it's on. */
GA.tplhit = (el) => {
  const t = S.templates.find((x) => x.id === el.dataset.id);
  if (!t) return;
  const u = tplUsage(t);
  sheet({
    title: t.name,
    html: `${(t.shapes || [t.shape]).map((x) => `<p class="tpl-shape">${esc(FP.tpl.pretty(x))}</p>`).join('')}${t.note ? `<p class="msg">${esc(t.note)}</p>` : ''}
      <p class="src">Use it from any bar’s template button.</p>
      ${u.songs.length ? `<div class="sec-h">On ${plural(u.bars, 'bar')} in</div><ul class="list">${u.songs.map((f) => fileRow(f)).join('')}</ul>` : ''}`,
  });
};
GA.beathit = async (el) => { await loadBeats(); const b = beatsCache.find((x) => x.id === el.dataset.id); if (b) beatMenu(b, () => {}); };

/** Every line (in songs, freewrites and the bank) that ends on a rhyme for q's last word: perfect first, then slant. */
function searchRhymes(q) {
  const w = lastWordOf(q.replace(/^-+/, ''));
  const k = w && syl.rhymeKey(w), v = w && syl.vowelKey(w);
  if (!k) return empty('rhyme', 'Type a word', 'Lines that end on a rhyme for it show here, like “pressure” → measure, treasure.');
  const out = [];
  const exact = k.startsWith('P:'), ok = syl.offlineKey(w);
  const test = (line) => {
    const lw = lastWordOf(line);
    if (!lw) return 0;
    const lk = syl.rhymeKey(lw);
    if (lk === k) return 2;
    // one has its dictionary sound and the other doesn't yet: compare both by spelling
    if (exact !== lk.startsWith('P:')) return syl.offlineKey(lw) === ok ? 2 : 0;
    return v && syl.vowelKey(lw) === v ? 1 : 0;
  };
  for (const f of S.files) {
    f.text.split('\n').forEach((l, r) => {
      if (!isBar(l)) return;
      const m = test(l);
      if (m) out.push({ m, line: l.trim(), f, r, t: f.updated || 0 });
    });
  }
  for (const b of S.bars) { const m = test(b.text); if (m) out.push({ m, line: b.text, b, t: b.created || 0 }); }
  // exact sounds from the online dictionary for the words compared: when they arrive, the search redoes itself
  if (!S.cur && syl.online) {
    const ends = new Set([w]);
    for (const f of S.files) for (const l of f.text.split('\n')) { if (ends.size >= 400) break; if (isBar(l)) ends.add(lastWordOf(l)); }
    for (const b of S.bars) if (ends.size < 400) ends.add(lastWordOf(b.text));
    S.searchWords = [...ends].join(' ');
    syl.lookup(ends);
  }
  if (!out.length) return empty('rhyme', `Nothing rhymes with “${w}” yet`, 'Lines you write that end on its sound will show here.');
  out.sort((a, b) => b.m - a.m || b.t - a.t);
  const mark = (line) => { const lw = lastWordOf(line), i = line.lastIndexOf(lw); return `${esc(line.slice(0, i))}<mark>${esc(lw)}</mark>${esc(line.slice(i + lw.length))}`; };
  const rows = out.slice(0, 60).map((h) => (h.b
    ? `<li class="row" data-a="bk" data-id="${h.b.id}"><span class="row-ic">${icon('bank')}</span><div class="row-main"><div class="row-t wrap">${mark(h.line)}</div><div class="row-s">Bar bank · ${h.m === 2 ? 'rhyme' : 'slant'}</div></div></li>`
    : `<li class="row" data-a="hit" data-id="${h.f.id}" data-r="${h.r}"><span class="row-ic accent">${icon(isFreewrite(h.f) ? 'pen' : 'file')}</span><div class="row-main"><div class="row-t wrap">${mark(h.line)}</div><div class="row-s">${esc(h.f.title)} · ${h.m === 2 ? 'rhyme' : 'slant'}</div></div></li>`)).join('');
  return `<div class="sec-h">Lines ending on “${esc(w)}” <span class="count">${out.length}</span></div><ul class="list">${rows}</ul>`;
}

/** Wire a search box (and its Words / Rhymes switch) to a results area; `onActive(bool)` while there's a query. */
function wireSearch(q, modeEl, res, onActive) {
  let mode = 'words', t = 0;
  const run = () => {
    const s = q.value.trim();
    if (s && !beatsCache) loadBeats().then(() => { if (q.isConnected && q.value.trim()) run(); }).catch(() => {}); // beats join in once read
    onActive(!!s);
    modeEl.hidden = !s;
    res.innerHTML = !s ? '' : mode === 'rhyme' ? searchRhymes(s) : searchWords(s);
    // rhymes for words the dictionary hasn't sent yet: redone when they arrive
    S.lex = s && mode === 'rhyme' ? run : null;
  };
  q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 120); });
  modeEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    mode = b.dataset.m;
    $$('[data-m]', modeEl).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    run();
  });
}

// =====================================================================
// THE FREEWRITE SETUP — the beat (your imported ones first), the tempo and the goal, then go.
// It remembers the last choice, so most days it's one tap on Start.
// =====================================================================
const FW_GOALS = [['No goal', 0], ['16 bars', 1], ['32 bars', 2], ['10 min', 3], ['Today’s 100', 4]];
async function freewriteSetup() {
  const beats = (await db.all('beats')).sort((a, b) => (b.created || 0) - (a.created || 0));
  const pats = patternsSorted().filter((p) => p.id !== 'p-blank');
  const last = S.settings.fwSetup || {};
  let pick = (last.track && beats.some((b) => b.id === last.track)) ? { track: last.track } : { pat: pattern(last.pat) ? last.pat : (pats[0] || {}).id };
  let bpm = last.bpm || S.settings.bpm || 90;
  let goal = clamp(S.settings.flowGoal ?? 1, 0, 4);
  const beatOf = (id) => beats.find((b) => b.id === id);
  const sh = sheet({
    title: 'Freewrite',
    cls: 'fwset',
    html: `<div class="sec-h">Beat</div>
      <div class="chips" id="fwb">${beats.length > 1 ? `<button class="chip sm" data-a="fwrand" title="Any of your beats — the unused ones more likely">${icon('loop', 'sm')}Random beat</button>` : ''}${beats.map((b) => `<button class="chip sm" data-track="${b.id}">${icon('rhyme', 'sm')}${esc(b.name)} <small>${b.bpm}</small></button>`).join('')}${pats.map((p) => `<button class="chip sm" data-pat="${p.id}">${icon('drum', 'sm')}${esc(p.name)}</button>`).join('')}</div>
      <div class="set-row" id="fwt"><div><div class="lbl">Tempo</div><div class="sub" id="fwts"></div></div><div class="bpm"><button class="icon-btn" data-a="fwdn" aria-label="Slower">${icon('minus')}</button><span class="bpm-v"><b id="fwbpm"></b><span>BPM</span></span><button class="icon-btn" data-a="fwup" aria-label="Faster">${icon('plus')}</button></div></div>
      <div class="sec-h">Goal</div>
      <div class="chips" id="fwg">${FW_GOALS.map(([l, i]) => `<button class="chip sm" data-g="${i}">${esc(i === 4 ? `Today’s ${repTarget()}` : l)}</button>`).join('')}</div>
      <button class="btn primary block fw-go" data-a="fwstart">${icon('pen', 'sm')}Start freewriting</button>`,
    actions: {
      fwrand: () => { const b = randomBeat(beats.filter((x) => x.id !== pick.track)); if (b) { pick = { track: b.id }; draw(); toast(`${b.name} · ${b.bpm} BPM`); } },
      fwdn: () => { bpm = clamp(bpm - 1, 50, 200); draw(); },
      fwup: () => { bpm = clamp(bpm + 1, 50, 200); draw(); },
      fwstart: async () => {
        S.settings.fwSetup = { ...pick, bpm };
        S.settings.flowGoal = goal;
        saveSettings();
        sh.close();
        const b = pick.track && beatOf(pick.track);
        await newFreewrite({ pat: pick.pat || null, track: pick.track || null, bpm: b ? b.bpm : bpm });
      },
    },
  });
  const el = sh.el;
  function draw() {
    $$('#fwb [data-track], #fwb [data-pat]', el).forEach((c) => { const on = c.dataset.track ? c.dataset.track === pick.track : c.dataset.pat === pick.pat; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    $$('#fwg [data-g]', el).forEach((c) => { const on = +c.dataset.g === goal; c.classList.toggle('on', on); c.setAttribute('aria-pressed', String(on)); });
    const b = pick.track && beatOf(pick.track);
    $('#fwbpm', el).textContent = b ? b.bpm : bpm;
    $('#fwts', el).textContent = b ? 'Your beat’s own tempo' : 'For the drum pattern';
    $$('#fwt .icon-btn', el).forEach((x) => { x.disabled = !!b; });
  }
  el.addEventListener('click', (e) => {
    const c = e.target.closest('[data-track], [data-pat], [data-g]');
    if (!c) return;
    if (c.dataset.g != null) goal = +c.dataset.g;
    else if (c.dataset.track) pick = { track: c.dataset.track };
    else { pick = { pat: c.dataset.pat }; const p = pattern(c.dataset.pat); if (p && p.bpm) bpm = p.bpm; }
    buzz(6);
    draw();
  });
  draw();
}
GA.fwgo = () => freewriteSetup();

// =====================================================================
// CONTINUE — back into the last song you had open, at the bar you were on.
// =====================================================================
function contCard() {
  const l = S.settings.lastSong, f = l && file(l.id);
  if (!f) return '';
  const n = l.r != null && f.sheet[l.r] ? f.sheet.slice(0, l.r + 1).filter((x) => x.type === 'bar').length : 0;
  return `<button class="cont" data-a="cont" aria-label="Continue ${esc(f.title)}"><span class="cont-ic">${icon('play')}</span><span class="cont-m"><b>Continue</b><span>${esc(f.title)}${n ? ` · bar ${n}` : ''}</span></span></button>${contNext(f)}`;
}
/**
 * Today: this week's two songs, each with its next step; Continue, when the last song you had open
 * isn't one of them (or was a freewrite); and the rule of 100, if it's on the home screen.
 */
function todayCard() {
  const l = S.settings.lastSong, lf = l && file(l.id);
  const c = lf && !(inWeek(lf) && statusOf(lf) !== 'done') ? contCard() : '', r = repsCard();
  return weekCard() + (c || r ? `<section class="today" aria-label="Today">${c}${r}</section>` : '');
}
/** Under Continue, the song's next step, one tap away (a section to write: from the bank too). */
function contNext(f) {
  if (isFreewrite(f) || statusOf(f) === 'done') return '';
  const s = stageNext(f);
  if (!s) return '';
  return `<div class="cont-next"><span class="grow">Next: <b>${esc(s.label)}</b> · ${esc(s.hint)}</span>
    ${s.write && s.at != null && S.bars.length ? `<button class="btn sm" data-a="cfill" data-id="${f.id}" data-at="${s.at}">${icon('bank', 'sm')}Fill…</button>` : ''}
    <button class="btn sm primary" data-a="snext" data-id="${f.id}">${esc(s.verb)}</button></div>`;
}
GA.cfill = (el) => { const f = file(el.dataset.id); if (f) openTo(f, { act: 'fill', at: +el.dataset.at }); };
GA.cont = () => {
  const l = S.settings.lastSong, f = l && file(l.id);
  if (!f) return;
  if (l.r != null && f.sheet[l.r] && f.sheet[l.r].type === 'bar') { S.cell[f.id] = { r: l.r, k: 0 }; S.jump = { id: f.id, r: l.r }; }
  go(`#/e/${f.id}`);
};

// =====================================================================
// SONG STATUS — Idea → Draft → Done, on the rows and as a filter on the home screen.
// =====================================================================
// Not set by hand: a freewrite is an idea, a song is a draft, and it's done when its steps are —
// every section written and the lyrics exported (songs marked Done before then stay done).
const STATUSES = [['idea', 'Idea', 'Just started, or a freewrite'], ['draft', 'Draft', 'Being written and shaped'], ['done', 'Done', 'Every section written, and exported']];
const statusOf = (f) => (isFreewrite(f) ? 'idea' : f.status === 'done' || songDone(f) ? 'done' : f.status === 'idea' ? 'idea' : 'draft');
const statusPill = (f) => { const s = statusOf(f); return `<span class="stp st-${s}">${STATUSES.find((x) => x[0] === s)[1]}</span>`; };

// =====================================================================
// THE WEEK — on Sundays (and Mondays, if you missed it): what the last 7 days added up to.
// =====================================================================
/** 2 if a and b rhyme, 1 if they're a slant (same vowel), 0 if not — or if they're one word ("night" / "tonight"). */
function rhymeMatch(a, b) {
  const ca = syl.clean(a || '').replace(/'/g, ''), cb = syl.clean(b || '').replace(/'/g, '');
  if (!ca || !cb || ca.endsWith(cb) || cb.endsWith(ca)) return 0;
  const ka = syl.rhymeKey(ca), kb = syl.rhymeKey(cb);
  if (!ka || !kb) return 0;
  if (ka === kb) return 2;
  // one has its dictionary sound and the other doesn't yet: compare both by spelling
  if (ka.startsWith('P:') !== kb.startsWith('P:')) return syl.offlineKey(ca) === syl.offlineKey(cb) ? 2 : 0;
  const va = syl.vowelKey(ca), vb = syl.vowelKey(cb);
  return va.length > 2 && va === vb ? 1 : 0;
}
const STOP = new Set('the a an and or but to of in on at for with my me i im i’m you your it its is are was be been this that they them we our so up down out from as by just like get got all no not yeah do dont don’t can cause what when how who why'.split(' '));
const weekKey = () => { const d = new Date(); d.setDate(d.getDate() - d.getDay()); return dayKey(d); };
function weekData() {
  const today = dayKey(), days = range(7).map((i) => addDays(today, i - 6)).map((k) => ({ k, n: barsOn(k) }));
  const total = days.reduce((a, d) => a + d.n, 0), best = days.reduce((a, d) => (d.n > a.n ? d : a), days[0]);
  const since = dayOf(days[0].k).getTime(), files = S.files.filter((f) => (f.updated || 0) >= since);
  // most-used words in what you worked on this week (not the little ones)
  const counts = new Map();
  for (const f of files) for (const w of (f.text.toLowerCase().match(/[a-z'’]+/g) || [])) if (w.length > 2 && !STOP.has(w)) counts.set(w, (counts.get(w) || 0) + 1);
  const words = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 6);
  // lines with the most rhymes: words that rhyme with another word in the line or the lines either side
  const lines = [];
  for (const f of files) {
    const ls = f.text.split('\n');
    const keys = ls.map((l) => (isBar(l) ? (l.match(/[A-Za-z'’]+/g) || []).filter((w) => w.length > 2 && !STOP.has(w.toLowerCase())).map((w) => [syl.clean(w), syl.rhymeKey(w)]) : []));
    ls.forEach((l, i) => {
      if (!isBar(l)) return;
      const near = [...(keys[i - 1] || []), ...keys[i], ...(keys[i + 1] || [])];
      const score = keys[i].filter(([w, k]) => k && near.some(([w2, k2]) => k2 === k && w2 !== w)).length;
      if (score >= 2) lines.push({ text: l.trim(), score, f, r: i });
    });
  }
  lines.sort((a, b) => b.score - a.score);
  return { days, total, best, hit: days.filter((d) => d.n >= repTarget()).length, words, lines: lines.slice(0, 3) };
}
function recapCard() {
  const d = new Date().getDay();
  if ((d !== 0 && d !== 1) || S.settings.recapSeen === weekKey()) return '';
  const w = weekData();
  if (!w.total) return '';
  return `<div class="notice recap">${icon('sparkle')}<div class="grow"><b>Your week</b><span>${w.total.toLocaleString()} bars · best day ${dayOf(w.best.k).toLocaleDateString(undefined, { weekday: 'long' })}</span></div><button class="btn primary" data-a="recap">See it</button><button class="icon-btn muted" data-a="norecap" aria-label="Not now">${icon('x')}</button></div>`;
}
function recapSheet() {
  const w = weekData(), max = Math.max(1, ...w.days.map((d) => d.n)), t = repTarget();
  S.settings.recapSeen = weekKey();
  saveSettings();
  sheet({
    title: 'Your week',
    html: `<p class="recap-big"><b>${w.total.toLocaleString()}</b> bars in the last 7 days · ${plural(w.hit, 'day')} at ${t}</p>
      <div class="wk" aria-hidden="true">${w.days.map((d) => `<div class="wk-d${d.n >= t ? ' met' : ''}"><i style="height:${Math.round((d.n / max) * 100)}%"></i><span>${dayOf(d.k).toLocaleDateString(undefined, { weekday: 'narrow' })}</span></div>`).join('')}</div>
      <p class="src">Best day: ${dayOf(w.best.k).toLocaleDateString(undefined, { weekday: 'long' })}, ${plural(w.best.n, 'bar')}.</p>
      ${weekDone().length ? `<p class="recap-big"><b>${weekDone().length} / ${WEEK_GOAL}</b> songs done this week</p>` : ''}
      ${weekDemos().length ? `<div class="sec-h">Your songs</div><ul class="list">${weekDemos().map((d) => `<li class="row" data-go="#/e/${d.f.id}"><span class="row-ic accent">${icon('flow')}</span><div class="row-main"><div class="row-t">${esc(d.f.title)}</div><div class="row-s">${d.now} of ${d.all} bars · up ${d.gain} this week</div></div><span class="reps-bar wk-dm"><i style="width:${Math.round((d.now / Math.max(1, d.all)) * 100)}%"></i></span></li>`).join('')}</ul>` : ''}
      ${w.words.length ? `<div class="sec-h">Words you leaned on</div><div class="chips">${w.words.map(([x, n]) => `<span class="chip sm">${esc(x)}<sup>${n}</sup></span>`).join('')}</div>` : ''}
      ${w.lines.length ? `<div class="sec-h">Lines with the most rhymes</div><ul class="list">${w.lines.map((l) => `<li class="row" data-a="hit" data-id="${l.f.id}" data-r="${l.r}"><span class="row-ic accent">${icon('rhyme')}</span><div class="row-main"><div class="row-t wrap">${esc(l.text)}</div><div class="row-s">${esc(l.f.title)} · ${plural(l.score, 'rhyming word')}</div></div></li>`).join('')}</ul>` : ''}`,
  });
}
GA.recap = () => { recapSheet(); const c = $('.recap'); if (c) c.remove(); };
GA.norecap = () => { S.settings.recapSeen = weekKey(); saveSettings(); const c = $('.recap'); if (c) c.remove(); };
