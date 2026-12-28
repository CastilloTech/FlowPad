/* LosSoulx FlowPad — the editor's templates: a bar's stress shape to write into — save it, use it
 * over 1–4 bars, rhyme first, build the bar a beat at a time by shape. Editor() hands it the open song as `ed`.
 */
'use strict';

function editorTemplates(ed) {
  const { f, rows, commit, paintAll, updateStrip, undo, activate, hearBar, lastFilled, lastStep, ord, sound } = ed;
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
      if (ed.cur && ed.cur.r >= at) ed.cur.r++;
      if (ed.nowLine >= at) ed.nowLine++;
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

  /** A template's bars: one shape, or 2–4 of them in a row. */
  const shapesOf = (t) => t.shapes || [t.shape];
  /** Row i's shape: what's written on it, else the template it has. */
  const shapeAt = (i) => { const R = rows[i], v = barView(R.cells); return v.text ? TPL.fromBar(R.cells, v.cls) : R.shape || null; };
  /**
   * A bar's template (its button in the header), in two halves:
   * Use — a template on this bar, or held over 2–4 bars (a 2–4-bar template lays its bars in order,
   *   round again if there are more bars). Then Build this bar.
   * Save — this bar's shape, or it and the next 1–3 bars' as one template of yours.
   * section: Write by template — every bar of the section, a 2–4-bar template in order.
   */
  function templateSheet(r, { section = false } = {}) {
    const R = rows[r], written = !!barView(R.cells).text;
    let tab = !section && written && !R.shape ? 'save' : 'use';
    let span = S.settings.tplSpan || 4, keep = 1;
    S.templates.sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0)); // pinned ones first (stable: your order otherwise)
    const all = S.templates;
    const n0 = () => ed.lastPaint.n.get(rows[r]) || ord(r) + 1;
    const barsLbl = (a, n) => (n > 1 ? `bars ${a}–${a + n - 1}` : `bar ${a}`);
    const stack = (shapes, cells) => `<span class="tstack">${shapes.map((x, j) => tplStrip(x, cells && cells[j])).join('')}</span>`;
    const item = (t, i, kind) => {
      const k = shapesOf(t).length;
      return `<div class="tpl-i"><button class="menu-i" data-${kind}="${i}">${stack(shapesOf(t))}<span class="tpl-nm">${esc(t.name)}${k > 1 ? ` <i class="tn">${k} bars</i>` : ''}${t.pin ? ' <i class="tn">pinned</i>' : ''}</span>${t.note ? `<small>${esc(t.note)}</small>` : ''}</button><button class="icon-btn muted" data-tplay="${kind}:${i}" aria-label="Hear ${esc(t.name)}">${icon('play', 'sm')}</button><button class="icon-btn muted" data-tman="${i}" aria-label="Manage ${esc(t.name)}">${icon('more')}</button></div>`;
    };
    /** A template's ⋯: pin, rename, reorder, delete. */
    const manage = (t) => {
      const i = S.templates.indexOf(t), pins = S.templates.filter((x) => x.pin).length;
      const grp = S.templates.filter((x) => !!x.pin === !!t.pin), gi = grp.indexOf(t);
      const done = (msg) => { keepTemplates(); if (!sh.closed) draw(); if (msg) toast(msg); };
      const move = (d) => { const j = S.templates.indexOf(grp[gi + d]); [S.templates[i], S.templates[j]] = [S.templates[j], S.templates[i]]; done(); };
      sheet({
        title: t.name,
        items: [
          { label: t.pin ? 'Unpin' : 'Pin to the top', icon: 'up', hint: t.pin ? 'Back in with the others' : 'Always first under Use', onClick: () => { S.templates.splice(i, 1); if (t.pin) { delete t.pin; S.templates.splice(pins - 1, 0, t); } else { t.pin = true; S.templates.unshift(t); } done(); } },
          { label: 'Rename', icon: 'edit', onClick: async () => { const v = await ask({ title: 'Rename template', value: t.name }); if (v && v.trim() && v.trim() !== t.name) { t.name = v.trim(); done(); } } },
          ...(gi > 0 ? [{ label: 'Move up', icon: 'up', onClick: () => move(-1) }] : []),
          ...(gi < grp.length - 1 ? [{ label: 'Move down', icon: 'down', onClick: () => move(1) }] : []),
          { label: 'Delete', icon: 'trash', danger: true, onClick: () => { S.templates.splice(i, 1); if (S.settings.tplLast === t.id) delete S.settings.tplLast; done(); toast(`Deleted “${t.name}”`, { label: 'Undo', fn: () => { S.templates.splice(Math.min(i, S.templates.length), 0, t); keepTemplates(); if (!sh.closed) draw(); } }); } },
        ],
      });
    };
    const seg = (id, v) => `<div class="seg tspan" id="${id}">${[1, 2, 3, 4].map((x) => `<button data-n="${x}" class="${x === v ? 'on' : ''}" aria-pressed="${x === v}">${x}</button>`).join('')}</div>`;
    // the bars Save keeps: this one and the next ones of its section that have a shape
    const saveRows = () => { const out = []; for (const i of secBars(r).filter((x) => x >= r)) { if (out.length >= keep || !shapeAt(i)) break; out.push(i); } return out; };
    const sh = sheet({ title: section ? 'Write by template' : `Template · bar ${n0()}`, cls: 'tpl-sheet', html: '<div class="tpl-b"></div>' });
    const body = $('.tpl-b', sh.el);
    function draw() {
      const tabs = section ? '' : `<div class="seg tpl-tabs" role="tablist"><button data-tab="use" class="${tab === 'use' ? 'on' : ''}" aria-selected="${tab === 'use'}">Use</button><button data-tab="save" class="${tab === 'save' ? 'on' : ''}" aria-selected="${tab === 'save'}">Save</button></div>`;
      if (tab === 'save') {
        const list = saveRows();
        body.innerHTML = `${tabs}
          <div class="set-row"><div><div class="lbl">Bars to keep</div><div class="sub">${list.length ? `${barsLbl(n0(), list.length)} · each bar’s stresses, rests and rhyme` : 'Write this bar first — its shape is what’s kept'}</div></div>${seg('tkeep', keep)}</div>
          ${list.length ? `<div class="tpl-own">${stack(list.map(shapeAt), list.map((i) => rows[i].cells))}${list.length < keep ? `<p class="sub">Only ${plural(list.length, 'bar')} here ${list.length === 1 ? 'has' : 'have'} words or a template.</p>` : ''}<div class="tpl-acts"><button class="btn sm primary" data-a="tsave">${icon('bank', 'sm')}Save as a template</button><button class="btn sm" data-a="tplayown">${icon('play', 'sm')}Hear it</button></div></div>` : ''}
          ${S.templates.length ? `<div class="sec-h">Yours</div>${S.templates.map((t, i) => item(t, all.indexOf(t), 'ti')).join('')}` : '<p class="msg">Saved templates show up under Use, on any bar.</p>'}`;
        return;
      }
      const last = all.find((t) => t.id === S.settings.tplLast);
      body.innerHTML = `${tabs}
        <p class="msg">Stresses (S) and the rhyme (R) land on their steps; weak syllables (w) can flex; rests (·) stay rests.</p>
        ${section ? '' : `<div class="set-row"><div><div class="lbl">Over</div><div class="sub">${span > 1 ? barsLbl(n0(), span) : 'Just this bar'}</div></div>${seg('tspan', span)}</div>`}
        ${R.shape ? `<div class="tpl-acts tpl-top"><button class="btn sm primary" data-a="tbuild">${icon('pen', 'sm')}Build this bar</button><button class="btn sm" data-a="tclear">${icon('x', 'sm')}Clear template</button></div>` : ''}
        ${last && all.length > 1 ? `<div class="sec-h">Last used</div><div class="tpl-last">${item(last, all.indexOf(last), 'ti')}</div>` : ''}
        ${all.length ? `<div class="sec-h">Your templates</div>${all.map((t, i) => item(t, i, 'ti')).join('')}` : `<div class="tpl-none">${empty('tpl', 'No templates yet', 'Open a written bar’s template button → Save to keep its shape — one bar, or up to four in a row.')}${written && !section ? '<div class="bk-new"><button class="btn primary" data-tab="save">Save this bar’s shape</button></div>' : ''}</div>`}`;
    }
    sh.el.addEventListener('click', async (e) => {
      const tb = e.target.closest('[data-tab]');
      if (tb) { tab = tb.dataset.tab; buzz(6); draw(); return; }
      const sp = e.target.closest('.tspan [data-n]');
      if (sp) {
        if (sp.parentElement.id === 'tkeep') keep = +sp.dataset.n;
        else { span = +sp.dataset.n; S.settings.tplSpan = span; saveSettings(); }
        buzz(6); draw(); return;
      }
      const pl = e.target.closest('[data-tplay]');
      if (pl) { const [kind, i] = pl.dataset.tplay.split(':'); hearShape(shapesOf(all[+i])); return; }
      const man = e.target.closest('[data-tman]');
      if (man) { manage(all[+man.dataset.tman]); return; }
      const act = e.target.closest('[data-a]');
      if (act && act.dataset.a === 'tsave') {
        const list = saveRows();
        if (!list.length) return;
        // named by its lyrics (rename it under its ⋯); a bar with only a shape, by number
        const lyrics = list.map((i) => barView(rows[i].cells).text).filter(Boolean).join(' / ');
        const name = lyrics || `Template ${S.templates.length + 1}${list.length > 1 ? ` · ${list.length} bars` : ''}`;
        const shapes = list.map(shapeAt);
        S.templates.splice(S.templates.filter((x) => x.pin).length, 0, shapes.length > 1 ? { id: FP.uid(), name, shapes, user: true } : { id: FP.uid(), name, shape: shapes[0], user: true });
        keepTemplates();
        sh.close();
        sound('save');
        toast('Saved — it’s under Use, on any bar');
        return;
      }
      if (act && act.dataset.a === 'tplayown') { hearShape(saveRows().map(shapeAt)); return; }
      if (act && act.dataset.a === 'tbuild') { sh.close(); buildSheet(r); return; }
      if (act && act.dataset.a === 'tclear') {
        sh.close();
        const s0 = R.shape;
        for (const i of secBars(r).filter((x) => x >= r)) { if (rows[i].shape !== s0) break; delete rows[i].shape; }
        commit();
        toast('Template cleared', { label: 'Undo', fn: undo });
        return;
      }
      if (tab !== 'use') return;
      const b = e.target.closest('[data-ti]');
      if (b) { const t = all[+b.dataset.ti]; S.settings.tplLast = t.id; saveSettings(); apply(shapesOf(t)); }
    });
    function apply(shapes) {
      sh.close();
      const target = rows[r], k = shapes.length;
      let list;
      if (section) {
        // the whole section: every bar, a 2–4-bar template in order, round again
        snapshot(f, 'Before a template over a section');
        const bars = secBars(r), blk = k === 1 ? 4 : k;
        if (bars.length % blk) bars.push(...barsFrom(bars[bars.length - 1], 1 + (blk - (bars.length % blk))).slice(1));
        bars.forEach((i, j) => setShape([i], shapes[j % k]));
        list = bars;
      } else {
        list = barsFrom(r, Math.max(span, k));
        list.forEach((i, j) => setShape([i], shapes[j % k]));
      }
      const objs = list.map((i) => rows[i]);
      commit(); // (linked sections may move rows: go by the rows themselves from here)
      const ns = objs.map((o) => ed.lastPaint.n.get(o)).filter(Boolean);
      toast(`Template on ${ns.length > 1 ? `bars ${ns[0]}–${ns[ns.length - 1]}` : `bar ${ns[0] || ''}`} · rhyme first`, { label: 'Undo', fn: undo });
      let first = target;
      if (section) first = objs.find((o) => !o.cells.some((c) => c.trim())) || target;
      if (rows.indexOf(first) >= 0) buildSheet(rows.indexOf(first));
    }
    draw();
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
      const n = ed.lastPaint.n.get(row) || '';
      sh.el.querySelector('.sheet-h h2').textContent = `Build bar ${n}`;
      box2.innerHTML = `${tplStrip(row.shape, row.cells, chk && chk.miss)}
        <p class="bld-st">${!chk ? 'Rhyme first, then fill a beat at a time.' : chk.fits ? '<b class="ok">✓ On the template</b>' : chk.miss.length ? `<b class="bad">${plural(chk.miss.length, 'step')} off</b> — ${esc(missText(chk.miss[0]))}` : `${plural(chk.todo.length, 'stress slot')} still to go${end ? '' : ', the rhyme first'}`}</p>
        ${want ? `<button class="menu-i brh" data-a="brhyme">${icon('rhyme')}<span>${end ? `Rhyme: <b>${esc(end)}</b>` : 'Pick the rhyme'}</span><small>Step ${want.k + 1} · ${want.pattern === 'S' ? 'one stressed syllable' : `${want.pattern.length} syllables, stress on the first`}${prev ? ` · rhymes with “${esc(prev.word)}”` : ' · a new sound'}</small></button>` : ''}
        ${TPL.beats(row.shape).map((b, i) => { const t = beatText(r, b); return `<button class="menu-i bb" data-a="bbeat" data-b="${i}"><span class="bb-n">Beat ${i + 1}</span><code>${esc(b.shape.split('').join(' '))}</code><span class="bb-t">${t ? esc(t) : '<i>empty</i>'}</span></button>`; }).join('')}
        <div class="bld-acts">
          <button class="btn sm" data-a="bhear">${icon('play', 'sm')}Template</button>
          ${v.text ? `<button class="btn sm" data-a="bvs">${icon('play', 'sm')}Mine vs template</button><button class="btn sm" data-a="bsave">${icon('bank', 'sm')}Save phrases</button>` : ''}
          <button class="btn sm" data-a="binner">${S.settings.inner ? 'Inner rhymes: on' : 'Inner rhymes'}</button>
          <button class="btn sm" data-a="btpl">${icon('tpl', 'sm')}Template</button>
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
      if (w) return { r: sb[j], word: w, run: (ed.endNow.get(sb[j]) || {}).run || 1 };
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
  /** Hear a template (one shape, or 2–4 bars of them): a bar of clicks, then its slots as blips. */
  const hearShape = (shapes) => {
    const list = Array.isArray(shapes) ? shapes : [shapes], steps = [], strong = [], N = 48; // 48: 16ths and triplets both land on it
    list.forEach((shape, j) => shape.split('').forEach((c, k) => {
      const at = j * N + (k * N) / shape.length;
      if (c !== TPL.REST) steps.push(at);
      if (c === 'S' || c === 'R') strong.push(at);
    }));
    audio.previewRhythm({ steps, strong, n: N, bars: list.length, bpm: f.bpm });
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
  VA.inner = () => { S.settings.inner = !S.settings.inner; saveSettings(); paintAll(); const b = $('#innerb'); if (b) b.textContent = S.settings.inner ? 'on' : 'off'; updateStrip(true); };
  /** One of your templates straight onto bar r (and the bars after, for a 2–4-bar one), then build it. */
  function useTemplate(r, t) {
    const shapes = shapesOf(t), target = rows[r];
    barsFrom(r, shapes.length).forEach((i, j) => setShape([i], shapes[j]));
    commit();
    S.settings.tplLast = t.id;
    saveSettings();
    toast(`“${t.name}” on this bar · rhyme first`, { label: 'Undo', fn: undo });
    const at = rows.indexOf(target);
    if (at >= 0) buildSheet(at);
  }
  return { templateSheet, buildSheet, rhymeSheet, rhymeFirst, rhymeMaps, missText, endWord, prevEnd, useTemplate };
}
