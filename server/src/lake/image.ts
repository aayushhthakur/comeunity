import { config } from '@comeunity/shared';
import type { DB } from '../db';
import { chatText, llmConfigured } from '../llm';
import { storedSummary } from './summary';

export interface LeadImage { url: string; alt: string; photographer: string; photographerUrl: string; photoUrl: string }
type Chat = typeof chatText;
// `taken` holds the photos the student's other captures already lead with.
type Search = (query: string, taken: string[]) => Promise<LeadImage | null>;

export const imagesConfigured = () => Boolean(process.env.UNSPLASH_API_KEY);

export const storedImage = (db: DB, sourceId: number) =>
  (db.prepare(`
    SELECT url, alt, photographer, photographer_url AS photographerUrl, photo_url AS photoUrl
    FROM source_images WHERE source_id = ?`).get(sourceId) as LeadImage | undefined) ?? null;

// The best landscape photo Unsplash has for a phrase that is not already taken. Its terms: the photo is shown
// from Unsplash's own address, the photographer and Unsplash are credited with links,
// and Unsplash is told when a photo is put to use.
async function unsplash(query: string, taken: string[]): Promise<LeadImage | null> {
  const get = (url: string) => fetch(url, {
    headers: { Authorization: `Client-ID ${process.env.UNSPLASH_API_KEY}`, 'Accept-Version': 'v1' },
    signal: AbortSignal.timeout(config.feed.imageTimeoutMs),
  });
  const res = await get(`https://api.unsplash.com/search/photos?${new URLSearchParams({ query, per_page: String(config.feed.imageCandidates), orientation: 'landscape', content_filter: 'high' })}`);
  if (!res.ok) throw new Error(`Unsplash replied ${res.status}`);
  const photo = ((await res.json()) as { results?: any[] }).results?.find(p => !taken.includes(p.urls.regular));
  if (!photo) return null;
  get(photo.links.download_location).catch(() => null);
  const credited = (url: string) => `${url}?utm_source=${config.feed.imageCreditSource}&utm_medium=referral`;
  return {
    url: photo.urls.regular, alt: photo.alt_description ?? query,
    photographer: photo.user.name, photographerUrl: credited(photo.user.links.html), photoUrl: credited(photo.links.html),
  };
}

// What to search the photo library for. A title searched as it stands finds little,
// so the LLM names something that can be photographed. Only this phrase leaves the
// server: none of the capture's text is sent to the photo library.
async function phraseFor(title: string, text: string, chat: Chat, live: boolean) {
  const words = (s: string) => s.replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(Boolean).slice(0, config.feed.imagePhraseMaxWords).join(' ');
  if (!live) return words(title);
  const out = await chat({
    fast: true,
    system: `You choose the photo that leads a newspaper article. Reply with a search phrase of 2 or 3 everyday words for a stock photo library, naming one concrete thing or place that can be photographed and that fits the article's subject (for example "central bank building", "container port", "supermarket shelves"). No names of people, no abstract terms, no punctuation. Reply with the phrase only.`,
    user: `Title: ${title}\n\n${text.slice(0, config.feed.imagePhraseChars)}`,
  }).catch(() => title);
  return words(out) || words(title);
}

// The lead photo for one of a student's captures, found on first need and kept.
// Null when there is none: no photo key is set, nothing was found or the search failed.
export async function illustrate(
  db: DB, userId: number, sourceId: number,
  search: Search = unsplash, chat: Chat = chatText, live = llmConfigured(), on = imagesConfigured(),
): Promise<LeadImage | null> {
  const stored = storedImage(db, sourceId);
  if (stored || !on) return stored;
  const source = db.prepare(`SELECT title, body FROM sources WHERE id = ? AND user_id = ? AND lake = 'personal'`).get(sourceId, userId) as { title: string; body: string } | undefined;
  if (!source) return null;
  try {
    const query = await phraseFor(source.title, storedSummary(db, sourceId) ?? source.body, chat, live);
    const taken = (db.prepare('SELECT url FROM source_images WHERE user_id = ?').all(userId) as { url: string }[]).map(r => r.url);
    // A phrase that finds nothing is tried again a word shorter.
    let image: LeadImage | null = null;
    for (let words = query.split(' '); words.length && !image; words = words.slice(0, -1)) image = await search(words.join(' '), taken);
    if (!image) return null;
    db.prepare(`
      INSERT OR REPLACE INTO source_images (source_id, user_id, url, alt, photographer, photographer_url, photo_url, query, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(sourceId, userId, image.url, image.alt, image.photographer, image.photographerUrl, image.photoUrl, query, new Date().toISOString());
    return image;
  } catch (err) {
    console.error(`Photo for source ${sourceId} failed: ${err instanceof Error ? err.message : err}`);
    return null;
  }
}
