import { GoogleGenAI } from '@google/genai';
import { config } from '@comeunity/shared';

// The single LLM adapter. Swapping provider means changing this file only.
// Two providers today: Gemini when GEMINI_API_KEY is set, otherwise a local
// offline provider so a fresh clone can seed and search without any key.

export interface Embedder {
  model: string;
  live: boolean; // false = offline stand-in, never overwrites a cached live vector
  embed(texts: string[]): Promise<number[][]>;
}

const STOP = new Set('a an and are as at be by for from has have in is it its of on or that the this to was were will with you your'.split(' '));

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9&]+/g) ?? [])
    .filter(t => !STOP.has(t))
    .map(t => (t.length > 3 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t));
}

function hash(token: string): number {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) h = Math.imul(h ^ token.charCodeAt(i), 16777619);
  return h >>> 0;
}

// Offline embedding: hashed word and word-pair counts. It finds shared vocabulary,
// not meaning, so it is a stand-in for the demo's real model and is labelled so.
export function localEmbed(text: string, dimensions: number = config.llm.localEmbedDimensions): number[] {
  const vector = new Array<number>(dimensions).fill(0);
  const tokens = tokenize(text);
  const add = (feature: string, weight: number) => {
    const h = hash(feature);
    vector[h % dimensions] += (h & 0x80000000 ? -1 : 1) * weight;
  };
  tokens.forEach((t, i) => {
    add(t, 1);
    if (i > 0) add(`${tokens[i - 1]}_${t}`, 0.5);
  });
  const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0)) || 1;
  return vector.map(v => v / norm);
}

export const localEmbedder: Embedder = {
  model: `local-hash-${config.llm.localEmbedDimensions}`,
  live: false,
  embed: async texts => texts.map(t => localEmbed(t)),
};

function client(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  return apiKey ? new GoogleGenAI({ apiKey }) : null;
}

export function llmConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

function geminiEmbedder(ai: GoogleGenAI): Embedder {
  const model = process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-001';
  return {
    model,
    live: true,
    async embed(texts) {
      const vectors: number[][] = [];
      // The embedding API takes small batches.
      for (let i = 0; i < texts.length; i += 50) {
        const res = await ai.models.embedContent({
          model,
          contents: texts.slice(i, i + 50),
          config: { outputDimensionality: config.llm.embedDimensions },
        });
        for (const e of res.embeddings ?? []) vectors.push(e.values ?? []);
      }
      if (vectors.length !== texts.length) throw new Error(`Embedding returned ${vectors.length} of ${texts.length} vectors`);
      return vectors;
    },
  };
}

export function getEmbedder(): Embedder {
  const ai = client();
  return ai ? geminiEmbedder(ai) : localEmbedder;
}

// One JSON-returning chat call. Throws if the LLM is unavailable or returns
// unparseable output; callers decide on a fallback.
export async function chatJSON<T>({ system, user }: { system: string; user: string }): Promise<T> {
  const ai = client();
  if (!ai) throw new Error('GEMINI_API_KEY is not set');
  const res = await ai.models.generateContent({
    model: process.env.GEMINI_CHAT_MODEL || 'gemini-2.5-flash',
    contents: user,
    config: { systemInstruction: system, responseMimeType: 'application/json' },
  });
  return JSON.parse(res.text ?? '') as T;
}
