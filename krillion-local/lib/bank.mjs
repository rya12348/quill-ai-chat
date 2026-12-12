// The deck: the captured answer bank plus the per-prompt lookup index.
//
// /api/reveal on the live deployment hands out the whole sheet for the open
// day — canonical answer, every accepted alias (including player typos), the
// curated tier, the score and the optional quip. That file is the server's
// deck; nothing here is invented.

import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { buildIndex, matchAnswer, TIERS } from './core.mjs';

function loadGz(file) {
  return JSON.parse(gunzipSync(readFileSync(file)).toString('utf8'));
}

export function loadDeck(dataDir) {
  const bankFile = readdirSync(dataDir).find((f) => /^bank-\d{4}-\d{2}-\d{2}\.json\.gz$/.test(f));
  if (!bankFile) throw new Error('No bank-YYYY-MM-DD.json.gz in ' + dataDir);

  const bank = loadGz(join(dataDir, bankFile));
  const date = bankFile.slice('bank-'.length, -'.json.gz'.length);

  const popFile = join(dataDir, 'popularity-' + date + '.json.gz');
  let popularity = null;
  try { popularity = loadGz(popFile); } catch { popularity = null; }

  const byId = new Map();
  const indexes = new Map();
  for (const prompt of bank.prompts) byId.set(prompt.id, prompt);

  const indexFor = (promptId) => {
    if (!indexes.has(promptId)) {
      const prompt = byId.get(promptId);
      indexes.set(promptId, prompt ? buildIndex(prompt.answers) : null);
    }
    return indexes.get(promptId);
  };

  return {
    date,
    bank,
    popularity,
    prompt: (id) => byId.get(id) || null,
    prompts: () => bank.prompts,
    indexFor,

    /** The public sheet — identical shape to GET /api/reveal. */
    reveal() {
      return {
        date: bank.date,
        prompts: bank.prompts.map((p) => ({ id: p.id, text: p.text, answers: p.answers })),
      };
    },

    /** Popularity sheet — identical shape to GET /api/answer-popularity. */
    popularitySheet() {
      if (!popularity) return null;
      return { date: popularity.date, asOf: popularity.asOf, prompts: popularity.prompts };
    },

    /** Resolve one typed answer for one prompt. */
    resolve(promptId, answer) {
      const prompt = byId.get(promptId);
      const index = indexFor(promptId);
      if (!prompt || !index) return { known: false };
      const hit = matchAnswer(index, answer);
      if (!hit) return { known: true, accepted: false };
      const tier = TIERS[hit.entry.tier] ? hit.entry.tier : 'plankton';
      const out = {
        known: true,
        accepted: true,
        answer: hit.entry.answer,
        tier,
        score: Number.isFinite(hit.entry.score) ? hit.entry.score : TIERS[tier].score,
        via: hit.via,
      };
      if (hit.entry.quip) out.quip = hit.entry.quip;
      return out;
    },
  };
}
