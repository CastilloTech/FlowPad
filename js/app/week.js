/* LosSoulx FlowPad — this week: two songs, done by Sunday. The home screen's first card holds them,
 * each with where it's at and its next step. Two on the go at most: a third asks to park one. */
'use strict';

const WEEK_GOAL = 2;
/** Monday of this week (the week runs Monday to Sunday). */
const weekStart = (k = dayKey()) => addDays(k, -((dayOf(k).getDay() + 6) % 7));
/** Days left this week, today included: 7 on a Monday, 1 on Sunday. */
const weekDaysLeft = () => 7 - ((new Date().getDay() + 6) % 7);

/**
 * The week's songs: S.settings.week = { start, ids }. A new week starts with last week's unfinished
 * ones carried over; songs since deleted (or turned into freewrites) drop out.
 */
function weekState() {
  const start = weekStart();
  let w = S.settings.week;
  if (!w || w.start !== start) {
    const carry = ((w && w.ids) || []).filter((id) => { const f = file(id); return f && !isFreewrite(f) && statusOf(f) !== 'done'; });
    w = S.settings.week = { start, ids: carry.slice(0, WEEK_GOAL) };
    saveSettings();
  }
  const ids = w.ids.filter((id) => { const f = file(id); return f && !isFreewrite(f); });
  if (ids.length !== w.ids.length) { w.ids = ids; saveSettings(); }
  return w;
}
const inWeek = (f) => !!f && weekState().ids.includes(f.id);
/** This week's songs still being worked on. */
const weekActive = () => weekState().ids.map(file).filter((f) => f && statusOf(f) !== 'done');
/** Songs finished this week (in the week's slots or not). */
function weekDone() {
  const from = dayOf(weekStart()).getTime();
  return S.files.filter((f) => !isFreewrite(f) && statusOf(f) === 'done' && doneAt(f) >= from);
}
function weekAdd(f) {
  const w = weekState();
  if (!f || isFreewrite(f) || w.ids.includes(f.id)) return;
  w.ids.push(f.id);
  saveSettings();
}
function weekPark(f) {
  const w = weekState();
  w.ids = w.ids.filter((id) => id !== f.id);
  saveSettings();
}

/**
 * Room for another song this week? With two still on the go, it asks which to park (it stays in
 * Recent; ⋯ → Back into this week brings it back). Resolves true when there's room.
 */
function weekRoom() {
  const act = weekActive();
  if (act.length < WEEK_GOAL) return Promise.resolve(true);
  return new Promise((done) => {
    let res = false;
    const sh = sheet({
      title: 'Two songs on the go',
      html: `<p class="msg">Finish one first — or park one to start another. A parked song stays in Recent, and ⋯ → <b>Back into this week</b> brings it back.</p>
        <ul class="list">${act.map((f) => { const n = stageNext(f); return `<li class="row" data-park="${f.id}"><span class="row-ic">${icon('pause')}</span><div class="row-main"><div class="row-t">Park “${esc(f.title)}”</div><div class="row-s">${esc(n ? `Next: ${n.label}` : '')}</div></div></li>`; }).join('')}</ul>
        <div class="sheet-actions"><button class="btn" data-close>Keep going on these</button></div>`,
    });
    sh.onclose = () => done(res);
    $('.list', sh.el).addEventListener('click', (e) => {
      const r = e.target.closest('[data-park]');
      if (!r) return;
      const f = file(r.dataset.park);
      weekPark(f);
      toast(`“${f.title}” parked`);
      res = true;
      sh.close();
    });
  });
}
/** Back into this week (asking to park one, if two are on the go). */
async function weekBack(f) {
  if (!(await weekRoom())) return;
  weekAdd(f);
  toast(`“${f.title}” is in this week`);
  if (location.hash === '' || location.hash === '#/') rerender();
}

// ---------- the home screen's card ----------
function weekSlot(f) {
  if (statusOf(f) === 'done') {
    return `<div class="wks done" data-go="#/e/${f.id}"><span class="row-ic accent">${icon('check')}</span><div class="row-main"><div class="row-t">${esc(f.title)}</div><div class="row-s">Done ${esc(dayOf(dayKey(new Date(doneAt(f)))).toLocaleDateString(undefined, { weekday: 'long' }))}</div></div></div>`;
  }
  const st = songStages(f), n = st.filter((s) => s.done).length, nx = st.find((s) => !s.done);
  return `<div class="wks" data-id="${f.id}">
    <div class="wks-h" data-go="#/e/${f.id}"><b>${esc(f.title)}</b>${(() => { const d = dueInfo(f); return d ? `<span class="due${d.behind ? ' late' : ''}"${d.behind ? ` title="${esc(d.late ? 'Past its due date' : `${plural(d.left, 'step')} left — behind`)}"` : ''}>${esc(d.text)}</span>` : ''; })()}<span>${n} / ${st.length}</span></div>
    <div class="wks-dots" aria-hidden="true">${st.map((s) => `<i class="${s.done ? 'on' : s === nx ? 'nx' : ''}" title="${esc(s.label)}"></i>`).join('')}</div>
    <div class="wks-row"><span class="grow">Next: <b>${esc(nx.label)}</b> · ${esc(nx.hint)}</span>${nx.write && nx.at != null && S.bars.length ? `<button class="btn sm" data-a="cfill" data-id="${f.id}" data-at="${nx.at}">Fill…</button>` : ''}<button class="btn sm primary" data-a="snext" data-id="${f.id}">${esc(nx.verb)}</button></div>
  </div>`;
}
/** This week: songs done out of two, the days left, each song's next step, and a way to start the next. */
function weekCard() {
  const w = weekState(), songs = w.ids.map(file).filter(Boolean), done = weekDone().length, left = weekDaysLeft();
  const free = Math.max(0, WEEK_GOAL - songs.length);
  const drafts = S.files.filter((f) => !isFreewrite(f) && statusOf(f) !== 'done' && !w.ids.includes(f.id)).length;
  const empty = `<div class="wks empty"><span class="grow">${songs.length ? 'One more' : 'Your first song'}</span>${drafts ? '<button class="btn sm" data-a="wpick">Pick a draft</button>' : ''}<button class="btn sm primary" data-a="demo">New song</button></div>`;
  return `<section class="wk2" aria-label="This week: ${done} of ${WEEK_GOAL} songs done">
    <div class="wk2-h"><b>This week</b><span class="wk2-n">${done} / ${WEEK_GOAL} songs</span><span class="grow"></span><span class="wk2-left">${left === 1 ? 'Last day' : `${left} days left`}</span></div>
    <span class="reps-bar${done >= WEEK_GOAL ? ' met' : ''}"><i style="width:${Math.min(100, (done / WEEK_GOAL) * 100)}%"></i></span>
    ${songs.map(weekSlot).join('')}
    ${free ? empty : ''}
  </section>`;
}
/** A song you've started, into this week. */
GA.wpick = () => {
  const w = weekState();
  const list = S.files.filter((f) => !isFreewrite(f) && statusOf(f) !== 'done' && !w.ids.includes(f.id)).sort(byUpd).slice(0, 12);
  sheet({
    title: 'Into this week',
    items: list.map((f) => ({ label: f.title, icon: 'file', hint: `${demoProgress(f)} · ${ago(f.updated)}`, onClick: () => weekBack(f) })),
  });
};
