/* LosSoulx FlowPad — the library: home, projects, folders, and settings. */
'use strict';

// =====================================================================
// HOME
// =====================================================================
function Home() {
  setTop({ brand: true, right: `<button class="icon-btn" data-a="settings" aria-label="Settings">${icon('gear')}</button>` });
  const projects = S.projects.filter((p) => p.kind !== 'freewrites').sort((a, b) => projTime(b) - projTime(a));
  const recent = [...S.files].sort(byUpd).slice(0, 4);
  const last = S.settings.lastBackup;
  // one card at a time: backing up comes first, then installing
  const install = backupDue() ? null : installOffer();
  const notice = backupDue()
    ? `<div class="notice">${icon('download')}<div class="grow"><b>Back up your lyrics</b><span>${last ? `Last backup ${ago(last)}.${persisted ? '' : ' This browser can clear your lyrics.'}` : `They’re only saved in this browser${persisted ? '' : ', which can clear them'}.`}</span></div><button class="btn primary" data-a="backup">Back up</button><button class="icon-btn muted" data-a="snooze" aria-label="Remind me later">${icon('x')}</button></div>`
    : install === 'prompt'
      ? `<div class="notice">${icon('download')}<div class="grow"><b>Install FlowPad</b><span>Opens full-screen from your home screen and works offline.</span></div><button class="btn primary" data-a="install">Install</button><button class="icon-btn muted" data-a="noinstall" aria-label="Not now">${icon('x')}</button></div>`
      : install === 'ios'
        ? `<div class="notice">${icon('share')}<div class="grow"><b>Add FlowPad to your home screen</b><span>Tap <b class="ios-share">Share ${icon('share', 'sm')}</b> below, then <b>Add to Home Screen</b>. It opens full-screen and keeps your lyrics more safely.</span></div><button class="icon-btn muted" data-a="noinstall" aria-label="Not now">${icon('x')}</button></div>`
        : '';
  view.innerHTML = `<div class="page no-tabs">
    ${notice}${notice ? '' : tourCard()}
    <label class="search">${icon('search')}<input id="q" type="search" placeholder="Search everything" autocomplete="off" aria-label="Search songs, freewrites, the bar bank, templates, beats, projects and folders"></label>
    <div class="qmode" id="qmode" hidden><button class="chip sm on" data-m="words" aria-pressed="true">Words</button><button class="chip sm" data-m="rhyme" aria-pressed="false">${icon('rhyme', 'sm')}Rhymes with</button></div>
    <div id="results"></div>
    <div id="home-main">
      ${todayCard()}
      ${recapCard()}
      ${recent.length ? `<div class="sec-h">Recent<span class="grow"></span><span class="stf" id="stf">${STATUSES.map(([k, l]) => `<button class="chip sm${S.homeStatus === k ? ' on' : ''}" data-st="${k}" aria-pressed="${S.homeStatus === k}">${l}</button>`).join('')}</span></div><ul class="list" id="songl"></ul>` : ''}
      <div class="sec-h">Your writing</div>
      ${writingRows()}
      ${projects.length ? `<button class="sec-h sec-fold" id="projt" aria-expanded="${!!S.settings.projOpen}">Projects <span class="count">${projects.length}</span><span class="grow"></span>${icon(S.settings.projOpen ? 'minus' : 'plus', 'sm')}</button><ul class="list" id="projl"${S.settings.projOpen ? '' : ' hidden'}>${projects.map(projRow).join('')}</ul>` : recent.length ? '' : empty('project', 'Nothing here yet', 'Start a song: a beat, a shape, and the next step always one tap away.', [['New song', 'qsong', true], ['New project', 'qproj']])}
    </div>
  </div>
  <button class="fab" data-a="add" aria-label="New">${icon('plus')}</button>`;

  wireSearch($('#q'), $('#qmode'), $('#results'), (on) => { $('#home-main').hidden = on; });
  // Recent: the last four songs — or, with a status picked, every song at that status
  const songl = $('#songl');
  const showSongs = () => {
    if (!songl) return;
    const list = S.homeStatus ? S.files.filter((f) => statusOf(f) === S.homeStatus).sort(byUpd) : recent;
    songl.innerHTML = list.length ? list.map((f) => fileRow(f, { path: true })).join('') : `<li>${empty('file', 'None yet', S.homeStatus === 'done' ? 'A song is done when its ⋯ → Finish checklist is.' : 'Freewrites are ideas; songs are drafts until they’re done.')}</li>`;
  };
  if ($('#stf')) $('#stf').addEventListener('click', (e) => {
    const b = e.target.closest('[data-st]');
    if (!b) return;
    S.homeStatus = S.homeStatus === b.dataset.st ? null : b.dataset.st;
    $$('#stf [data-st]').forEach((x) => { x.classList.toggle('on', x.dataset.st === S.homeStatus); x.setAttribute('aria-pressed', String(x.dataset.st === S.homeStatus)); });
    showSongs();
  });
  showSongs();

  // projects: folded away at the bottom, open if you left them open
  if ($('#projt')) $('#projt').addEventListener('click', () => { S.settings.projOpen = !S.settings.projOpen; saveSettings(); rerender(); });
  VA.qsong = () => demoSetup();
  VA.qproj = newProject;
  VA.backup = () => backupSheet(rerender);
  VA.snooze = () => { S.settings.backupSnooze = Date.now() + 3 * 864e5; saveSettings(); rerender(); };
  VA.install = async () => { await installNow(); rerender(); };
  VA.noinstall = () => { S.settings.installDismissed = true; saveSettings(); rerender(); };
  VA.add = () => sheet({
    title: 'Create',
    items: [
      { label: 'New song', icon: 'file', hint: 'A beat and a shape — the sections laid out, hook first', onClick: () => demoSetup() },
      { label: 'Freewrite', icon: 'pen', hint: 'Write over the beat without stopping · saved in Freewrites', onClick: freewriteSetup },
      { label: 'New project', icon: 'project', hint: 'Album, mixtape, EP', onClick: newProject },
    ],
  });
}

