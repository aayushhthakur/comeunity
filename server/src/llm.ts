import { GoogleGenAI } from '@google/genai';
import { config } from '@comeunity/shared';

// The single LLM adapter. Swapping provider means changing this file only.
// Three providers today: NVIDIA NIM when NVIDIA_API_KEY is set, Gemini when
// GEMINI_API_KEY is set, otherwise a local offline provider so a fresh clone can
// seed and search without any key. LLM_PROVIDER picks one when both keys are set.

// NVIDIA's retrieval models embed a stored passage and a search query differently.
export type EmbedKind = 'passage' | 'query';

export interface Embedder {
  // What stored vectors are labelled with. A titled embedder's label says so, so passages
  // embedded without their document title count as stale and are embedded again.
  model: string;
  live: boolean; // false = offline stand-in, never overwrites a cached live vector
  // Passages are embedded together with their document's title (see passageInput), so a
  // question naming a document finds it even when its passages never repeat the name.
  titled?: boolean;
  embed(texts: string[], kind?: EmbedKind): Promise<number[][]>;
}

// What an embedder is given for one stored passage: its document's title, the headings it
// sits under, if any, and its text. A passage without headings is given as before, so
// adding sections did not make vectors that were already stored out of date.
export const passageInput = (embedder: Embedder, title: string, text: string, section: string | null = null) =>
  (embedder.titled ? [title, section, text].filter(Boolean).join('\n') : text);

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

type Provider = 'nvidia' | 'gemini';

// Which live provider to use, or null for offline.
export function llmProvider(): Provider | null {
  const keys: Record<Provider, string | undefined> = { nvidia: process.env.NVIDIA_API_KEY, gemini: process.env.GEMINI_API_KEY };
  const wanted = process.env.LLM_PROVIDER?.toLowerCase();
  if (wanted === 'nvidia' || wanted === 'gemini') return keys[wanted] ? wanted : null;
  return keys.nvidia ? 'nvidia' : keys.gemini ? 'gemini' : null;
}

export function llmConfigured(): boolean {
  return llmProvider() !== null;
}

function gemini(): GoogleGenAI {
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

function geminiEmbedder(ai: GoogleGenAI): Embedder {
  const model = process.env.GEMINI_EMBED_MODEL || 'gemini-embedding-001';
  return {
    model: `${model}+title`,
    live: true,
    titled: true,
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

// Replies that mean "busy, try again shortly": rate limited, overloaded or unavailable.
const BUSY = new Set([429, 502, 503, 504]);

// NVIDIA NIM speaks the OpenAI wire format, so plain fetch is enough. A busy reply is
// retried a few times with a growing pause; any other failure is reported at once.
// Embedding one batch is quick, so an embedding call has a short timeout and a call
// that runs out of time counts as busy. A chat reply can take longer and is not retried.
// A student's question is embedded with a shorter timeout and fewer tries (`waiting`).
// `timeoutMs` overrides the timeout for one call.
async function nvidia<T>(path: string, body: unknown, { waiting = false, timeoutMs }: { waiting?: boolean; timeoutMs?: number } = {}): Promise<T> {
  const base = (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/$/, '');
  const embedding = path === '/embeddings';
  const timeout = timeoutMs ?? (!embedding ? config.llm.requestTimeoutMs : waiting ? config.llm.queryEmbedTimeoutMs : config.llm.embedTimeoutMs);
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= (waiting ? config.llm.queryEmbedRetries : config.llm.busyRetries);
    let detail: string;
    try {
      const res = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.NVIDIA_API_KEY}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeout),
      });
      if (res.ok) return res.json() as Promise<T>;
      detail = `NVIDIA ${path} failed: ${res.status} ${(await res.text()).slice(0, 200)}`;
      if (!BUSY.has(res.status) || last) throw new Error(detail);
    } catch (err) {
      if ((err as Error).name !== 'TimeoutError') throw err;
      detail = `NVIDIA ${path} timed out`;
      if (!embedding || last) throw new Error(detail);
    }
    await new Promise(done => setTimeout(done, config.llm.busyRetryMs * 2 ** attempt));
  }
}

