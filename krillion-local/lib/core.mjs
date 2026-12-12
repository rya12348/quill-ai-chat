// Krillion local — core rules mirrored from the shipped client bundle
// (module 86062 TIERS / SCORE_BANDS, module 95219/33827 date math).

export const TZ = 'America/New_York';
export const EPOCH_DATE = '2026-07-16';
export const ROUNDS_PER_DAY = 7;
export const MAX_DAY_SCORE = 700;

export const TIERS = {
  plankton:  { id: 'plankton',  name: 'Plankton',            score: 10,  emoji: '\u{1FAE7}', depth: 0.08, blurb: 'The answer everyone blurts out.' },
  tooclever: { id: 'tooclever', name: 'Too Clever',          score: 15,  emoji: '\u{1F921}', depth: 0.18, blurb: 'A famously "obscure" pick. Everyone reaches for it.' },
  schooler:  { id: 'schooler',  name: 'Schooler',            score: 30,  emoji: '\u{1F41F}', depth: 0.36, blurb: 'Solid — swims with the school.' },
  rare:      { id: 'rare',      name: 'Rare',                score: 60,  emoji: '\u{1F991}', depth: 0.60, blurb: 'Genuinely uncommon. Nice pull.' },
  deepcut:   { id: 'deepcut',   name: 'Deep Cut',            score: 85,  emoji: '\u{1F3EE}', depth: 0.82, blurb: 'True obscurity. Few go this deep.' },
  krillion:  { id: 'krillion',  name: 'One in a Krillion',   score: 100, emoji: '\u{1F31F}', depth: 0.97, blurb: 'The designated gem. Trench floor.' },
};

export const TIER_IDS = Object.keys(TIERS);
export const MISS_EMOJI = '\u2B1B';

export const SCORE_BANDS = [
  { min: 0,   tier: 'plankton', range: '0\u2013150', verdict: 'Plankton. Plenty of ocean left down there.' },
  { min: 151, tier: 'schooler', range: '151\u2013250', verdict: 'Schooler. Swimming with the school.' },
  { min: 251, tier: 'rare',     range: '251\u2013350', verdict: 'Rare. Below the thermocline. Nice.' },
  { min: 351, tier: 'deepcut',  range: '351\u2013449', verdict: 'Deep cut. Seriously deep dive.' },
  { min: 450, tier: 'krillion', range: '450+', verdict: 'One in a krillion. Trench dweller. Absurd.' },
];

export function tierScore(tier) { return TIERS[tier] ? TIERS[tier].score : 0; }
export function bandFor(score) {
  return [...SCORE_BANDS].reverse().find((b) => score >= b.min) ?? SCORE_BANDS[0];
}

const etFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const hourFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });

export function etDateString(d = new Date()) { return etFmt.format(d); }

export function isValidDateString(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function dayNumberFor(date) {
  const [ey, em, ed] = EPOCH_DATE.split('-').map(Number);
  const [y, m, d] = date.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ey, em - 1, ed)) / 86400000) + 1;
}

export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

// Midnight ET that ends `date` — the client's nextResetISO() offsets, verified
// against the live API: 2026-11-24 -> 2026-11-25T05:00:00.000Z (EST).
export function nextResetISO(date) {
  const next = addDays(date, 1);
  for (const off of ['-04:00', '-05:00']) {
    const t = new Date(next + 'T00:00:00' + off);
    if (etFmt.format(t) === next && hourFmt.format(t) === '00') return t.toISOString();
  }
  return new Date(next + 'T00:00:00-05:00').toISOString();
}

export function todayET(now = new Date()) { return etDateString(now); }

// ---- answer normalisation -------------------------------------------------

export function normalizeAnswer(raw) {
  return String(raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a, b, cutoff = Infinity) {
  if (a === b) return 0;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > cutoff) return Infinity;
  let prev = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    const cur = new Array(lb + 1);
    cur[0] = i;
    let best = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      cur[j] = v;
      if (v < best) best = v;
    }
    if (best > cutoff) return Infinity;
    prev = cur;
  }
  return prev[lb];
}

// The live server also accepts a handful of semantic equivalents that never
// appear verbatim in a bank alias list ('futbol' -> Soccer). Kept small and
// explicit rather than guessing.
const SYNONYMS = new Map([
  ['futbol', 'soccer'],
  ['footy', 'soccer'],
  ['soccer ball', 'soccer'],
  ['association football', 'soccer'],
]);

const MIN_INPUT = 2;
const MAX_INPUT = 120;

/**
 * Resolve a typed answer against one prompt's bank.
 * Precedence: canonical -> alias -> exact synonym -> token-subset -> fuzzy.
 * Returns { entry, via } or null.
 */
export function matchAnswer(index, raw) {
  const norm = normalizeAnswer(raw);
  if (norm.length < MIN_INPUT || norm.length > MAX_INPUT) return null;

  const exact = index.exact.get(norm);
  if (exact) return { entry: exact.entry, via: exact.via };

  const syn = SYNONYMS.get(norm);
  if (syn) {
    const hit = index.exact.get(syn);
    if (hit) return { entry: hit.entry, via: 'synonym' };
  }

  // 'soccer ball' style: the canonical answer is fully contained in the input.
  const tokens = norm.split(' ');
  if (tokens.length > 1) {
    for (let n = tokens.length - 1; n >= 1; n--) {
      for (let i = 0; i + n <= tokens.length; i++) {
        const slice = tokens.slice(i, i + n).join(' ');
        if (slice.length < 4) continue;
        const hit = index.exact.get(slice);
        if (hit) return { entry: hit.entry, via: 'contained' };
      }
    }
  }

  // Typo tolerance, bucketed by first two characters so this stays cheap.
  if (norm.length >= 4) {
    const bucket = index.buckets.get(norm.slice(0, 2));
    if (bucket) {
      let best = null;
      let bestScore = 0;
      for (const cand of bucket) {
        const cutoff = Math.floor(Math.max(cand.key.length, norm.length) * 0.28);
        const d = levenshtein(norm, cand.key, cutoff);
        if (d === Infinity) continue;
        const score = 1 - d / Math.max(cand.key.length, norm.length);
        if (score > bestScore) { bestScore = score; best = cand; }
      }
      if (best && bestScore >= 0.72) return { entry: best.entry, via: 'fuzzy' };
    }
  }

  return null;
}

/** Build the lookup structure for one prompt's answers (lazily, per prompt). */
export function buildIndex(answers) {
  const exact = new Map();
  const buckets = new Map();
  const add = (key, entry, via) => {
    if (!key) return;
    if (!exact.has(key)) exact.set(key, { entry, via });
    const b = key.slice(0, 2);
    if (!buckets.has(b)) buckets.set(b, []);
    buckets.get(b).push({ key, entry });
  };
  for (const entry of answers) {
    const canonical = normalizeAnswer(entry.answer);
    add(canonical, entry, 'canonical');
    for (const alias of entry.aliases || []) add(normalizeAnswer(alias), entry, 'alias');
  }
  return { exact, buckets };
}

/** Score a completed run against recorded runs: percentile + histogram. */
export function percentileOf(scores, value) {
  if (!scores.length) return null;
  let lower = 0;
  for (const s of scores) if (s < value) lower++;
  return Math.round((lower / scores.length) * 100);
}

export function histogram(scores, bins = 71) {
  const dist = new Array(bins).fill(0);
  for (const s of scores) {
    const i = Math.min(bins - 1, Math.floor(s / 10));
    dist[i]++;
  }
  return dist;
}
