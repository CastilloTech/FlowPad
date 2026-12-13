/* LosSoulx FlowPad — the Workshop: short drills that train one skill at a time, scored on this
 * device (no internet, no AI), with XP, crystal ranks, badges, personal bests and streak shields. */
'use strict';

// =====================================================================
// SKILLS, RANKS, LEVELS
// =====================================================================
const SKILLS = [
  { id: 'rhyme', name: 'Rhyme', icon: 'rhyme', blurb: 'Find the sounds, stack them, go multi' },
  { id: 'flow', name: 'Flow', icon: 'flow', blurb: 'Sit in the pocket and control your density' },
  { id: 'range', name: 'Range', icon: 'sparkle', blurb: 'Fresh words, no crutches' },
];
const SOON = [['Wordplay', 'Double meanings and punchlines'], ['Story', 'A whole story in four bars'], ['Delivery', 'Your takes, landed on the beat']];
/** Overall ranks, by total XP: each a crystal, each its own colour. */
const RANKS = [
  ['Quartz', 0, '#c9d3e0'], ['Amethyst', 150, '#a77bff'], ['Citrine', 400, '#ffc83d'], ['Topaz', 800, '#ff9a3d'],
  ['Sapphire', 1400, '#3d7bff'], ['Emerald', 2200, '#2fd47a'], ['Ruby', 3300, '#ff3d5e'], ['Diamond', 5000, '#bff4ff'],
];
/** XP a skill needs for levels 1–10. */
const LEVELS = [0, 30, 80, 150, 250, 380, 550, 760, 1000, 1300];

const wsNew = () => ({ id: 'workshop', xp: {}, bonus: 0, best: {}, runs: {}, badges: {}, days: {}, shields: 0, shielded: {}, sessions: 0, pbs: 0, drills: 0, today: null });
const saveWs = () => (S.ws.pending ? null : db.put('kv', S.ws)); // never over the saved one before it has loaded
S.ws = S.ws || { ...wsNew(), pending: true }; // until the saved one loads
const skill = (id) => SKILLS.find((s) => s.id === id);
const skillXp = (id) => S.ws.xp[id] || 0;
const totalXp = () => SKILLS.reduce((a, s) => a + skillXp(s.id), 0) + (S.ws.bonus || 0);
function skillLevel(id) {
  const x = skillXp(id);
  let l = 1;
  while (l < LEVELS.length && x >= LEVELS[l]) l++;
  return l;
}
/** Where a skill's XP sits within its level: { level, have, need } (need 0 at the top). */
function levelProgress(id) {
  const l = skillLevel(id), x = skillXp(id);
  return l >= LEVELS.length ? { level: l, have: 1, need: 0 } : { level: l, have: x - LEVELS[l - 1], need: LEVELS[l] - LEVELS[l - 1] };
}
function rankOf(xp = totalXp()) {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1][1]) i++;
  const [name, min, color] = RANKS[i], next = RANKS[i + 1];
  return { i, name, min, color, next: next ? { name: next[0], min: next[1], color: next[2] } : null };
}
const gem = (color, cls = '') => `<span class="gem ${cls}" style="--gem:${color}">${icon('gem')}</span>`;

// ---------- a seeded pick: the same drills and word all day ----------
const seedOf = (s) => [...s].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 7);
const pickBy = (arr, s) => arr[seedOf(s) % arr.length];
const pickAny = (arr) => arr[Math.floor(Math.random() * arr.length)];

// =====================================================================
// WORDS AND SOUNDS — what the drills score with
// =====================================================================
const SEEDS = ['night', 'flame', 'gold', 'pain', 'time', 'street', 'dream', 'soul', 'crown', 'stone', 'rain', 'game', 'light', 'cold', 'smoke', 'grind', 'home', 'sky', 'wave', 'throne', 'cash', 'real', 'block', 'sun', 'ride', 'deep', 'fast', 'mind', 'play', 'fight', 'way', 'true', 'high', 'stack', 'top', 'loud', 'bread', 'heat', 'blade', 'chain'];
const DAILY = ['pressure', 'shadow', 'mirror', 'thunder', 'hunger', 'vision', 'danger', 'silence', 'legend', 'ocean', 'highway', 'paper', 'hustle', 'winter', 'diamond', 'motion', 'freedom', 'power', 'crimson', 'rocket', 'pocket', 'summit', 'venom', 'phantom', 'canvas', 'harbor', 'compass', 'lantern', 'furnace', 'marble', 'velvet', 'anchor', 'engine', 'prison', 'gravity', 'midnight', 'concrete', 'empire', 'kingdom', 'satellite'];
const FILLER = ['yeah', 'uh', 'like', 'really', 'literally', 'basically', 'honestly', 'baby', 'yo', 'ayy', 'okay', 'gotta', 'wanna', 'gonna', 'thing', 'stuff', 'whatever'];
const dailyWord = () => pickBy(DAILY, `${dayKey()}:word`);