// A provider can refuse a passage outright: NVIDIA's content screening rejects a few
// harmless case passages (figures, tariffs, fees). Retrying never helps, so such a passage
// is marked with this in place of a model name and left out of that model's searches.
export const refusedBy = (model: string) => `refused:${model}`;
export const isRefusal = (err: unknown) => /\b422\b/.test(String((err as Error)?.message)) && /safety|rejected/i.test(String((err as Error)?.message));

// NVIDIA answers 400 "DEGRADED function cannot be invoked" while one of its models is down.
// Asking again, or one text at a time, gets the same reply, so the call stops at once.
export const isOutage = (err: unknown) => /DEGRADED function/i.test(String((err as Error)?.message));

export const isOverLimit = (err: unknown) => /failed: 429\b/.test(String((err as Error)?.message));

function nvidiaEmbedder(): Embedder {
  const model = process.env.NVIDIA_EMBED_MODEL || 'nvidia/nemotron-3.5-embed-1b';
  return {
    model: `${model}+title`,
    live: true,
    titled: true,
    async embed(texts, kind = 'passage') {
      const call = async (input: string[]) => {
        const res = await nvidia<{ data: { index: number; embedding: number[] }[] }>('/embeddings', { model, input, input_type: kind, truncate: 'END' }, { waiting: kind === 'query' });
        return [...res.data].sort((a, b) => a.index - b.index).map(e => e.embedding);
      };
      const vectors: number[][] = [];
      // The endpoint sometimes rejects every request with more than one text while single
      // texts still work. When a batch fails, the rest of this call goes one text per request.
      let together = texts.length > 1;
      for (let i = 0; i < texts.length;) {
        const batch = texts.slice(i, i + (together ? config.llm.nvidiaEmbedBatch : config.llm.nvidiaEmbedParallel));
        try {
          vectors.push(...(together ? await call(batch) : (await Promise.all(batch.map(text => call([text])))).flat()));
          i += batch.length;
        } catch (err) {
          if (isOutage(err)) throw new Error(`NVIDIA's embedding service is down on its side: ${(err as Error).message}`);
          // Over the request limit, one text at a time only sends more requests to be refused.
          if (!together || isOverLimit(err)) throw err;
          console.error(`Embedding ${batch.length} texts in one request failed, sending them one at a time: ${(err as Error).message}`);
          together = false;
        }
      }
      if (vectors.length !== texts.length) throw new Error(`Embedding returned ${vectors.length} of ${texts.length} vectors`);
      return vectors;
    },
  };
}

export function getEmbedder(): Embedder {
  const provider = llmProvider();
  return provider === 'nvidia' ? nvidiaEmbedder() : provider === 'gemini' ? geminiEmbedder(gemini()) : localEmbedder;
}

