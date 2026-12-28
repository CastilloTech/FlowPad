/* LosSoulx FlowPad — the first-run tour: four steps in a practice song — write a bar, bank it, save
 * its template, and where finishing lives — each with a light on the real control. Offered once on
 * the home screen; Settings → Take the tour runs it again.
 */
'use strict';

/** Shown on the home screen until it's taken or dismissed, while you're new (few bars written). */
const tourDue = () => !S.settings.toured && barsTotal() < 20;
const tourCard = () => (tourDue()
  ? `<div class="tourc">${icon('sparkle')}<div class="grow"><b>New here?</b><span>A 30-second tour: write a bar, bank it, save its rhythm, finish a song.</span></div><button class="btn primary" data-a="tourgo">Take the tour</button><button class="icon-btn muted" data-a="tourno" aria-label="No thanks">${icon('x')}</button></div>`
  : '');
GA.tourgo = () => startTour();
GA.tourno = () => { S.settings.toured = true; saveSettings(); rerender(); };

const firstBar = () => $('#lines .blk.bar');
const writtenBar = () => $$('#lines .blk.bar').find((b) => (b.querySelector('.bline') || {}).textContent?.replace(/[·\s]/g, '')) || firstBar();
const TOUR = [
  { title: 'Welcome to FlowPad', text: 'Four quick steps, in a practice song you can delete after. Skip any time.', next: 'Start' },
  {
    title: '1 · Write a bar', el: () => firstBar() && firstBar().querySelector('.bgrid') || firstBar(),
    text: 'Every bar is 16 steps. Tap a step and type — Space moves on, a long word splits into syllables by itself, Enter starts the next bar. Write a line, any line.',
    done: (f) => (f.sheet || []).some((r) => r.type === 'bar' && r.cells.some((c) => c.trim())),
  },
  { title: '2 · Bank it', el: () => writtenBar() && writtenBar().querySelector('[data-a="bar-bank"]'), text: 'The bookmark keeps a bar in your bar bank — move it out of the song or copy it. On an empty bar it fills one in from the bank.' },
  { title: '3 · Save its rhythm', el: () => writtenBar() && writtenBar().querySelector('[data-a="bar-tpl"]'), text: 'The template button saves the bar’s shape — stresses, rests, the rhyme — so new bars can ride the same flow. Rhyme first, then a beat at a time.' },
  { title: '4 · Finish it', el: () => $('[data-a="fmenu"]'), text: 'The song’s menu: its steps, a due date, the Teleprompter to perform it, and Share & export (PDF, text) when it’s done.' },
  { title: 'That’s the loop', text: 'Write, bank, template, finish — two songs a week. Stuck on an empty bar? Tap Stuck? above the keyboard. On a computer, press ? for the shortcuts.', next: 'Done' },
];

let tour = null;
async function startTour() {
  if (tour) return;
  S.settings.toured = true;
  saveSettings();
  const el = document.createElement('div');
  el.className = 'tour';
  el.innerHTML = '<div class="tour-ring" hidden></div><div class="tour-card" role="dialog" aria-live="polite"></div>';
  document.body.appendChild(el);
  const ring = $('.tour-ring', el), card = $('.tour-card', el);
  let i = 0, f = null, raf = 0;
  tour = { el };
  const end = () => { cancelAnimationFrame(raf); el.remove(); tour = null; };
  tour.end = end;
  // keep the light and the card on the control as the page scrolls and redraws
  const place = () => {
    const st = TOUR[i], t = st.el && st.el();
    if (t && t.getBoundingClientRect().width) {
      const r = t.getBoundingClientRect(), pad = 6;
      ring.hidden = false;
      Object.assign(ring.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
      const below = r.bottom + 14 + card.offsetHeight < window.innerHeight - 8;
      card.classList.remove('mid');
      card.style.top = below ? `${r.bottom + 14}px` : `${Math.max(8, r.top - 14 - card.offsetHeight)}px`;
    } else {
      ring.hidden = true;
      card.classList.add('mid');
      card.style.top = '';
    }
    if (st.done && f && st.done(f)) { go1(1); return; }
    raf = requestAnimationFrame(place);
  };
  const draw = () => {
    const st = TOUR[i];
    card.innerHTML = `<div class="tour-n">${i && i < TOUR.length - 1 ? `${i} of ${TOUR.length - 2}` : ''}</div><b>${esc(st.title)}</b><p>${esc(st.text)}</p>
      <div class="tour-a">${i < TOUR.length - 1 ? '<button class="btn sm" data-t="skip">Skip</button>' : ''}<span class="grow"></span>${i > 1 && i < TOUR.length - 1 ? '<button class="btn sm" data-t="back">Back</button>' : ''}<button class="btn sm primary" data-t="next">${esc(st.next || (st.done ? 'Skip this one' : 'Next'))}</button></div>`;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(place);
  };
  async function go1(d) {
    cancelAnimationFrame(raf);
    if (i === 0 && d > 0) {
      // the practice song: a verse of two empty bars (three would fold into one row), opened
      const p = await scratchProject();
      f = normFile({ id: FP.uid(), projectId: p.id, folderId: null, title: 'Practice song', created: Date.now(), updated: Date.now(), bpm: S.settings.bpm || 90, beat: { def: patternsSorted()[0]?.id || 'p-boombap', bars: {} }, sheet: [{ type: 'label', text: 'Verse' }, newBarRow(), newBarRow()] });
      syncSheet(f);
      S.files.push(f);
      await db.put('files', f);
      go(`#/e/${f.id}`);
      await new Promise((r) => setTimeout(r, 400));
      onLeave(() => { if (tour) end(); }); // leaving the song ends the tour
    }
    i += d;
    if (i >= TOUR.length) { end(); return; }
    draw();
  }
  card.addEventListener('click', (e) => {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    if (b.dataset.t === 'skip') { end(); toast('Tour skipped — Settings → Take the tour any time'); return; }
    go1(b.dataset.t === 'back' ? -1 : 1);
  });
  draw();
}