const wordsIn = (l) => l.match(/[A-Za-z'’]+/g) || [];
const contentWords = (l) => wordsIn(l).map((w) => w.toLowerCase()).filter((w) => w.length > 2 && !STOP.has(w));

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
/** Words in line i that rhyme with a different word in it or the lines either side. */
function rhymingWords(lines, i) {
  const near = [lines[i - 1], lines[i], lines[i + 1]].filter(Boolean).flatMap(contentWords);
  return contentWords(lines[i]).filter((w) => near.some((x) => x !== w && rhymeMatch(w, x) === 2));
}
/** How fresh the words are: distinct ones over all of them (the little ones left out). */
function freshness(lines) {
  const all = lines.flatMap(contentWords);
  return all.length ? new Set(all).size / all.length : 0;
}
/** The words you lean on most across everything you've written (used 4 times or more). */
function crutchWords() {
  const counts = new Map();
  for (const f of S.files) for (const w of contentWords(f.text)) counts.set(w, (counts.get(w) || 0) + 1);
  const yours = [...counts].filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([w]) => w);
  return [...new Set([...yours, ...FILLER])];
}
/** A pattern's kick, snare and clap steps (of 16). */
const drumsOf = (p) => new Set(range(16).filter((x) => ['kick', 'snare', 'clap'].some((t) => p.steps[t] && p.steps[t][x])));
/**
 * How a line sits on the drums: fitted the way "Fit to the beat" fits it, how many of its stressed
 * syllables land on a kick or snare (out of as many as could). null for an empty line.
 */
function pocketOf(text, drums) {
  const n = sylPieces(text).length;
  if (!n) return null;
  if (n > 16) return { n, on: 0, of: 1, over: true };
  const packed = spreadCells(text, 'pack', 16), v = barView(packed);
  const stress = packed.map((c, k) => (c.trim() ? v.cls[k] === 's1' : null)).filter((x) => x !== null);
  const steps = FP.cadence.fit(stress, drums) || [];
  const st = stress.filter(Boolean).length;
  return { n, st, on: steps.filter((k, i) => stress[i] && drums.has(k)).length, of: Math.min(st, drums.size) };
}
const clock = (secs) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
const pct = (x) => Math.round(clamp(x, 0, 1) * 100);

// =====================================================================
// THE DRILLS — each: a setup for the level you're at, a check of every line as you write it, and
// a score out of 100 with what it saw. `kind: 'bars'` drills count toward the rule of 100.
// =====================================================================
const DRILLS = [
  {
    id: 'chain', skill: 'rhyme', name: 'Rhyme chain', kind: 'chain',
    blurb: 'As many rhymes as you can on one word, against the clock',
    setup: (lv) => ({ seed: pickAny(SEEDS), secs: lv >= 5 ? 45 : 60, goal: 10 + lv }),
    prompt: (s) => `Rhyme with <b class="drl-seed">${esc(s.seed)}</b>. ${s.secs} seconds — the clock starts with your first word. Space or Enter after each one.`,
    score(found, s) {
      const perfect = found.filter((x) => x.m === 2).length, slant = found.filter((x) => x.m === 1).length, misses = found.filter((x) => !x.m).length;
      return {
        score: pct((perfect + slant / 2) / s.goal),
        notes: [`${plural(perfect, 'rhyme')} on “${s.seed}”${slant ? `, ${slant} slant` : ''}`, `Aim: ${s.goal} for a full score`, misses ? `${plural(misses, 'word')} that didn’t rhyme` : 'Every word rhymed'],
        stats: { rhymes: perfect },
      };
    },
  },
  {
    id: 'onesound', skill: 'rhyme', name: 'One sound', kind: 'bars',
    blurb: 'Every bar ends on the same sound — no repeats',
    setup: (lv) => ({ seed: pickAny(SEEDS), bars: lv >= 7 ? 12 : lv >= 4 ? 8 : 6 }),
    prompt: (s) => `Write ${s.bars} bars that all end on the sound of <b class="drl-seed">${esc(s.seed)}</b>. A different end word each time.`,
    live(text, s, lines, i) {
      const w = lastWordOf(text), m = rhymeMatch(w, s.seed);
      if (syl.clean(w) === syl.clean(s.seed)) return { mark: 'no', note: `Not “${w}” itself — a word that rhymes with it` };
      const used = lines.slice(0, i).some((l) => syl.clean(lastWordOf(l)) === syl.clean(w));
      if (used) return { mark: 'no', note: `“${w}” again` };
      return m === 2 ? { mark: 'ok', note: 'On the sound', end: true } : m === 1 ? { mark: 'part', note: 'Slant', end: true } : { mark: 'no', note: `“${w}” is off the sound` };
    },
    score(lines, s) {
      const seen = new Set();
      let pts = 0, hit = 0, slant = 0;
      for (const l of lines) {
        const w = syl.clean(lastWordOf(l));
        if (seen.has(w)) continue;
        seen.add(w);
        const m = rhymeMatch(w, s.seed);
        if (m === 2) { pts += 1; hit++; } else if (m === 1) { pts += 0.5; slant++; }
      }
      return { score: pct(pts / s.bars), notes: [`${hit} of ${s.bars} bars end on “${s.seed}”${slant ? `, ${slant} slant` : ''}`, `${seen.size} different end words`], stats: syl.stats(lines) };
    },
  },
  {
    id: 'multi', skill: 'rhyme', name: 'Multi hunt', kind: 'bars',
    blurb: 'Rhymes over two or three syllables, packed in',
    setup: (lv) => ({ bars: lv >= 5 ? 6 : 4 }),
    prompt: (s) => `Write ${s.bars} bars with multi-syllable rhymes — “pen tight / then fight”, “pressure / measure”. Rhyme inside the bars, not just at the end.`,
    live(text, s, lines, i) {
      const r = rhymingWords(lines, i).length;
      return r >= 2 ? { mark: 'ok', note: `${r} rhyming words` } : r ? { mark: 'part', note: '1 rhyming word' } : { mark: '', note: `${syl.count(text)} syllables` };
    },
    score(lines, s) {
      const st = syl.stats(lines), aim = Math.ceil(s.bars / 2);
      return {
        score: Math.round(60 * clamp(st.multis / aim, 0, 1) + 40 * clamp(st.density / 0.35, 0, 1)),
        notes: [`${plural(st.multis, 'multi')} (aim: ${aim})`, `${pct(st.density)}% of your words rhyme (aim: 35%)`],
        stats: st,
      };
    },
  },
  {
    id: 'pocket', skill: 'flow', name: 'Pocket', kind: 'bars', beat: true,
    blurb: 'Land your stressed syllables on the kicks and snares',
    setup: (lv) => {
      const pats = patternsSorted().filter((p) => p.id !== 'p-blank' && drumsOf(p).size);
      const p = pickAny(pats.length ? pats : S.patterns);
      return { pat: p.id, bpm: p.bpm || 90, bars: lv >= 5 ? 8 : 4 };
    },
    prompt: (s) => { const p = pattern(s.pat); return `Write ${s.bars} bars for <b class="drl-seed">${esc(p ? p.name : 'the beat')}</b> at ${s.bpm} BPM. Play it, then write so the words you stress fall on the kicks and snares. 8–16 syllables a bar.`; },
    live(text, s) {
      const p = pocketOf(text, drumsOf(pattern(s.pat)));
      if (!p) return { mark: '', note: '' };
      if (p.over) return { mark: 'no', note: `${p.n} syllables — too many for one bar` };
      const ok = (p.of ? p.on / p.of : 0.5) * Math.min(1, p.n / 8);
      return { mark: ok >= 0.8 ? 'ok' : ok >= 0.5 ? 'part' : 'no', note: `${p.n} syl · ${p.on}/${p.of || 0} stresses on the drums` };
    },
    score(lines, s) {
      const d = drumsOf(pattern(s.pat));
      const per = lines.map((l) => { const p = pocketOf(l, d); return !p || p.over ? 0 : (p.of ? p.on / p.of : 0.5) * Math.min(1, p.n / 8); });
      const sum = per.reduce((a, x) => a + x, 0), on = per.filter((x) => x >= 0.8).length;
      return { score: pct(sum / s.bars), notes: [`${on} of ${s.bars} bars sit in the pocket`, per.some((x, i) => sylPieces(lines[i]).length > 16) ? 'Some bars had more than 16 syllables — too many to land' : 'Every bar fits in one bar of the beat'], stats: {} };
    },
  },
  {
    id: 'steady', skill: 'flow', name: 'Steady', kind: 'bars',
    blurb: 'Hold the same syllable count, bar after bar',
    setup: (lv) => ({ target: 9 + Math.floor(Math.random() * 6), bars: lv >= 5 ? 12 : 8, tol: lv >= 7 ? 0 : 1 }),
    prompt: (s) => `Write ${s.bars} bars of <b class="drl-seed">${s.target} syllables</b> each${s.tol ? ' (one either way is fine)' : ' — exactly'}. Same length, same pocket.`,
    live(text, s) {
      const n = syl.count(text), off = Math.abs(n - s.target);
      return { mark: off <= s.tol ? 'ok' : off <= s.tol + 1 ? 'part' : 'no', note: `${n} / ${s.target} syllables` };
    },
    score(lines, s) {
      const offs = lines.map((l) => Math.abs(syl.count(l) - s.target));
      const pts = offs.reduce((a, o) => a + (o <= s.tol ? 1 : o <= s.tol + 1 ? 0.5 : 0), 0);
      return { score: pct(pts / s.bars), notes: [`${offs.filter((o) => o <= s.tol).length} of ${s.bars} bars on ${s.target}`, `Furthest off: ${Math.max(0, ...offs)}`], stats: {} };
    },
  },
  {
    id: 'switch', skill: 'flow', name: 'Switch-up', kind: 'bars',
    blurb: 'Slow bars, then fast ones — change your density on cue',
    setup: (lv) => ({ bars: 8, every: lv >= 5 ? 2 : 4 }),
    band: (s, i) => (Math.floor(i / s.every) % 2 === 0 ? [5, 9, 'slow'] : [13, 18, 'fast']),
    prompt: (s) => `Write 8 bars, switching every ${s.every}: <b class="drl-seed">slow</b> bars of 5–9 syllables, then <b class="drl-seed">fast</b> ones of 13–18.`,
    live(text, s, lines, i) {
      const [a, z, k] = this.band(s, i), n = syl.count(text);
      return n >= a && n <= z ? { mark: 'ok', note: `${n} syl · ${k}` } : { mark: Math.min(Math.abs(n - a), Math.abs(n - z)) <= 1 ? 'part' : 'no', note: `${n} syl · should be ${k} (${a}–${z})` };
    },
    hint(s, i) { const [a, z, k] = this.band(s, i); return `${k[0].toUpperCase()}${k.slice(1)}: ${a}–${z} syllables`; },
    score(lines, s) {
      const pts = lines.reduce((acc, l, i) => { const [a, z] = this.band(s, i), n = syl.count(l), off = n < a ? a - n : n > z ? n - z : 0; return acc + (off === 0 ? 1 : off === 1 ? 0.5 : 0); }, 0);
      return { score: pct(pts / s.bars), notes: [`${Math.round(pts)} of 8 bars at the right speed`], stats: {} };
    },
  },
  {
    id: 'daily', skill: 'range', name: 'Word of the day', kind: 'bars',
    blurb: 'Build four bars around today’s word',
    setup: () => ({ word: dailyWord(), bars: 4 }),
    prompt: (s) => `Today’s word is <b class="drl-seed">${esc(s.word)}</b>. Write 4 bars that use it — and rhyme around it.`,
    live(text, s, lines, i) {
      const has = wordsIn(text).some((w) => syl.clean(w).startsWith(s.word));
      const r = rhymingWords(lines, i).length;
      return { mark: has ? 'ok' : r ? 'part' : '', note: [has && `“${s.word}” ✓`, r && plural(r, 'rhyming word')].filter(Boolean).join(' · ') || `${syl.count(text)} syllables` };
    },
    score(lines, s) {
      const used = lines.some((l) => wordsIn(l).some((w) => syl.clean(w).startsWith(s.word)));
      const st = syl.stats(lines), fr = freshness(lines);
      return {
        score: Math.round((used ? 40 : 0) + 30 * clamp(st.density / 0.3, 0, 1) + 30 * clamp(fr / 0.85, 0, 1)),
        notes: [used ? `You used “${s.word}”` : `“${s.word}” never showed up`, `${pct(st.density)}% of your words rhyme`, `${pct(fr)}% of your words are different ones`],
        stats: st,
      };
    },
  },
  {
    id: 'fresh', skill: 'range', name: 'No crutches', kind: 'bars',
    blurb: 'Eight bars without your go-to words',
    setup: (lv) => ({ ban: crutchWords(), bars: lv >= 5 ? 12 : 8 }),
    prompt: (s) => `Write ${s.bars} bars without these: ${s.ban.slice(0, 8).map((w) => `<b class="drl-ban">${esc(w)}</b>`).join(' ')}${s.ban.length > 8 ? ' and the rest of the usual fillers' : ''}. Reach for words you don’t usually use.`,
    live(text, s) {
      const hits = wordsIn(text).map((w) => w.toLowerCase()).filter((w) => s.ban.includes(w));
      return hits.length ? { mark: 'no', note: `“${hits[0]}” is off-limits` } : { mark: 'ok', note: `${syl.count(text)} syllables · clean` };
    },
    score(lines, s) {
      const hits = lines.flatMap((l) => wordsIn(l).map((w) => w.toLowerCase()).filter((w) => s.ban.includes(w)));
      const fr = freshness(lines);
      return {
        score: Math.round(50 * clamp(1 - hits.length / s.bars, 0, 1) + 50 * clamp(fr / 0.85, 0, 1)),
        notes: [hits.length ? `${plural(hits.length, 'crutch word')}: ${[...new Set(hits)].slice(0, 4).join(', ')}` : 'Not one crutch word', `${pct(fr)}% of your words are different ones`],
        stats: {},
      };
    },
  },
];
const drill = (id) => DRILLS.find((d) => d.id === id);

// =====================================================================
// TODAY — three drills, one per skill, your weakest first. Picked once a day and kept.
// =====================================================================
function todayDrills() {
  const k = dayKey(), ws = S.ws;
  if (!ws.today || ws.today.day !== k) {
    const order = [...SKILLS].sort((a, b) => skillXp(a.id) - skillXp(b.id));
    ws.today = { day: k, ids: order.map((s) => pickBy(DRILLS.filter((d) => d.skill === s.id), `${k}:${s.id}`).id) };
    saveWs();
  }
  return ws.today.ids.map(drill).filter(Boolean);
}
const doneToday = () => (S.ws.days[dayKey()] || { done: [] }).done;

// =====================================================================
// BADGES
// =====================================================================
const BADGES = [
  ['first', 'First rep', 'Finish your first drill', (c) => c.ws.drills >= 1],
  ['flawless', 'Flawless', 'Score 100 on a drill', (c) => c.res && c.res.score >= 100],
  ['chain15', 'Chain reaction', '15 rhymes in one Rhyme chain', (c) => c.drill && c.drill.id === 'chain' && c.res.stats.rhymes >= 15],
  ['multi3', 'Multi', 'Three multi-syllable rhymes in one drill', (c) => c.res && c.res.stats.multis >= 3],
  ['session', 'Full session', 'Finish all three of today’s drills', (c) => c.ws.sessions >= 1],
  ['session7', 'Seven sessions', 'Finish seven full sessions', (c) => c.ws.sessions >= 7],
  ['pb10', 'Always better', 'Beat your best score 10 times', (c) => c.ws.pbs >= 10],
  ['daily80', 'Word of the day', 'Score 80 or more on Word of the day', (c) => c.drill && c.drill.id === 'daily' && c.res.score >= 80],
  ['level5', 'Halfway there', 'Get a skill to level 5', () => SKILLS.some((s) => skillLevel(s.id) >= 5)],
  ['allround', 'All-rounder', 'Every skill at level 3', () => SKILLS.every((s) => skillLevel(s.id) >= 3)],
  ['streak7', 'Seven days', 'Hit your bars-a-day target 7 days in a row', () => streak() >= 7],
  ['shield', 'Shielded', 'A streak shield saved your streak', (c) => !!c.shieldUsed],
  ['drills50', 'Fifty drills', 'Finish 50 drills', (c) => c.ws.drills >= 50],
];
/** Badges this moment earns (saved with the time they were earned). */
function checkBadges(ctx) {
  const ws = S.ws, got = [];
  for (const [id, , , test] of BADGES) {
    if (ws.badges[id]) continue;
    let ok = false;
    try { ok = !!test({ ws, ...ctx }); } catch (e) { ok = false; }
    if (ok) { ws.badges[id] = Date.now(); got.push(id); }
  }
  return got;
}
const badge = (id) => BADGES.find((b) => b[0] === id);

// =====================================================================
// STREAK SHIELDS — a full session earns one (two at most). A day you miss your bars target, one
// covers it, so the rule of 100 streak carries on. Spent on the next visit after the missed day.
// =====================================================================
function useShields() {
  const ws = S.ws;
  if (!ws || ws.pending || !ws.shields) return;
  const t = repTarget(), gaps = [];
  let k = addDays(dayKey(), -1);
  while (barsOn(k) < t && !ws.shielded[k] && gaps.length < ws.shields) { gaps.push(k); k = addDays(k, -1); }
  if (!gaps.length || (barsOn(k) < t && !ws.shielded[k])) return; // nothing to cover, or the streak had already ended
  gaps.forEach((g) => { ws.shielded[g] = true; });
  ws.shields -= gaps.length;
  const got = checkBadges({ shieldUsed: true });
  saveWs();
  toast(`Streak shield used — your ${streak()}-day streak lives${got.length ? ' · new badge' : ''}`);
}

// =====================================================================
// SCORING A RUN — XP (less for the same drill again today), personal bests, levels, the session
// =====================================================================
function award(d, res) {
  const ws = S.ws, k = dayKey(), day = ws.days[k] || (ws.days[k] = { done: [], xp: 0 });
  const again = day.done.filter((x) => x === d.id).length;
  const factor = [1, 0.6, 0.3][again] ?? 0.15;
  const prev = ws.best[d.id], beat = prev != null && res.score > prev;
  const xp = Math.round((res.score / 4) * factor) + (beat ? 5 : 0);
  const lvl0 = skillLevel(d.skill), rank0 = rankOf();
  ws.xp[d.skill] = skillXp(d.skill) + xp;
  if (prev == null || res.score > prev) ws.best[d.id] = res.score;
  if (beat) ws.pbs = (ws.pbs || 0) + 1;
  ws.runs[d.id] = (ws.runs[d.id] || 0) + 1;
  ws.drills = (ws.drills || 0) + 1;
  day.done.push(d.id);
  day.xp += xp;
  let session = false;
  if (!day.session && todayDrills().every((x) => day.done.includes(x.id))) {
    day.session = true;
    session = true;
    ws.sessions = (ws.sessions || 0) + 1;
    ws.bonus = (ws.bonus || 0) + 20;
    ws.shields = Math.min(2, (ws.shields || 0) + 1);
  }
  const lvl1 = skillLevel(d.skill), rank1 = rankOf();
  const badges = checkBadges({ drill: d, res });
  saveWs();
  return { xp, factor, prev, beat, levelUp: lvl1 > lvl0 ? lvl1 : 0, rankUp: rank1.i > rank0.i ? rank1 : null, session, badges };
}

// =====================================================================
// A DRILL, full screen: the prompt, numbered lines checked as you write, then the score
// =====================================================================
let drillOpen = null;
function runDrill(d, { session = false } = {}) {
  if (drillOpen) drillOpen.close(false);
  const sk = skill(d.skill), lv = skillLevel(d.skill), spec = d.setup(lv);
  const el = document.createElement('div');
  el.className = 'drl';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', d.name);
  el.innerHTML = `<div class="drl-top">
      <button class="icon-btn" data-x aria-label="Close">${icon('x')}</button>
      <div class="drl-tt"><b>${esc(d.name)}</b><span>${esc(sk.name)} · Level ${lv}</span></div>
      <span class="drl-clock" id="dclk"></span>
    </div>
    <div class="drl-body" id="dbody">
      <p class="drl-prompt">${d.prompt(spec)}</p>
      ${d.beat ? `<button class="btn drl-beat" id="dbeat">${icon('play', 'sm')}Play the beat</button>` : ''}
      <ol class="drl-lines" id="dlines"></ol>
      <div class="drl-cur"><span class="fm-n" id="dn">1</span><input id="din" class="drl-in" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="${d.kind === 'chain' ? 'enter' : 'next'}" placeholder="${d.kind === 'chain' ? 'Type a rhyme…' : 'Write bar 1…'}" aria-label="${d.kind === 'chain' ? 'A rhyme' : 'Your bar'}"></div>
      <p class="drl-hint" id="dhint"></p>
    </div>
    <div class="drl-foot"><span id="dprog"></span><button class="btn" id="dend">${d.kind === 'chain' ? 'Stop' : 'Finish'}</button></div>`;
  document.body.appendChild(el);
  document.body.classList.add('drl-on');
  const $d = (s) => el.querySelector(s);
  const inp = $d('#din'), list = $d('#dlines');
  const lines = [], found = [];
  let timer = 0, endAt = 0, finished = false, beatOn = false;

  // exact sounds from the online dictionary for what's written here: the marks redo themselves when they come
  const lookup = () => {
    const ws = [spec.seed, spec.word, ...lines.flatMap(wordsIn), ...found.map((x) => x.w)].filter(Boolean);
    S.searchWords = ws.join(' ');
    if (syl.online) syl.lookup(ws);
  };
  const onLex = () => { if (!finished) { if (d.kind === 'chain') found.forEach((x) => { x.m = rhymeMatch(x.w, spec.seed); }); draw(); } };
  window.addEventListener('fp:lexicon', onLex);

  function draw() {
    if (d.kind === 'chain') {
      list.className = 'drl-chips';
      list.innerHTML = found.map((x) => `<li class="drl-w ${x.m === 2 ? 'ok' : x.m === 1 ? 'part' : 'no'}">${esc(x.w)}</li>`).join('');
      const pts = found.reduce((a, x) => a + (x.m === 2 ? 1 : x.m === 1 ? 0.5 : 0), 0);
      $d('#dprog').textContent = `${pts} / ${spec.goal}`;
      return;
    }
    list.innerHTML = lines.map((l, i) => {
      const r = d.live ? d.live(l, spec, lines, i) : { mark: '', note: '' };
      let t = esc(l);
      if (r.end) { const w = lastWordOf(l), at = l.lastIndexOf(w); t = `${esc(l.slice(0, at))}<mark>${esc(w)}</mark>${esc(l.slice(at + w.length))}`; }
      return `<li class="drl-l ${r.mark || ''}"><span class="fm-n">${i + 1}</span><span class="drl-t">${t}</span><span class="drl-note">${esc(r.note || '')}</span></li>`;
    }).join('');
    const n = lines.length;
    $d('#dn').textContent = Math.min(n + 1, spec.bars);
    inp.placeholder = `Write bar ${Math.min(n + 1, spec.bars)}…`;
    $d('#dprog').textContent = `${n} / ${plural(spec.bars, 'bar')}`;
    $d('#dhint').textContent = d.hint ? d.hint(spec, n) : '';
    $d('#dend').disabled = !n;
    list.lastElementChild?.scrollIntoView({ block: 'nearest' });
  }

  // ---------- the rhyme chain: words, and the clock ----------
  function addWord(raw) {
    const w = syl.clean(raw.trim()).replace(/'/g, '');
    if (!w) return;
    if (!endAt) startClock();
    if (w === syl.clean(spec.seed) || found.some((x) => x.w === w)) { toast(`“${w}” — already got it`); return; }
    const m = rhymeMatch(w, spec.seed);
    found.push({ w, m });
    buzz(m === 2 ? 10 : 4);
    if (m === 2 && S.settings.sounds) audio.ui('land');
    lookup();
    draw();
  }
  function startClock() {
    endAt = Date.now() + spec.secs * 1000;
    const tick = () => {
      const left = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      const c = $d('#dclk');
      c.textContent = clock(left);
      c.classList.toggle('warn', left <= 10);
      if (!left) finish();
    };
    tick();
    timer = setInterval(tick, 250);
  }

  // ---------- bars ----------
  function addLine(text) {
    const t = text.replace(/\s+/g, ' ').trim();
    if (!t || lines.length >= spec.bars) return;
    lines.push(t);
    buzz(8);
    lookup();
    draw();
    if (lines.length >= spec.bars) setTimeout(finish, 350);
  }
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); if (d.kind === 'chain') addWord(inp.value); else addLine(inp.value); inp.value = ''; return; }
    // backspace on an empty box: the last bar comes back to fix
    if (e.key === 'Backspace' && !inp.value && d.kind !== 'chain' && lines.length) { e.preventDefault(); inp.value = lines.pop(); draw(); }
  });
  inp.addEventListener('input', () => {
    if (d.kind !== 'chain') return;
    if (!endAt && inp.value.trim()) startClock();
    if (/\s/.test(inp.value)) { inp.value.split(/\s+/).filter(Boolean).forEach(addWord); inp.value = ''; }
  });
  inp.addEventListener('paste', (e) => {
    if (d.kind === 'chain') return;
    const txt = (e.clipboardData || window.clipboardData).getData('text');
    if (!/\n/.test(txt)) return;
    e.preventDefault();
    txt.split(/\r?\n/).forEach((x) => addLine(x));
  });

  // ---------- the beat (Pocket) ----------
  const beatBtn = $d('#dbeat');
  const setBeat = (on) => {
    beatOn = on;
    if (on) { const p = pattern(spec.pat); audio.play({ kind: 'drill', bpm: spec.bpm, getBar: () => p.steps, click: false }); } else audio.stop();
    if (beatBtn) beatBtn.innerHTML = `${icon(on ? 'stop' : 'play', 'sm')}${on ? 'Stop the beat' : 'Play the beat'}`;
  };
  if (beatBtn) beatBtn.addEventListener('click', () => { setBeat(!beatOn); inp.focus(); });

  // ---------- the score ----------
  function finish() {
    if (finished) return;
    if (d.kind === 'chain' ? !found.length : !lines.length) { close(); return; }
    finished = true;
    clearInterval(timer);
    if (beatOn) setBeat(false);
    if (inp.value.trim() && d.kind !== 'chain' && lines.length < spec.bars) lines.push(inp.value.trim());
    const res = d.kind === 'chain' ? d.score(found, spec) : d.score.call(d, lines, spec);
    res.score = clamp(Math.round(res.score), 0, 100);
    if (d.kind === 'bars') countBars(lines.length); // bars you wrote: they're reps
    const a = award(d, res);
    showResult(res, a);
  }

  function showResult(res, a) {
    const r = rankOf(), lp = levelProgress(d.skill), left = todayDrills().filter((x) => !doneToday().includes(x.id));
    const nextUp = session && left[0];
    $d('#dclk').textContent = '';
    el.classList.add('done');
    $d('#dbody').innerHTML = `<div class="drl-res">
      <div class="res-ring" style="--gem:${r.color};--p:${res.score}"><b>${res.score}</b><span>score</span></div>
      <p class="res-pb">${a.beat ? `${icon('sparkle', 'sm')}New best — up from ${a.prev}` : a.prev == null ? 'Your first score on this one' : `Your best: ${S.ws.best[d.id]}`}</p>
      <ul class="res-notes">${res.notes.filter(Boolean).map((n) => `<li>${esc(n)}</li>`).join('')}</ul>
      <div class="res-xp"><b>+${a.xp} XP</b><span>${esc(skill(d.skill).name)}${a.factor < 1 ? ' · less for the same drill again today' : ''}${a.beat ? ' · +5 for a new best' : ''}</span></div>
      <div class="res-lvl"><span>${esc(skill(d.skill).name)} · Level ${lp.level}</span><span class="reps-bar"><i style="width:${lp.need ? pct(lp.have / lp.need) : 100}%"></i></span></div>
      ${a.levelUp ? `<div class="res-up">${icon('sparkle')}<b>${esc(skill(d.skill).name)} level ${a.levelUp}</b><span>${a.levelUp >= 4 ? 'Harder drills from here' : 'Keep going'}</span></div>` : ''}
      ${a.rankUp ? `<div class="res-up rank">${gem(a.rankUp.color, 'big')}<b>${esc(a.rankUp.name)}</b><span>Your new rank</span></div>` : ''}
      ${a.session ? `<div class="res-up">${icon('shield')}<b>Session done</b><span>+20 XP and a streak shield (${S.ws.shields} of 2)</span></div>` : ''}
      ${a.badges.length ? `<div class="sec-h">New badge${a.badges.length > 1 ? 's' : ''}</div><div class="wsb">${a.badges.map((id) => { const b = badge(id); return `<span class="bdg on">${gem(r.color)}<b>${esc(b[1])}</b><small>${esc(b[2])}</small></span>`; }).join('')}</div>` : ''}
      ${d.kind === 'bars' ? `<div class="sec-h">Your bars</div><ul class="list res-bars">${lines.map((l, i) => `<li class="row"><span class="fm-n">${i + 1}</span><div class="row-main"><div class="row-t wrap">${esc(l)}</div></div><button class="icon-btn" data-bank="${i}" aria-label="Save bar ${i + 1} to the bar bank">${icon('bank')}</button></li>`).join('')}</ul>` : ''}
    </div>`;
    $d('.drl-foot').innerHTML = `<button class="btn" id="dagain">${icon('loop', 'sm')}Again</button>${nextUp ? `<button class="btn primary" id="dnext">Next: ${esc(nextUp.name)}</button>` : '<button class="btn primary" id="ddone">Done</button>'}`;
    $d('#dagain').addEventListener('click', () => runDrill(d, { session }));
    if (nextUp) $d('#dnext').addEventListener('click', () => runDrill(nextUp, { session: true }));
    else $d('#ddone').addEventListener('click', () => close());
    el.querySelectorAll('[data-bank]').forEach((b) => b.addEventListener('click', async () => {
      if (b.disabled) return;
      b.disabled = true;
      const bar = await bankAdd(spreadCells(lines[+b.dataset.bank], 'even', 16), { id: null, title: `Workshop · ${d.name}` });
      bar.tags = [skill(d.skill).name];
      await saveNow('bars', bar);
      b.classList.add('on');
      b.innerHTML = icon('check');
      buzz(8);
      toast('Saved to the bar bank');
    }));
    // the moment: a level, a rank, a session or a badge gets a little more
    const big = a.rankUp || a.levelUp || a.session || a.badges.length;
    buzz(big ? [20, 50, 20, 50, 40] : 12);
    if (S.settings.sounds) audio.ui(big ? 'bar' : 'save');
  }

  function close(redraw = true) {
    if (!drillOpen || drillOpen.el !== el) return;
    clearInterval(timer);
    if (beatOn) audio.stop();
    window.removeEventListener('fp:lexicon', onLex);
    S.searchWords = '';
    el.remove();
    document.body.classList.remove('drl-on');
    drillOpen = null;
    if (redraw && location.hash === '#/w') rerender();
  }
  $d('[data-x]').addEventListener('click', () => close());
  $d('#dend').addEventListener('click', () => { if (d.kind === 'chain' && !found.length) close(); else finish(); });
  drillOpen = { el, close };
  draw();
  if (d.kind === 'chain') { $d('#dprog').textContent = `0 / ${spec.goal}`; $d('#dclk').textContent = clock(spec.secs); }
  setTimeout(() => inp.focus(), 60);
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && drillOpen && !openSheets.length) drillOpen.close(); });
window.addEventListener('hashchange', () => { if (drillOpen) drillOpen.close(false); });