// =====================================================================
// PROJECT & FOLDER
// =====================================================================
function Project(id) {
  const p = proj(id);
  if (!p) return go('#/', true);
  if (p.kind === 'freewrites') return Freewrites(p);
  setTop({
    back: '#/', title: p.name, sub: 'Project',
    onTitle: async () => { const v = await ask({ title: 'Rename project', value: p.name }); if (v) { p.name = v; await saveNow('projects', p); rerender(); } },
    right: `<button class="icon-btn" data-a="more-project" data-id="${p.id}" aria-label="Project options">${icon('more')}</button>`,
  });
  const fos = foldersIn(id), fis = filesIn(id, null);
  view.innerHTML = `<div class="page no-tabs">
    ${fos.length ? `<div class="sec-h">Folders <span class="count">${fos.length}</span></div><ul class="list">${fos.map(folderRow).join('')}</ul>` : ''}
    ${fis.length ? `<div class="sec-h">Songs <span class="count">${fis.length}</span></div><ul class="list">${fis.map((f) => fileRow(f)).join('')}</ul>` : ''}
    ${!fos.length && !fis.length ? empty('project', 'Empty project', 'Start a song, or add folders for verses, hooks or tracks.', [['New song', 'pnew', true], ['New folder', 'pfold']]) : ''}
  </div>
  <button class="fab" data-a="add" aria-label="Add">${icon('plus')}</button>`;
  VA.pnew = () => demoSetup({ pid: p.id });
  VA.pfold = () => newFolder(p.id);
  VA.add = () => sheet({
    title: `Add to ${p.name}`,
    items: [
      { label: 'New song', icon: 'file', onClick: () => demoSetup({ pid: p.id }) },
      { label: 'New folder', icon: 'folder', onClick: () => newFolder(p.id) },
    ],
  });
}

function Folder(id) {
  const fo = folder(id);
  if (!fo) return go('#/', true);
  const p = proj(fo.projectId);
  setTop({
    back: `#/p/${fo.projectId}`, title: fo.name, sub: p ? p.name : '',
    onTitle: async () => { const v = await ask({ title: 'Rename folder', value: fo.name }); if (v) { fo.name = v; await saveNow('folders', fo); rerender(); } },
    right: `<button class="icon-btn" data-a="more-folder" data-id="${fo.id}" aria-label="Folder options">${icon('more')}</button>`,
  });
  const fis = filesIn(fo.projectId, fo.id);
  view.innerHTML = `<div class="page no-tabs">
    ${fis.length ? `<div class="sec-h">Songs <span class="count">${fis.length}</span></div><ul class="list">${fis.map((f) => fileRow(f)).join('')}</ul>` : empty('folder', 'Empty folder', 'Songs you start here stay together.', [['New song', 'fnew', true]])}
  </div>
  <button class="fab" data-a="add" aria-label="New song">${icon('plus')}</button>`;
  VA.add = () => newFile(fo.projectId, fo.id);
  VA.fnew = VA.add;
}


