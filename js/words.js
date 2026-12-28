/* FlowPad — rhyme suggestions and word associations.
 * Online: Datamuse (free, no key). Offline: a built-in word pool plus every word
 * you've written, matched by rhyme key; and curated theme lists.
 */
(() => {
  'use strict';
  /** @type {any} */
  const FP = (window.FP = window.FP || {});
  const API = 'https://api.datamuse.com/words';
  const mem = new Map();

  const POOL = `flow glow go show know low slow throw grow snow blow though pro dough bro toe row crow owe below ago radio video tornado
day way say play stay pay weigh away today okay display replay decay betray relay spray gray pray stray
night light right fight might sight bright tight write height flight kite white bite quite ice twice nice price dice rice vice advice paradise
time rhyme crime climb prime dime mind grind find kind blind behind line fine mine shine sign design divine wine spine decline
fire higher liar buyer desire empire entire inspire wire tire retire
real feel deal steal heal meal wheel reveal appeal seal kneel still will kill skill thrill chill bill hill fill ill spill
money honey funny sunny
street beat heat feet meet seat sweet complete defeat repeat elite concrete retreat
dream team seem scheme beam stream supreme extreme
game fame name same flame shame claim frame aim blame came
pain rain chain gain brain train lane main plane remain insane vein champagne campaign
cash stash flash crash dash splash smash trash clash
gold hold cold told bold soul whole roll control goal role patrol console
king ring thing bring sing sting swing wing spring everything nothing something
love above glove dove shove
heart start part art apart smart chart dark mark spark park shark
lost cost boss toss cross gloss floss
city pity gritty witty pretty
hustle muscle struggle trouble double bubble rubble puzzle
stack track back black attack jack crack pack sack lack rap cap map gap trap slap snap clap
block clock lock rock stock shock knock top drop stop pop shop hop cop
war more floor door store four core pour score roar shore before explore
life knife wife strife
lie die cry sky fly high why try goodbye alive survive drive arrive thrive five
hood good could would should stood understood
town down crown frown around sound ground found bound pound round
pen ten men then again when friend end send spend bend trend blend defend
bless less mess press stress test best rest chest west quest guess success
fear near clear year here career appear sincere
truth youth proof roof
cool school pool rule fool tool jewel cruel
blue true through do who you crew view new few knew
moon soon tune noon spoon balloon
zone phone home alone stone throne bone grown known shown own
hate great late state wait weight gate fate plate straight
fast last past blast cast
loud proud cloud crowd allowed
voice choice noise boys toys
dollar holler collar scholar
paper later hater greater player
power hour tower shower flower
bars stars cars scars guitars
verse worse first thirst burst curse nurse purse
word bird heard third nerd absurd
world girl curl pearl swirl
hurt dirt shirt alert
earth worth birth
learn burn turn earn return
free me see be we three tree key agree degree sea
hands stands plans fans bands lands
mic bike like strike hype type`.split(/\s+/);

  const THEMES = {
    money: 'cash bread paper stacks bands racks rich wealth bank dollars green profit gold hustle grind invest riches commas vault safe',
    love: 'heart passion devotion romance kiss trust soul forever desire embrace loyalty angel crush feelings flame promise',
    street: 'block corner city concrete hood alley pavement sirens hustle curb avenue traffic graffiti streetlights project',
    grind: 'hustle work sweat focus pressure climb goals discipline ambition drive patience sacrifice overtime vision',
    night: 'moon stars dark shadows midnight neon dreams silence black insomnia city lights late',
    pain: 'scars tears hurt broken storm wounds rain struggle loss ache darkness heavy bleed healing',
    victory: 'crown throne champion trophy glory win king top legend triumph gold fame podium',
    fire: 'flame heat burn smoke blaze ashes spark lit inferno ember torch wildfire',
    time: 'clock hours seconds past future legacy moment forever history now hourglass',
    ocean: 'waves tide deep current salt shore drown blue sail storm horizon',
    family: 'mama blood home brother sister roots legacy kin protect pops grandma',
    freedom: 'chains wings sky escape open road liberty break loose fly',
  };

  function online() { return FP.syl.online && navigator.onLine !== false; }

  function dm(params) {
    const qs = new URLSearchParams(params).toString();
    if (mem.has(qs)) return mem.get(qs);
    if (!online()) return Promise.reject(new Error('offline'));
    const p = fetch(`${API}?${qs}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))));
    mem.set(qs, p);
    p.catch(() => mem.delete(qs));
    return p;
  }

  const good = (w) => /^[a-z][a-z' -]*$/i.test(w);
  const shape = (arr, exclude) =>
    arr.filter((r) => good(r.word) && r.word !== exclude)
      .map((r) => ({ word: r.word, n: r.numSyllables || FP.syl.count(r.word) }));

  let corpus = () => '';
  const keyCache = new Map();
  const keyOf = (w) => { let k = keyCache.get(w); if (k == null) { k = FP.syl.rhymeKey(w); keyCache.set(w, k); } return k; };
  window.addEventListener('fp:lexicon', () => keyCache.clear());

  function offlineRhymes(word, kind) {
    const w = FP.syl.clean(word);
    const mine = (corpus().toLowerCase().replace(/’/g, "'").match(/[a-z']{2,}/g) || []).map(FP.syl.clean);
    const cands = [...new Set([...POOL, ...mine])].filter((c) => c && c !== w);
    const k = keyOf(w);
    const v = FP.syl.vowelKey(w);
    let list;
    if (kind === 'perfect') list = cands.filter((c) => keyOf(c) === k);
    else if (kind === 'near') list = cands.filter((c) => keyOf(c) !== k && FP.syl.vowelKey(c) === v);
    else list = cands.filter((c) => c.slice(-2) === w.slice(-2) || (c[0] === w[0] && keyOf(c) === k));
    return list.slice(0, 80).map((c) => ({ word: c, n: FP.syl.count(c) }));
  }

  async function rhymes(word, kind = 'perfect') {
    const w = FP.syl.clean(word);
    if (!w) return { list: [], source: 'none' };
    const key = { perfect: 'rel_rhy', near: 'rel_nry', sound: 'sl' }[kind] || 'rel_rhy';
    try {
      const res = await dm({ [key]: w, md: 's', max: 150 });
      const list = shape(res, w);
      if (list.length) return { list, source: 'online' };
    } catch (e) { /* fall through to offline */ }
    return { list: offlineRhymes(w, kind), source: 'offline' };
  }

  // ---------- multi-syllable rhymes: the same vowel sounds over two or three syllables ----------
  // "pen tight" → "then fight", "ten nights", "excite": what makes a multi is the vowels lining up
  // (EH-AY), with the last syllable rhyming best of all. Candidates are single words with the whole
  // vowel pattern, or two words — the first carrying the first vowel(s), the second rhyming on the rest.

  /** A word's vowel sounds: from a Datamuse pronunciation when there is one, else our own reading. */
  function vowelsOf(w, pron) {
    if (pron) return pron.split(' ').filter((p) => /\d$/.test(p)).map((p) => p.replace(/\d$/, ''));
    return FP.syl.wordInfo(w).syls.map((s) => s.v);
  }
  const pronOf = (r) => ((r.tags || []).find((t) => t.startsWith('pron:')) || '').slice(5).trim();
  /** How common a word is (uses per million words), from Datamuse's tags; null if not given. */
  const freqOf = (r) => { const t = (r.tags || []).find((x) => x.startsWith('f:')); return t ? +t.slice(2) : null; };

  /** A word's syllables as { v (vowel), s (stress) }: from a pronunciation if given, else our own reading. */
  function sylsOf(w, pron) {
    if (pron) return pron.split(' ').filter((p) => /\d$/.test(p)).map((p) => ({ v: p.slice(0, -1), s: +p.slice(-1) === 1 ? 1 : 0 }));
    return FP.syl.wordInfo(w).syls;
  }
  /** The vowels a multi rhymes on: the last 3 (or 2) syllables of the words, starting on a stressed one. */
  function tailOf(ws, prons = {}) {
    const syls = ws.flatMap((w) => sylsOf(w, prons[w]));
    if (syls.length < 2) return null;
    for (const L of [3, 2]) if (syls.length >= L && syls[syls.length - L].s === 1) return syls.slice(-L).map((s) => s.v);
    return syls.slice(-2).map((s) => s.v);
  }

  async function multis(phrase) {
    const ws = String(phrase).trim().split(/\s+/).map(FP.syl.clean).filter(Boolean).slice(-3);
    if (!ws.length) return { list: [], source: 'none' };
    // how the words you're rhyming on are said: looked up when online, so the vowels are right
    const prons = {};
    try { (await Promise.all(ws.map((w) => dm({ sp: w, md: 'r', max: 1 })))).forEach((r, i) => { if (r[0] && r[0].word === ws[i]) prons[ws[i]] = pronOf(r[0]); }); } catch (e) { /* offline */ }
    const target = tailOf(ws, prons);
    if (!target || target.some((v) => !v)) return { list: [], source: 'none' };
    const last = ws[ws.length - 1], first = ws.length > 1 ? ws[ws.length - 2] : null;
    const cand = new Map(), freq = new Map(); // word → its vowels · how common it is
    const add = (w, pron, fr) => {
      if (!good(w) || w.includes(' ') || cand.has(w) || (fr != null && fr < 0.5)) return; // rare words read as typos
      if (ws.some((x) => w.startsWith(x) && w.length - x.length <= 2)) return; // "pressures" for "pressure"
      cand.set(w, vowelsOf(w, pron));
      freq.set(w, fr ?? 20);
    };
    let source = 'offline';
    try {
      const qs = [{ rel_rhy: last }, { rel_nry: last }, { sl: ws.join(' ') }];
      if (first) qs.push({ rel_rhy: first }, { rel_nry: first });
      const res = await Promise.all(qs.map((q) => dm({ ...q, md: 'rf', max: 200 })));
      res.flat().forEach((r) => add(r.word, pronOf(r), freqOf(r)));
      source = 'online';
    } catch (e) { /* offline: the pool and your words */ }
    const mine = (corpus().toLowerCase().replace(/’/g, "'").match(/[a-z']{2,}/g) || []).map(FP.syl.clean);
    [...POOL, ...mine].forEach((w) => add(w));
    ws.forEach((w) => cand.delete(w));

    const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
    const withVowels = (vs) => [...cand].filter(([, v]) => same(v, vs)).map(([w]) => w).sort((a, b) => freq.get(b) - freq.get(a)); // common words first
    const rhymesLast = (w) => keyOf(w) === keyOf(last);
    const out = [], seen = new Set([ws.join(' ')]);
    const push = (w) => { if (!seen.has(w)) { seen.add(w); out.push({ word: w, n: target.length, end: rhymesLast(w.split(' ').pop()) }); } };
    // one word with the whole pattern
    withVowels(target).forEach(push);
    // two words: each word that rhymes on the end gets a different word to lead in with
    for (let m = 1; m < target.length; m++) {
      const lead = withVowels(target.slice(0, m)).filter((w) => w.length >= 3 && freq.get(w) >= 2), ends = withVowels(target.slice(m)); // a real word to lead in with, not "le" or "n"
      if (!lead.length) continue;
      ends.sort((a, b) => rhymesLast(b) - rhymesLast(a)).slice(0, 30).forEach((e, i) => push(`${lead[i % lead.length]} ${e}`));
    }
    // the last syllable rhyming too reads best; then one word before two
    out.sort((a, b) => b.end - a.end || a.word.split(' ').length - b.word.split(' ').length);
    return { list: out.slice(0, 60).map(({ word, n }) => ({ word, n })), source };
  }

  // ---------- vowel matches: the same vowel sounds, other consonants (dawn → talk, lost, call) ----------
  /** Words with each vowel sound and different endings: their rhymes are that vowel's other words. */
  const SEEDS = {
    AA: 'hot stop lock job god bomb rob', AE: 'back cat man bad cash have last', AH: 'love cut run much gun stuck club',
    AO: 'talk call lost thought cause dog song off', AW: 'down out house loud now mouth', AY: 'night time mind life ride like eyes',
    EH: 'bed check get best then well friend', EY: 'day made take game rain face wait', IH: 'hit sick win still kid lift quick',
    IY: 'see keep need street dream feel peace', OW: 'go home road cold hope soul slow', OY: 'boy choice join noise',
    UH: 'good book push foot could', UW: 'blue move food soon truth cool choose', ER: 'word first burn heard earth girl hurt',
    AAR: 'car heart dark hard star smart', AOR: 'more door born force sport storm', EHR: 'care air there chair stairs',
    IHR: 'near fear clear beard years', AYR: 'fire higher tired hired', UHR: 'tour sure pure',
  };
  /**
   * Words whose vowels, from their stressed syllable on, are the word's own — the assonance that
   * rides along with rhymes. Perfect rhymes are left to the rhymes; these are the other words.
   * Returns { list: [{ word, n }], sound: "aw", source }.
   */
  async function vowels(word, { quick = false } = {}) {
    const w = FP.syl.clean(word).replace(/'/g, '');
    if (!w) return { list: [], sound: '', source: 'none' };
    // from a pronunciation: each vowel, and whether an R follows it ("more": M AO1 R)
    const sylsR = (x, pron) => {
      if (!pron) return null;
      const ph = pron.split(' ');
      return ph.map((p, i) => (/\d$/.test(p) ? { v: p.slice(0, -1), s: +p.slice(-1) === 1 ? 1 : 0, r: ph[i + 1] === 'R' } : null)).filter(Boolean);
    };
    const tailOfWord = (x, pron) => FP.syl.vowelTail(x, sylsR(x, pron) || undefined);
    let mine = tailOfWord(w), source = 'offline';
    const perfect = new Set();
    const cand = new Map(); // word → { tail, freq }
    const add = (x, pron, fr, min = 0.5) => {
      if (!good(x) || x.includes(' ') || x === w || cand.has(x) || (fr != null && fr < min)) return;
      cand.set(x, { tail: tailOfWord(x, pron), freq: fr ?? 20 });
    };
    try {
      const me = await dm({ sp: w, md: 'r', max: 1 });
      if (me[0] && me[0].word === w && pronOf(me[0])) mine = tailOfWord(w, pronOf(me[0]));
      const res = await Promise.all([{ rel_nry: w }, { sl: w }, { rel_rhy: w }].map((q) => dm({ ...q, md: 'rf', max: 200 })));
      res[2].forEach((r) => perfect.add(r.word)); // the dictionary's rhymes: those are the rhymes' job
      res.flat().forEach((r) => add(r.word, pronOf(r), freqOf(r)));
      source = 'online';
      // one vowel to match: the rhymes of words that have it with other endings (talk → walk, chalk)
      if (!quick && mine.length === 1 && SEEDS[mine[0]]) {
        const more = await Promise.all(SEEDS[mine[0]].split(' ').filter((x) => x !== w).map((x) => dm({ rel_rhy: x, md: 'rf', max: 60 }).catch(() => [])));
        more.flat().forEach((r) => add(r.word, pronOf(r), freqOf(r), 2)); // common words only: not "kong" or "saul"
      }
    } catch (e) { /* offline: the pool and your words */ }
    if (mine.length === 1 && SEEDS[mine[0]]) SEEDS[mine[0]].split(' ').forEach((x) => add(x, null, 50));
    const yours = (corpus().toLowerCase().replace(/’/g, "'").match(/[a-z']{2,}/g) || []).map(FP.syl.clean);
    [...POOL, ...yours].forEach((x) => add(x));
    const same = (a) => a.length === mine.length && a.every((v, i) => v === mine[i]);
    const k = keyOf(w);
    const list = [...cand].filter(([x, c]) => same(c.tail) && !perfect.has(x) && keyOf(x) !== k && !(x.startsWith(w) && x.length - w.length <= 2) && !(w.startsWith(x) && w.length - x.length <= 2))
      .sort((a, b) => b[1].freq - a[1].freq).slice(0, 80).map(([x]) => ({ word: x, n: FP.syl.count(x) }));
    return { list, sound: FP.syl.vowelText(mine), source };
  }

  async function associate(seed) {
    const s = String(seed).trim().toLowerCase();
    if (!s) return { groups: [], source: 'none' };
    try {
      const [trg, ml, adj, nouns] = await Promise.all([
        dm({ rel_trg: s, md: 's', max: 40 }),
        dm({ ml: s, md: 's', max: 40 }),
        dm({ rel_jjb: s, md: 's', max: 24 }),
        dm({ rel_jja: s, md: 's', max: 24 }),
      ]);
      const groups = [
        { title: 'Associated', list: shape(trg, s) },
        { title: 'Similar meaning', list: shape(ml, s) },
        { title: 'Describing words', list: shape(adj, s) },
        { title: 'Things it describes', list: shape(nouns, s) },
      ].filter((g) => g.list.length);
      if (groups.length) return { groups, source: 'online' };
    } catch (e) { /* offline */ }
    const hit = THEMES[s] ? s : Object.keys(THEMES).find((t) => THEMES[t].split(' ').includes(s));
    const groups = hit ? [{ title: `Theme · ${hit}`, list: THEMES[hit].split(' ').filter((x) => x !== s).map((x) => ({ word: x, n: FP.syl.count(x) })) }] : [];
    return { groups, source: 'offline' };
  }

  FP.words = {
    rhymes,
    multis,
    vowels,
    associate,
    themes: Object.keys(THEMES),
    /** The built-in word pool and every word you've written: for words of a given shape. */
    pool: () => [...new Set([...POOL, ...(corpus().toLowerCase().replace(/’/g, "'").match(/[a-z']{2,}/g) || []).map(FP.syl.clean)])].filter(Boolean),
    setCorpus(fn) { corpus = fn; },
  };
})();