// =====================================================================
// THE WORKSHOP PAGE
// =====================================================================
function rankCard() {
  const xp = totalXp(), r = rankOf(xp), st = streak(), sh = S.ws.shields || 0;
  const to = r.next ? pct((xp - r.min) / (r.next.min - r.min)) : 100;
  return `<button class="wsr" data-a="wsranks" style="--gem:${r.color}" aria-label="Rank ${r.name}, ${xp} XP. See every rank.">
    ${gem(r.color, 'big')}
    <span class="wsr-m"><span class="wsr-t">Rank</span><b>${esc(r.name)}</b><span class="wsr-s">${xp.toLocaleString()} XP${r.next ? ` · ${(r.next.min - xp).toLocaleString()} to ${esc(r.next.name)}` : ' · the top'}</span>
    <span class="reps-bar"><i style="width:${to}%;background:var(--gem)"></i></span>
    <span class="wsr-s">${icon('flame', 'sm')}${st ? `${plural(st, 'day')} in a row` : 'No streak yet'} · ${icon('shield', 'sm')}${sh} shield${sh === 1 ? '' : 's'}</span></span>
  </button>`;
}
function drillRow(d, done) {
  const best = S.ws.best[d.id], sk = skill(d.skill);
  return `<li class="row${done ? ' wsd-done' : ''}" data-a="wsd" data-id="${d.id}"><span class="row-ic accent">${icon(sk.icon)}</span><div class="row-main"><div class="row-t">${esc(d.name)}</div><div class="row-s">${esc(sk.name)} · ${esc(d.blurb)}${best != null ? ` · best ${best}` : ''}</div></div>${done ? `<span class="wsd-ck">${icon('check')}</span>` : `<span class="icon-btn" aria-hidden="true">${icon('play', 'sm')}</span>`}</li>`;
}