// Models without a JSON mode may wrap the object in a code fence, prose or a
// reasoning block. Take the outermost object or array from what follows it.
export function extractJSON<T>(text: string): T {
  const body = text.replace(/<think>[\s\S]*?<\/think>/g, '');
  const start = body.search(/[{[]/);
  const end = Math.max(body.lastIndexOf('}'), body.lastIndexOf(']'));
  if (start < 0 || end < start) throw new Error('The LLM did not return JSON');
  // A key is sometimes written twice: {"answer": "answer": "…"}.
  const json = body.slice(start, end + 1).replace(/([{,]\s*)"(\w+)"\s*:\s*"\2"\s*:/g, '$1"$2":');
  try {
    return JSON.parse(json) as T;
  } catch (err) {
    // Models often quote a phrase inside a string without escaping it: "a "Skunkworks" model".
    try {
      return JSON.parse(escapeStrayQuotes(json)) as T;
    } catch {
      throw err;
    }
  }
}

// Inside a JSON string, a quote mark that is not followed by what can come after a string
// (a comma, a colon, a closing bracket or the end) is taken as part of the text and escaped.
export function escapeStrayQuotes(json: string): string {
  let out = '';
  let inString = false;
  for (let i = 0; i < json.length; i++) {
    const c = json[i];
    if (inString && c === '\\') { out += c + (json[++i] ?? ''); continue; }
    if (c === '"') {
      if (!inString) { inString = true; out += c; continue; }
      const after = json.slice(i + 1).match(/^\s*(.)/)?.[1];
      if (after === undefined || ',:}]'.includes(after)) { inString = false; out += c; } else out += '\\"';
      continue;
    }
    out += c;
  }
  return out;
}

// `timeoutMs` shortens the wait for a reply a student is waiting on.
// `steady` asks for the same reply to the same words, as far as the model allows.
interface ChatInput { system: string; user: string; fast?: boolean; timeoutMs?: number; steady?: boolean }

// NVIDIA's writing model for every call unless .env names another. It thinks out loud by
// default, which takes near a minute and can break the JSON, so that is switched off.
const NVIDIA_WRITER = 'nvidia/nemotron-3.5-super-vl-120b-a12b';
const noThinking = (model: string | null) => (model === NVIDIA_WRITER ? { chat_template_kwargs: { enable_thinking: false } } : {});

// The chat model a call goes to, or null when no LLM key is set.
export function chatModel(fast = false): string | null {
  const provider = llmProvider();
  if (provider === 'nvidia') {
    return fast
      ? process.env.NVIDIA_FAST_CHAT_MODEL || NVIDIA_WRITER
      : process.env.NVIDIA_CHAT_MODEL || NVIDIA_WRITER;
  }
  return provider === 'gemini' ? process.env.GEMINI_CHAT_MODEL || 'gemini-2.5-flash' : null;
}

// One chat call, returning the reply's text with any reasoning block removed.
async function chat({ system, user, fast, timeoutMs, steady }: ChatInput, json: boolean): Promise<string> {
  const provider = llmProvider();
  if (!provider) throw new Error('No LLM key is set');
  if (provider === 'nvidia') {
    const res = await nvidia<{ choices: { message: { content: string | null } }[] }>('/chat/completions', {
      model: chatModel(fast),
      messages: [
        { role: 'system', content: json ? `${system}\n\nReply with one valid JSON value and nothing else.` : system },
        { role: 'user', content: user },
      ],
      temperature: steady ? 0 : config.llm.nvidiaTemperature,
      max_tokens: config.llm.nvidiaMaxTokens,
      ...noThinking(chatModel(fast)),
    }, { timeoutMs });
    return (res.choices[0]?.message.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '');
  }
  const res = await gemini().models.generateContent({
    model: chatModel(fast)!,
    contents: user,
    config: { systemInstruction: system, ...(steady && { temperature: 0 }), ...(json && { responseMimeType: 'application/json' }) },
  });
  return res.text ?? '';
}

// Reading a picture of a page or a slide needs a model that takes images. Only NVIDIA's is wired up.
export function visionConfigured(): boolean {
  return Boolean(process.env.NVIDIA_API_KEY);
}

// The text in one image, in reading order. Empty when the image holds nothing useful.
export async function readImage(image: Buffer, mime: string): Promise<string> {
  const res = await nvidia<{ choices: { message: { content: string | null } }[] }>('/chat/completions', {
    model: process.env.NVIDIA_VISION_MODEL || 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    messages: [{
      role: 'user',
      content: [
        {
          type: 'text',
          text: 'This is a page of course material. Write out all the text on it exactly, in reading order. '
            + 'For a chart, table or diagram, also say in one or two sentences what it shows. '
            + 'Reply with that only. If there is nothing to read, reply NONE.',
        },
        { type: 'image_url', image_url: { url: `data:${mime};base64,${image.toString('base64')}` } },
      ],
    }],
    temperature: 0,
    max_tokens: config.llm.nvidiaMaxTokens,
  });
  const text = (res.choices[0]?.message.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
  return /^none\.?$/i.test(text) ? '' : text;
}

// One JSON-returning chat call. Throws if the LLM is unavailable or returns
// unparseable output; callers decide on a fallback.
// `fast` asks for the quicker, smaller model: used where a student is waiting on the reply.
export async function chatJSON<T>(input: ChatInput): Promise<T> {
  return extractJSON<T>(await chat(input, true));
}

// The same call for prose.
export async function chatText(input: ChatInput): Promise<string> {
  return (await chat(input, false)).trim();
}
