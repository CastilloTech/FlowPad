/* LosSoulx FlowPad — start-up: load the library, seed a first song, then route. */
'use strict';

// =====================================================================
// BOOT
// =====================================================================
async function seedWelcome() {
  const now = Date.now();
  const p = { id: FP.uid(), name: 'My First Project', created: now, updated: now };
  const verses = { id: FP.uid(), projectId: p.id, name: 'Verses', created: now, updated: now };
  const hooks = { id: FP.uid(), projectId: p.id, name: 'Hooks', created: now, updated: now };
  const f = normFile({
    id: FP.uid(), projectId: p.id, folderId: verses.id, title: 'Late Night', created: now, updated: now, bpm: 90,
    text: '[Verse 1]\nLate night, pen tight, city lights glow\nEvery single syllable is counted in the flow\nKick on the one and the snare on the two\nEvery word I write is a window into you\n\n[Hook]\nSay it how I feel it, let the rhythm take control\nPressure make a diamond, every bar a piece of soul',
    beat: { def: 'p-boombap', bars: { 7: 'p-lofi', 8: 'p-lofi' } },
    bank: ['midnight', 'city lights', 'pressure', 'diamond'],
  });
  for (const [s, o] of [['projects', p], ['folders', verses], ['folders', hooks], ['files', f]]) await db.put(s, o);
}

async function load() {
  const kv = await db.all('kv');
  if (!kv.find((x) => x.id === 'seeded')) {
    await seedWelcome();
    await db.put('kv', { id: 'seeded' });
  }
  const [projects, folders, files, patterns] = await Promise.all(['projects', 'folders', 'files', 'patterns'].map((s) => db.all(s)));
  const st = kv.find((x) => x.id === 'settings');
  S.templates = (kv.find((x) => x.id === 'templates') || {}).list || [];
  // rhythms saved before Rhythm went: kept, as templates
  const fl = kv.find((x) => x.id === 'flows');
  if (fl && fl.list && fl.list.length) {
    S.templates = [...S.templates, ...flowsAsTemplates(fl.list, S.templates)];
    await db.put('kv', { id: 'templates', list: S.templates });
    await db.del('kv', 'flows');
  }
  S.phrases = (kv.find((x) => x.id === 'phrases') || {}).list || [];
  const rp = kv.find((x) => x.id === 'reps');
  S.reps = rp && rp.days ? rp : { id: 'reps', days: {}, start: null };
  S.bars = await db.all('bars');
  // the beat library: how many, and a light list of each (the blobs stay in the database)
  const beats = await db.all('beats');
  S.beatN = beats.length;
  S.beatsLite = [];
  beats.forEach(beatLite);
  getBeatLog(); // how far off the suggested cuts usually are
  if (st) Object.assign(S.settings, st);
  S.projects = projects;
  // the old "Scratchpad" (where new songs went) is now just Songs
  for (const p of projects) if (!p.kind && p.name === 'Scratchpad') { p.name = 'Songs'; p.kind = 'songs'; db.put('projects', p); }
  S.folders = folders;
  S.files = files.map(normFile);
  S.patterns = patterns;
  if (!S.patterns.length) {
    const now = Date.now();
    S.patterns = PRESETS.map((p, i) => ({
      id: p.id, name: p.name, bpm: p.bpm, order: i, created: now + i, updated: now,
      steps: Object.fromEntries(TRACKS.map((t) => [t.id, [...(p.s[t.id] || '0'.repeat(16))].map(Number)])),
    }));
    await Promise.all(S.patterns.map((p) => db.put('patterns', p)));
  }
}

syl.setCorpus(() => (S.cur ? `${S.cur.text}\n${S.cur.bank.join(' ')}` : S.searchWords || '')); // out of a song: what a rhyme search compares
// the words of every song, and of their briefs (so a brief's words come up as rhymes offline too)
words.setCorpus(() => S.files.map((f) => (f.brief ? `${f.text}\n${[f.brief.topic, f.brief.hook, ...(f.brief.words || []), ...(f.brief.rel || [])].join(' ')}` : f.text)).join('\n'));

(async function init() {
  try {
    await load();
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="page">${empty('x', 'Storage unavailable', 'FlowPad saves to your browser’s storage (IndexedDB), which seems to be blocked — private browsing can cause this.')}</div>`;
    return;
  }
  syl.online = S.settings.online;
  S.settings.opens = (S.settings.opens || 0) + 1;
  saveSettings();
  applyTheme();
  route();
  protectStorage(); // in the background: some browsers ask first
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