function Workshop() {
  useShields();
  setTop({ back: '#/', title: 'Workshop', sub: 'Drills, one skill at a time' });
  const today = todayDrills(), done = doneToday(), n = today.filter((x) => done.includes(x.id)).length;
  const got = BADGES.filter((b) => S.ws.badges[b[0]]).length, r = rankOf();
  view.innerHTML = `<div class="page no-tabs ws">
    ${rankCard()}
    <div class="sec-h">Today <span class="count">${n} / 3</span><span class="grow"></span><span class="ws-word">Word: <b>${esc(dailyWord())}</b></span></div>
    <ul class="list">${today.map((d) => drillRow(d, done.includes(d.id))).join('')}</ul>
    <button class="btn primary block ws-go" data-a="wsgo" ${n >= 3 ? 'disabled' : ''}>${n >= 3 ? `${icon('check', 'sm')}Today’s session is done` : `${icon('play', 'sm')}${n ? `Continue · ${3 - n} left` : 'Start today’s session'}`}</button>
    <div class="sec-h">Skills</div>
    ${SKILLS.map((s) => { const lp = levelProgress(s.id); return `<div class="wsk">
      <div class="wsk-h"><span class="row-ic accent">${icon(s.icon)}</span><div class="grow"><b>${esc(s.name)}</b><span>${esc(s.blurb)}</span></div><span class="wsk-l">Lv <b>${lp.level}</b></span></div>
      <span class="reps-bar"><i style="width:${lp.need ? pct(lp.have / lp.need) : 100}%"></i></span>
      <span class="wsk-x">${lp.need ? `${lp.have} / ${lp.need} XP to level ${lp.level + 1}` : 'Top level'}</span>
      <ul class="list">${DRILLS.filter((d) => d.skill === s.id).map((d) => drillRow(d, false)).join('')}</ul>
    </div>`; }).join('')}
    <div class="sec-h">Coming with the coach</div>
    <ul class="list ws-soon">${SOON.map(([t, s]) => `<li class="row"><span class="row-ic">${icon('lock')}</span><div class="row-main"><div class="row-t">${esc(t)}</div><div class="row-s">${esc(s)}</div></div></li>`).join('')}</ul>
    <div class="sec-h">Badges <span class="count">${got} / ${BADGES.length}</span></div>
    <div class="wsb">${BADGES.map(([id, name, how]) => `<button class="bdg${S.ws.badges[id] ? ' on' : ''}" data-a="wsbdg" data-id="${id}" aria-label="${esc(name)}: ${esc(how)}${S.ws.badges[id] ? ' — earned' : ''}">${S.ws.badges[id] ? gem(r.color) : `<span class="gem off">${icon('lock')}</span>`}<b>${esc(name)}</b><small>${esc(how)}</small></button>`).join('')}</div>
    <p class="src">Drills are scored on this device, from the syllables, stresses and rhyme sounds of what you write. Bars you write here count toward your rule of 100.</p>
  </div>`;
  VA.wsgo = () => { const left = todayDrills().filter((x) => !doneToday().includes(x.id)); if (left[0]) runDrill(left[0], { session: true }); };
  VA.wsd = (el) => { const d = drill(el.dataset.id); if (d) runDrill(d, { session: todayDrills().includes(d) }); };
  VA.wsbdg = (el) => { const b = badge(el.dataset.id); if (b) toast(S.ws.badges[b[0]] ? `${b[1]} — earned ${ago(S.ws.badges[b[0]])}` : `${b[1]}: ${b[2]}`); };
  VA.wsranks = () => {
    const xp = totalXp();
    sheet({
      title: 'Ranks',
      html: `<p class="msg">Every drill earns XP for its skill; a full session adds 20. Your rank comes from all of it.</p>
        <ul class="list ranks">${RANKS.map(([name, min, color], i) => `<li class="row${rankOf(xp).i === i ? ' on' : ''}${xp >= min ? '' : ' dim'}">${gem(color)}<div class="row-main"><div class="row-t">${esc(name)}</div><div class="row-s">${min.toLocaleString()} XP</div></div>${rankOf(xp).i === i ? `<span class="stp st-done">You</span>` : ''}</li>`).join('')}</ul>`,
    });
  };
}

