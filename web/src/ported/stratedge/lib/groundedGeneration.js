// Shared hard-grounding pipeline for the two audited generators (estimation,
// case framework). Puzzles and prompt-challenges use soft topical bias only —
// they never call this module (see groqPuzzles.js / groqPromptChallenges.js).
//
// Flow: sample N cards → one batched Groq call (positional: question i built
// from card i) → audit every item against ITS card → failures get exactly one
// single-item retry, capped at 3 retries per run → still-failing items are
// dropped and logged, never backfilled (the games' existing ≥5-item guards
// already tolerate a short pool).

import { sampleCards } from './sourceCards';
import { auditGrounded } from './groundednessAudit';

const MAX_RETRIES_PER_RUN = 3;
const STATUS_KEY = 'se_grounding_status'; // { [gameType]: { grounded, dropped, cardCount, at } }

export function buildCardBlock(cards) {
  return cards.map((c, i) => {
    const nums = (c.numbers || []).map(n => `${n.value}${n.unit ? ' ' + n.unit : ''} (${n.label})`).join(', ') || 'none';
    return `[${i + 1}] [${c.id}] (${c.theme_tag}) "${c.claim}" | numbers: ${nums} | source: ${c.url || 'n/a'}`;
  }).join('\n');
}

export function recordGroundingStatus(gameType, groundedCount, droppedCount, cardCount) {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(STATUS_KEY) || '{}'); } catch {}
  s[gameType] = { grounded: groundedCount, dropped: droppedCount, cardCount, at: new Date().toISOString() };
  try { localStorage.setItem(STATUS_KEY, JSON.stringify(s)); } catch {}
}

export function getGroundingStatus() {
  try { return JSON.parse(localStorage.getItem(STATUS_KEY) || '{}'); } catch { return {}; }
}

/**
 * @param {number} n                          items requested (weights should sum to n)
 * @param {object} weights                    explicit per-theme counts, e.g. {mbb:6,aipm:3,firms:1}
 * @param {string} gameType                   'estimation' | 'case' — for logging + status
 * @param {(cards) => Promise<object[]>} callGroqBatch   one call, positional cards[i] → item i
 * @param {(card, reason) => Promise<object>} callGroqRetry  single-item regenerate against `card`
 * @returns {{ grounded: object[]|null, groundedCount: number, droppedCount: number, shortfall: object }}
 *          `grounded === null` means "card pool too thin — use the ungrounded path instead."
 */
export async function generateGroundedPool({ n, weights, gameType, callGroqBatch, callGroqRetry }) {
  const sample = sampleCards(n, weights);

  if (sample.total < 3) {
    // Thin card store must not starve the pool — caller falls back to the
    // existing ungrounded generation path entirely.
    return { grounded: null, groundedCount: 0, droppedCount: 0, shortfall: sample.shortfall };
  }
  if (Object.keys(sample.shortfall).length) {
    console.warn(`[groundedGeneration:${gameType}] card shortfall by theme:`, sample.shortfall);
  }

  const cards = sample.cards;

  let raw;
  try {
    raw = await callGroqBatch(cards);
    if (!Array.isArray(raw)) throw new Error('batch response was not an array');
  } catch (e) {
    console.warn(`[groundedGeneration:${gameType}] batch generation failed, falling back to ungrounded:`, e);
    return { grounded: null, groundedCount: 0, droppedCount: 0, shortfall: sample.shortfall };
  }

  let retriesUsed = 0;
  const kept = [];
  let droppedCount = 0;

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    const card = cards[i]; // positional — the model was told question i uses card i
    let result = auditGrounded(item, card);
    let finalItem = item;

    if (!result.ok && retriesUsed < MAX_RETRIES_PER_RUN) {
      retriesUsed++;
      try {
        const retryItem = await callGroqRetry(card, result.reason);
        const retryResult = auditGrounded(retryItem, card);
        if (retryResult.ok) { finalItem = retryItem; result = retryResult; }
      } catch { /* keep the original failure — will be dropped below */ }
    }

    if (result.ok) {
      kept.push({ ...finalItem, source_id: card.id, theme_tag: card.theme_tag, __sourceUrl: card.url });
    } else {
      droppedCount++;
      console.warn(`[groundedGeneration:${gameType}] dropped item (card ${card.id}): ${result.reason}`);
    }
  }

  recordGroundingStatus(gameType, kept.length, droppedCount, cards.length);
  return { grounded: kept, groundedCount: kept.length, droppedCount, shortfall: sample.shortfall };
}
