/* LosSoulx FlowPad — your writing over time: bars a week, songs finished, the two-a-week pace,
 * streaks, and the rhyme sounds and templates you reach for most. All read from what's already kept
 * (the rule of 100's daily counts, each song's finish marks and sheet); nothing new is stored.
 */
'use strict';

// ---------- the numbers ----------
/** Bars written in the 7 days from Monday key w. */
const barsInWeek = (w) => range(7).reduce((n, i) => n + barsOn(addDays(w, i)), 0);
/** The longest run of days at the daily target, ever. */
function bestStreak() {
  const t = repTarget(), days = Object.keys(S.reps.days).filter((k) => S.reps.days[k] >= t).sort();
  let best = 0, run = 0, prev = null;
  for (const k of days) { run = prev && daysBetween(prev, k) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = k; }
  return best;
}
const songsOnly = () => S.files.filter((f) => !isFreewrite(f));
/** Songs finished in [a, b) (times in ms). */
const doneBetween = (a, b) => songsOnly().filter((f) => { const t = doneAt(f); return t >= a && t < b; }).length;
const ms = (k) => dayOf(k).getTime();
/** The sound each written bar ends on, counted across every song and freewrite. */
function rhymeSounds() {
  const n = new Map();
  for (const f of S.files) {
    for (const r of f.sheet || []) {
      if (r.type !== 'bar') continue;
      const w = barView(r.cells).text.split(/\s+/).pop().replace(/[^A-Za-z'’]/g, '');
      const s = w && syl.sound(w);
      if (s) n.set(s, (n.get(s) || 0) + 1);
    }
  }
  return [...n].sort((a, b) => b[1] - a[1]);
}
/** Your templates by how many bars they're on now. */
function templateUse() {
  const n = new Map();
  for (const f of S.files) for (const r of f.sheet || []) if (r.type === 'bar' && r.shape) n.set(r.shape, (n.get(r.shape) || 0) + 1);
  return S.templates.map((t) => [t.name, (t.shapes || [t.shape]).reduce((a, s) => a + (n.get(s) || 0), 0)]).filter((x) => x[1]).sort((a, b) => b[1] - a[1]);
}

// ---------- the pieces ----------
/**
 * Columns, one series: ≤24px, rounded at the top, from one baseline; the value printed on the
 * latest and the highest only; any column's value on hover, focus or tap (in the caption line).
 * target: a dashed reference line with its name.
 */
function columns(id, data, { target = null, unit = '', caption = '', none = '' } = {}) {
  const total = data.reduce((a, d) => a + d.v, 0);
  if (!total && !target) return `<p class="src st-none" id="${id}">${esc(none || 'Nothing here yet.')}</p>`; // an empty plot says less than a sentence
  if (!total) caption = none || caption;
  const max = Math.max(1, target ? target.value : 0, ...data.map((d) => d.v)), hi = data.reduce((a, d, i) => (d.v > data[a].v ? i : a), 0);
  const pct = (v) => `${(v / max) * 100}%`;
  return `<figure class="stc" id="${id}">
    <div class="stc-plot">
      ${target ? `<div class="stc-ref" style="bottom:${pct(target.value)}"><span>${esc(target.label)}</span></div>` : ''}
      ${data.map((d, i) => `<button class="stc-col${i === data.length - 1 ? ' now' : ''}" data-cap="${esc(`${d.long}: ${plural(d.v, unit)}`)}" aria-label="${esc(`${d.long}: ${plural(d.v, unit)}`)}"><i style="height:${pct(d.v)}"${d.v ? '' : ' hidden'}></i>${(i === data.length - 1 || i === hi) && d.v ? `<b style="bottom:${pct(d.v)}">${d.v}</b>` : ''}</button>`).join('')}
    </div>
    <div class="stc-x">${data.map((d) => `<span>${esc(d.label)}</span>`).join('')}</div>
    <figcaption class="stc-cap" aria-live="polite">${esc(caption)}</figcaption>
    <details class="stc-tbl"><summary>As a table</summary><table><tbody>${data.map((d) => `<tr><th scope="row">${esc(d.long)}</th><td>${d.v}</td></tr>`).join('')}</tbody></table></details>
  </figure>`;
}
/** A ranked list with a thin bar for each count. */
const ranked = (list, unit) => {
  const max = Math.max(1, ...list.map((x) => x[1]));
  return `<ol class="st-rank">${list.map(([name, v]) => `<li><span class="st-rn">${esc(name)}</span><span class="st-rb"><i style="width:${(v / max) * 100}%"></i></span><span class="st-rv">${plural(v, unit)}</span></li>`).join('')}</ol>`;
};
const tile = (v, label, sub = '') => `<div class="st-tile"><b>${v}</b><span>${esc(label)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;

// ---------- the page ----------
function Stats() {
  const today = dayKey(), w0 = weekStart(today);
  const fmt = (k, o) => dayOf(k).toLocaleDateString(undefined, o);
  // the last 12 weeks of bars
  const weeks = range(12).map((i) => addDays(w0, -7 * (11 - i))).map((w) => ({ v: barsInWeek(w), label: fmt(w, { day: 'numeric', month: 'numeric' }), long: `Week of ${fmt(w, { day: 'numeric', month: 'short' })}` }));
  // songs finished, the last 8 weeks, against two a week
  const doneWeeks = range(8).map((i) => addDays(w0, -7 * (7 - i))).map((w) => ({ v: doneBetween(ms(w), ms(addDays(w, 7))), label: fmt(w, { day: 'numeric', month: 'numeric' }), long: `Week of ${fmt(w, { day: 'numeric', month: 'short' })}` }));
  // and by month, the last 6
  const d = new Date();
  const months = range(6).map((i) => { const a = new Date(d.getFullYear(), d.getMonth() - (5 - i), 1), b = new Date(a.getFullYear(), a.getMonth() + 1, 1); return { v: doneBetween(a.getTime(), b.getTime()), label: a.toLocaleDateString(undefined, { month: 'short' }), long: a.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) }; });
  const thisWeek = barsInWeek(w0), doneThisWeek = doneWeeks[doneWeeks.length - 1].v;
  const last4 = doneWeeks.slice(-4).reduce((a, x) => a + x.v, 0);
  const sounds = rhymeSounds().slice(0, 8), tpls = templateUse().slice(0, 5);
  const onTheGo = songsOnly().filter((f) => statusOf(f) !== 'done').length;
  setTop({ back: '#/', title: 'Stats', sub: `${plural(barsTotal(), 'bar')} written · ${plural(songsOnly().filter((f) => statusOf(f) === 'done').length, 'song')} finished` });
  view.innerHTML = `<div class="page no-tabs stp-page">
    <div class="st-tiles">
      ${tile(thisWeek, 'bars this week', `${barsInWeek(addDays(w0, -7))} last week`)}
      ${tile(`${doneThisWeek}<i>/${WEEK_GOAL}</i>`, 'songs this week', last4 >= WEEK_GOAL * 4 ? `On pace: ${last4} in 4 weeks` : `${last4} in the last 4 weeks (goal ${WEEK_GOAL * 4})`)}
      ${tile(streak(), 'day streak', `Best: ${bestStreak()} · ${repTarget()} bars a day`)}
      ${tile(onTheGo, 'songs on the go')}
    </div>
    <h2 class="st-h">Bars a week</h2>
    ${columns('stw', weeks, { unit: 'bar', caption: 'The last 12 weeks — tap a week for its count', none: 'No bars in the last 12 weeks yet — every bar you write counts here.' })}
    <h2 class="st-h">Songs finished a week</h2>
    ${columns('std', doneWeeks, { unit: 'song', target: { value: WEEK_GOAL, label: `${WEEK_GOAL} a week` }, caption: 'Finished = every section written and the lyrics exported', none: `None finished in these 8 weeks yet — the line is the goal. A song is finished when every section is written and its lyrics are exported.` })}
    <h2 class="st-h">Songs finished a month</h2>
    ${columns('stm', months, { unit: 'song', caption: 'The last 6 months', none: 'No songs finished in the last 6 months yet.' })}
    <h2 class="st-h">Sounds you rhyme on most</h2>
    ${sounds.length ? ranked(sounds, 'bar') : '<p class="src">Your bars’ end sounds show up here as you write.</p>'}
    <h2 class="st-h">Templates you use most</h2>
    ${tpls.length ? ranked(tpls, 'bar') : '<p class="src">Templates on your bars show up here — save one from a bar’s template button.</p>'}
  </div>`;
  // a column's value in its chart's caption: on hover, focus or tap
  $$('.stc', view).forEach((fig) => {
    const cap = $('.stc-cap', fig), base = cap.textContent;
    const show = (e) => { const c = e.target.closest('.stc-col'); if (!c) return; $$('.stc-col.sel', fig).forEach((x) => x.classList.remove('sel')); c.classList.add('sel'); cap.textContent = c.dataset.cap; };
    fig.addEventListener('pointerover', show);
    fig.addEventListener('focusin', show);
    fig.addEventListener('click', show);
    fig.addEventListener('pointerleave', () => { if (!fig.contains(document.activeElement)) { cap.textContent = base; $$('.stc-col.sel', fig).forEach((x) => x.classList.remove('sel')); } });
  });
}