/** The home screen's way in: your rank and today's drills. */
function workshopRow() {
  useShields();
  const r = rankOf(), n = todayDrills().filter((x) => doneToday().includes(x.id)).length;
  return `<li class="row" data-go="#/w"><span class="row-ic">${gem(r.color)}</span><div class="row-main"><div class="row-t">Workshop</div><div class="row-s">${esc(r.name)} · ${n >= 3 ? 'today’s drills done ✓' : `${n} of 3 drills today`}</div></div></li>`;
}

/** A backup's Workshop merged into this one: the better of each. */
function mergeWs(a, b) {
  const m = { ...wsNew(), ...a };
  for (const s of SKILLS) m.xp[s.id] = Math.max(a.xp[s.id] || 0, (b.xp || {})[s.id] || 0);
  for (const [k, v] of Object.entries(b.best || {})) m.best[k] = Math.max(m.best[k] ?? 0, v);
  for (const [k, v] of Object.entries(b.runs || {})) m.runs[k] = Math.max(m.runs[k] || 0, v);
  m.badges = { ...(b.badges || {}), ...a.badges };
  m.days = { ...(b.days || {}), ...a.days };
  m.shielded = { ...(b.shielded || {}), ...a.shielded };
  for (const k of ['bonus', 'shields', 'sessions', 'pbs', 'drills']) m[k] = Math.max(a[k] || 0, b[k] || 0);
  return m;
}
