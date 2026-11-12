import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { sourceAlignment } from '../lake/ingest';

// A card can be waiting for content in any of these. Done is never touched here:
// only a test moves a card to Done or back out of it.
const WAITING = ['backlog', 'this_sprint', 'in_progress'];

interface CardRow { id: number; skill_ids: string; status: string }
type Tag = { skillId: string; relevance: number };

const alignedTags = (db: DB, sourceId: number): Tag[] =>
  sourceAlignment(db, sourceId).tags.filter(t => t.relevance >= config.lake.alignmentThreshold);

const personalSources = (db: DB, userId: number) =>
  (db.prepare(`SELECT id FROM sources WHERE user_id = ? AND lake = 'personal' ORDER BY id`).all(userId) as { id: number }[]).map(s => s.id);

const loadCard = (db: DB, userId: number, cardId: number) =>
  db.prepare('SELECT id, skill_ids, status FROM sprint_cards WHERE id = ? AND user_id = ?').get(cardId, userId) as CardRow | undefined;

function link(db: DB, userId: number, card: CardRow, sourceId: number, aligned: Tag[]) {
  const cardSkills = new Set<string>(JSON.parse(card.skill_ids));
  const shared = aligned.filter(t => cardSkills.has(t.skillId));
  if (!shared.length) return null;
  const insert = db.prepare(`
    INSERT OR REPLACE INTO card_content_links (user_id, card_id, source_id, skill_id, relevance) VALUES (?, ?, ?, ?, ?)`);
  for (const t of shared) insert.run(userId, card.id, sourceId, t.skillId, t.relevance);
  const moved = WAITING.includes(card.status);
  if (moved) db.prepare(`UPDATE sprint_cards SET status = 'ready_to_verify' WHERE id = ?`).run(card.id);
  return { cardId: card.id, moved };
}

// The match stage. Captured content that is aligned on one of a card's skills is
// linked to the card and moves it to Ready to verify. Generic and professor material
// does so only when an answer cites it: see matchCitedSources.
export function matchSourceToCards(db: DB, userId: number, sourceId: number) {
  const owned = db.prepare(`SELECT 1 FROM sources WHERE id = ? AND user_id = ? AND lake = 'personal'`).get(sourceId, userId);
  if (!owned) return [];
  const aligned = alignedTags(db, sourceId);
  if (!aligned.length) return [];
  const cards = db.prepare('SELECT id, skill_ids, status FROM sprint_cards WHERE user_id = ? ORDER BY id').all(userId) as CardRow[];
  return db.transaction(() => cards.map(card => link(db, userId, card, sourceId, aligned)).filter(r => r !== null))();
}

// Generic and professor material moves a card only this way: the student asked a
// question and the answer cited it. Still Ready to verify, never Done.
export function matchCitedSources(db: DB, userId: number, sourceIds: number[]) {
  const results = new Map<number, { cardId: number; moved: boolean }>();
  db.transaction(() => {
    for (const sourceId of sourceIds) {
      const aligned = alignedTags(db, sourceId);
      const cards = db.prepare('SELECT id, skill_ids, status FROM sprint_cards WHERE user_id = ? ORDER BY id').all(userId) as CardRow[];
      for (const card of cards) {
        const linked = link(db, userId, card, sourceId, aligned);
        if (linked) results.set(card.id, { cardId: card.id, moved: linked.moved || Boolean(results.get(card.id)?.moved) });
      }
    }
  })();
  return [...results.values()];
}

// A new card picks up whatever the student has already captured on its skills.
export function matchCardToSources(db: DB, userId: number, cardId: number) {
  db.transaction(() => {
    for (const sourceId of personalSources(db, userId)) {
      const card = loadCard(db, userId, cardId);
      if (card) link(db, userId, card, sourceId, alignedTags(db, sourceId));
    }
  })();
}

export function matchAllSources(db: DB, userId: number) {
  for (const sourceId of personalSources(db, userId)) matchSourceToCards(db, userId, sourceId);
}