// =====================================================================
// SETTINGS
// =====================================================================
function openSettings() {
  const sh = sheet({
    title: 'Settings',
    html: `<div class="set-sec">General</div>
      <div class="set-row"><div><div class="lbl">Style</div><div class="sub" id="stys">${S.settings.style === 'occult' ? 'Candle-gold and blood-red on black, old serif type' : 'Clean and minimal'}</div></div><div class="seg" id="sty">${[['clean', 'Clean'], ['occult', 'Occult']].map(([k, l]) => `<button data-v="${k}" class="${(S.settings.style || 'clean') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="set-row sty-dep"><div class="lbl">Theme</div><div class="seg" id="thm">${['dark', 'light', 'system'].map((t) => `<button data-t="${t}" class="${S.settings.theme === t ? 'on' : ''}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></div>
      <div class="set-row sty-dep"><div class="lbl">Accent</div><div class="swatches" id="acc">${ACCENTS.map(([k, l]) => `<button data-c="${k}" class="sw ${(S.settings.accentColor || 'blue') === k ? 'on' : ''}" aria-label="${l}" title="${l}"></button>`).join('')}</div></div>
      <label class="set-row"><div><div class="lbl">High contrast</div><div class="sub">Brighter text and clearer edges, for writing in sunlight</div></div><input type="checkbox" class="switch" id="hc" ${S.settings.contrast ? 'checked' : ''}></label>
      <label class="set-row"><div><div class="lbl">Online dictionary</div><div class="sub">Exact syllables, stresses and rhymes. Off keeps everything on this device.</div></div><input type="checkbox" class="switch" id="onl" ${S.settings.online ? 'checked' : ''}></label>
      <div class="set-sec">Writing</div>
      <div class="set-row col"><div><div class="lbl">New songs</div><div class="sub" id="shps">${esc(demoShape(defaultShape()).parts.map(([n, k]) => `${n} ${k}`).join(' · ') || 'No sections')}</div></div><div class="chips" id="shp">${DEMO_SHAPES.map((s) => `<button class="chip sm${defaultShape() === s.id ? ' on' : ''}" data-v="${s.id}" aria-pressed="${defaultShape() === s.id}">${esc(s.name)}</button>`).join('')}</div></div>
      <div class="set-row"><div><div class="lbl">Typing</div><div class="sub">On the step, or in a bar above the keyboard</div></div><div class="seg" id="tbar">${[['auto', 'Auto'], ['step', 'Step'], ['bar', 'Bar']].map(([k, l]) => `<button data-v="${k}" class="${(S.settings.typeBar == null ? 'auto' : S.settings.typeBar ? 'bar' : 'step') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="set-row"><div><div class="lbl">Step size</div><div class="sub">Or pinch the grid</div></div><div class="seg" id="zm">${[[0.85, 'S'], [1, 'M'], [1.3, 'L']].map(([z, l]) => `<button data-z="${z}" class="${Math.abs((S.settings.zoom || 1) - z) < 0.01 ? 'on' : ''}" aria-label="Step size ${l}">${l}</button>`).join('')}</div></div>
      <button class="menu-i" id="reps">${icon('sparkle')}<span>Rule of 100</span><small id="repsv">${!S.settings.repsOnHome ? 'Off the home screen' : `${S.settings.repTarget || 100} bars a day`}</small></button>
      ${matchMedia('(any-hover: hover)').matches ? `<button class="menu-i" id="keys">${icon('edit')}<span>Keyboard shortcuts</span><small>Or press ? in a song</small></button>` : ''}
      <button class="menu-i" id="retour">${icon('flow')}<span>Take the tour</span><small>Four steps in a practice song</small></button>
      <button class="menu-i" id="retips">${icon('sparkle')}<span>Show tips again</span><small>Each shows once, when it’s useful</small></button>
      <div class="set-sec">Sound</div>
      <button class="menu-i" id="bana">${icon('drum')}<span>Beat analysis</span><small>How often it’s right · high-accuracy drums</small></button>
      <label class="set-row"><div><div class="lbl">Soft sounds</div><div class="sub">Quiet notes as words land, bars finish, and you save or undo</div></div><input type="checkbox" class="switch" id="snd" ${S.settings.sounds ? 'checked' : ''}></label>
      ${navigator.vibrate ? `<label class="set-row"><div><div class="lbl">Vibration</div><div class="sub">Tiny taps as words land (firmer on the beat) and steps move</div></div><input type="checkbox" class="switch" id="hap" ${S.settings.haptics !== false ? 'checked' : ''}></label>` : ''}
      <div class="set-sec">Your data</div>
      <button class="menu-i" id="exp">${icon('download')}<span>Back up everything</span><small>${S.settings.lastBackup ? `Last: ${ago(S.settings.lastBackup)}` : 'Never backed up'}</small></button>
      <button class="menu-i" id="imp">${icon('upload')}<span>Restore a backup</span></button>
      <input type="file" id="impf" accept="application/json,.json,application/zip,.zip" hidden>
      <button class="menu-i" id="prot">${icon('shield')}<span>Storage protection</span><small id="protv">${storageNote()}</small></button>
      <p class="src">Your songs, bar bank and beats live on this device${persisted ? ' and are protected from automatic clearing' : ' — the browser can clear them if space runs low, so back up now and then'}. <b>Everything</b> is a .zip with your beats too; <b>Lyrics only</b> is a small file of your songs, folders, bar bank and drum patterns.</p>
      <div class="set-sec">About</div>
      <a class="menu-i" href="privacy.html" target="_blank" rel="noopener">${icon('file')}<span>Privacy</span><small>What stays on your device</small></a>
      <a class="menu-i" href="https://github.com/CastilloTech/FlowPad/issues/new" target="_blank" rel="noopener">${icon('pen')}<span>Send feedback</span><small>GitHub</small></a>`,
  });
  const el = sh.el;
  $('#reps', el).addEventListener('click', () => repsSheet(() => { $('#repsv', el).textContent = !S.settings.repsOnHome ? 'Off the home screen' : `${repTarget()} bars a day`; }));
  $('#bana', el).addEventListener('click', () => beatReport());
  $('#shp', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    S.settings.songShape = b.dataset.v;
    saveSettings();
    $$('#shp button', el).forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    $('#shps', el).textContent = demoShape(b.dataset.v).parts.map(([n, k]) => `${n} ${k}`).join(' · ') || 'No sections';
  });
  $('#thm', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    S.settings.theme = b.dataset.t;
    saveSettings();
    applyTheme();
    $$('#thm button', el).forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#snd', el).addEventListener('change', (e) => { S.settings.sounds = e.target.checked; saveSettings(); if (e.target.checked) audio.ui('bar'); });
  $('#acc', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    S.settings.accentColor = b.dataset.c;
    saveSettings();
    applyTheme();
    $$('#acc .sw', el).forEach((x) => x.classList.toggle('on', x === b));
  });
  $('#hc', el).addEventListener('change', (e) => { S.settings.contrast = e.target.checked; saveSettings(); applyTheme(); });
  const seg = (id, fn) => $(id, el).addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    fn(b);
    saveSettings();
    $$(`${id} button`, el).forEach((x) => x.classList.toggle('on', x === b));
  });
  const styleDeps = () => $$('.sty-dep', el).forEach((r) => { r.style.display = S.settings.style === 'occult' ? 'none' : ''; }); // Occult has its own colours
  styleDeps();
  seg('#sty', (b) => {
    S.settings.style = b.dataset.v === 'occult' ? 'occult' : undefined;
    applyTheme();
    styleDeps();
    $('#stys', el).textContent = S.settings.style ? 'Candle-gold and blood-red on black, old serif type' : 'Clean and minimal';
    buzz(10);
  });
  seg('#tbar', (b) => { S.settings.typeBar = { auto: undefined, step: false, bar: true }[b.dataset.v]; if (S.cur) toast('Takes effect when you next open a song'); });
  seg('#zm', (b) => { S.settings.zoom = +b.dataset.z; const g = $('#gsheet'); if (g) g.style.setProperty('--cz', S.settings.zoom); });
  if ($('#keys', el)) $('#keys', el).addEventListener('click', () => shortcutsSheet());
  $('#prot', el).addEventListener('click', async () => {
    const was = persisted;
    await protectStorage();
    $('#protv', el).textContent = storageNote();
    if (persisted) toast(was ? 'Already protected — the browser won’t clear your lyrics by itself' : 'Protected — the browser won’t clear your lyrics by itself');
    else if (persisted === false) toast('The browser said no for now. Installing FlowPad to your home screen usually turns it on — keep backing up meanwhile.');
    else toast('This browser can’t protect its storage — back up now and then');
  });
  storageUse().then((u) => { if (u && $('#protv', el)) $('#protv', el).textContent = `${storageNote()} · ${u}`; });
  $('#retour', el).addEventListener('click', () => { closeAllSheets(); startTour(); });
  $('#retips', el).addEventListener('click', () => { S.settings.coached = {}; saveSettings(); toast('Tips will show again as you write'); });
  const hap = $('#hap', el);
  if (hap) hap.addEventListener('change', (e) => { S.settings.haptics = e.target.checked; saveSettings(); buzz(10); });
  $('#onl', el).addEventListener('change', (e) => { S.settings.online = e.target.checked; syl.online = e.target.checked; saveSettings(); });
  $('#exp', el).addEventListener('click', () => backupSheet(() => { const sm = $('#exp small', el); if (sm) sm.textContent = 'Last: just now'; }));
  $('#imp', el).addEventListener('click', () => $('#impf', el).click());
  $('#impf', el).addEventListener('change', async (e) => {
    const fl = e.target.files[0];
    if (!fl) return;
    e.target.value = '';
    if (await restoreBackup(fl)) { closeAllSheets(); go('#/'); }
  });
}
