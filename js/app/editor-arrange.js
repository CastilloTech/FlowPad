/* LosSoulx FlowPad — the editor's bar moving: drag a bar by its handle, Alt+↑/↓, and the Rearrange sheet (sections and bars in one list). Editor() hands it the open song as `ed`.
 */
'use strict';

function editorArrange(ed) {
  const { rows, box, gs, undo, activate, drag, lastStep, sound, blkEl, commit, dockTop, dragEnd, isBarRow, rowOf } = ed;
  // ----- drag a bar by its ≡: drop it between any two bars, in any section (one Undo) -----
  // Made to be steady, not twitchy: a touch lifts the bar after a short hold (a mouse after a
  // small move), the drop line only jumps to a new gap once you're clearly nearer it, and the page
  // scrolls gently near the edges — faster the further in you push.
  const BD_HOLD = 180, BD_MOVE = 10, BD_STICK = 14, BD_EDGE = 70, BD_MAXV = 7;
  const bd = { row: null, el: null, ghost: null, mark: null, sy: 0, y: 0, dy: 0, on: false, slot: null, raf: 0, frame: 0, t0: 0, touch: false, hold: 0 };
  box.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('.bgrip');
    if (!g || e.button > 0) return;
    e.preventDefault();
    const el = g.closest('.blk.bar');
    Object.assign(bd, { row: rows[rowOf(el)], el, sy: e.clientY, y: e.clientY, on: false, slot: null, t0: performance.now(), touch: e.pointerType !== 'mouse' });
    // touch: hold still a moment and it lifts (with a buzz), ready to move
    clearTimeout(bd.hold);
    if (bd.touch) { el.classList.add('bhold'); bd.hold = setTimeout(() => { if (bd.row && !bd.on) { el.classList.remove('bhold'); bdStart(); bdPlace(); } }, BD_HOLD); }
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
    let best = null, keep = null;
    for (const s of barSlots()) {
      if (!best || Math.abs(s.y - bd.y) < Math.abs(best.y - bd.y)) best = s;
      if (bd.slot && s.ref === bd.slot.ref && s.before === bd.slot.before) keep = s;
    }
    // stay on the gap it's showing until another is clearly nearer
    if (keep && best !== keep && Math.abs(keep.y - bd.y) - Math.abs(best.y - bd.y) < BD_STICK) best = keep;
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
    const top = (gs.getBoundingClientRect().top > 0 ? gs.getBoundingClientRect().top : 100) + BD_EDGE, bot = dockTop() - BD_EDGE;
    const v = bd.y < top ? -(top - bd.y) : bd.y > bot ? bd.y - bot : 0;
    if (!v) return;
    // eased: a crawl at the edge of the zone, up to BD_MAXV px a frame deep in it
    const d = Math.min(1, Math.abs(v) / BD_EDGE);
    window.scrollBy(0, Math.sign(v) * Math.max(1, Math.round(BD_MAXV * d * d)));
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
    if (!bd.on) {
      if (Math.abs(bd.y - bd.sy) < BD_MOVE) return;
      if (bd.touch && performance.now() - bd.t0 < BD_HOLD) return; // touch: it lifts once the hold is up
      bdStart();
    }
    e.preventDefault();
    if (!bd.frame) bd.frame = requestAnimationFrame(bdPlace);
    if (!bd.raf) bd.raf = requestAnimationFrame(bdScroll);
  };
  const onBarDragUp = (e) => {
    if (!bd.row) return;
    const { row, on } = bd;
    bd.row = null;
    clearTimeout(bd.hold);
    if (bd.el) bd.el.classList.remove('bhold');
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
    const at = ed.cur ? rows[ed.cur.r] : null, k = ed.cur ? ed.cur.k : 0;
    rows.splice(0, rows.length, ...next);
    const m = moved && moved.type === 'bar' ? rows.indexOf(moved) : -1;
    ed.cur = m >= 0 ? { r: m, k: 0 } : null;
    ed.nowLine = -1;
    commit();
    ed.cur = null;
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
    const row = rows[r], k = ed.cur ? ed.cur.k : 0;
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
  VA.rearrange = () => rearrange(ed.cur ? rows[ed.cur.r] : null);
  /** The song is closing: the listeners on the page go, and a bar still in the air with them. */
  function dispose() {
    document.removeEventListener('pointermove', onBarDragMove);
    document.removeEventListener('pointerup', onBarDragUp);
    document.removeEventListener('pointercancel', onBarDragUp);
    document.removeEventListener('keydown', onBarKey);
    if (bd.ghost) { bd.ghost.remove(); bd.mark.remove(); document.body.classList.remove('bar-dragging'); }
  }
  return { nudgeBar, rearrange, dispose };
}
