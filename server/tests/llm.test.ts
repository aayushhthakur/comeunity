import { config } from '@comeunity/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatJSON, extractJSON, getEmbedder, llmConfigured, llmProvider, localEmbedder } from '../src/llm';
import { tagChunks } from '../src/lake/tag';

const reply = (body: unknown, ok = true, status = 200) =>
  ({ ok, status, json: async () => body, text: async () => JSON.stringify(body) }) as Response;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const noKeys = () => {
  vi.stubEnv('NVIDIA_API_KEY', '');
  vi.stubEnv('GEMINI_API_KEY', '');
  vi.stubEnv('LLM_PROVIDER', '');
};

describe('provider choice', () => {
  it('runs offline with no key', () => {
    noKeys();
    expect(llmProvider()).toBeNull();
    expect(llmConfigured()).toBe(false);
    expect(getEmbedder()).toBe(localEmbedder);
  });

  it('prefers NVIDIA when both keys are set, unless LLM_PROVIDER says otherwise', () => {
    noKeys();
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini');
    expect(llmProvider()).toBe('nvidia');
    vi.stubEnv('LLM_PROVIDER', 'gemini');
    expect(llmProvider()).toBe('gemini');
  });

  it('is offline when the chosen provider has no key', () => {
    noKeys();
    vi.stubEnv('GEMINI_API_KEY', 'test-gemini');
    vi.stubEnv('LLM_PROVIDER', 'nvidia');
    expect(llmProvider()).toBeNull();
  });
});

describe('NVIDIA NIM', () => {
  it('embeds in order and marks a search query as a query', async () => {
    noKeys();
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) =>
      reply({ data: [{ index: 1, embedding: [0, 1] }, { index: 0, embedding: [1, 0] }] }));
    vi.stubGlobal('fetch', fetchMock);

    const embedder = getEmbedder();
    expect(embedder.live).toBe(true);
    expect(embedder.model).toBe('nvidia/nemotron-3.5-embed-1b+title');
    expect(await embedder.embed(['a', 'b'])).toEqual([[1, 0], [0, 1]]);
    await embedder.embed(['a', 'b'], 'query');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://integrate.api.nvidia.com/v1/embeddings');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-nvidia');
    expect(JSON.parse(init.body as string).input_type).toBe('passage');
    expect(JSON.parse(init.body as string).model).toBe('nvidia/nemotron-3.5-embed-1b');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string).input_type).toBe('query');
  });

  it('tries again when the service is busy, and reports any other failure at once', async () => {
    noKeys();
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    vi.useFakeTimers();
    try {
      const busy = vi.fn()
        .mockResolvedValueOnce(reply({ message: 'Service is overloaded' }, false, 503))
        .mockResolvedValueOnce(reply({ detail: 'Too Many Requests' }, false, 429))
        .mockResolvedValue(reply({ data: [{ index: 0, embedding: [1] }] }));
      vi.stubGlobal('fetch', busy);
      const embedded = getEmbedder().embed(['a']);
      await vi.runAllTimersAsync();
      expect(await embedded).toEqual([[1]]);
      expect(busy).toHaveBeenCalledTimes(3);

      const slow = vi.fn()
        .mockRejectedValueOnce(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }))
        .mockResolvedValue(reply({ data: [{ index: 0, embedding: [2] }] }));
      vi.stubGlobal('fetch', slow);
      const retried = getEmbedder().embed(['a']);
      await vi.runAllTimersAsync();
      expect(await retried).toEqual([[2]]);
      expect(slow).toHaveBeenCalledTimes(2);

      const broken = vi.fn(async () => reply({ message: 'bad request' }, false, 400));
      vi.stubGlobal('fetch', broken);
      await expect(getEmbedder().embed(['a'])).rejects.toThrow(/400/);
      expect(broken).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('embeds one text per request when the service refuses a batch', async () => {
    noKeys();
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const { input } = JSON.parse(init.body as string) as { input: string[] };
      return input.length > 1
        ? reply({ object: 'error', message: 'service inference failed' }, false, 500)
        : reply({ data: [{ index: 0, embedding: [input[0].length] }] });
    });
    vi.stubGlobal('fetch', fetchMock);

    const texts = ['a', 'bb', 'ccc', 'dddd', 'eeeee', 'ffffff'];
    expect(await getEmbedder().embed(texts)).toEqual([[1], [2], [3], [4], [5], [6]]);
    expect(fetchMock).toHaveBeenCalledTimes(1 + texts.length);

    vi.stubGlobal('fetch', vi.fn(async () => reply({ message: 'service inference failed' }, false, 500)));
    await expect(getEmbedder().embed(texts)).rejects.toThrow(/NVIDIA \/embeddings failed: 500/);
  });

  it('does not go on one text at a time when it is over the request limit', async () => {
    noKeys();
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    vi.useFakeTimers();
    try {
      const fetch = vi.fn(async () => reply({ detail: 'Too Many Requests' }, false, 429));
      vi.stubGlobal('fetch', fetch);
      const refused = expect(getEmbedder().embed(['a', 'b', 'c', 'd'])).rejects.toThrow('429');
      await vi.runAllTimersAsync();
      await refused;
      expect(fetch).toHaveBeenCalledTimes(1 + config.llm.busyRetries);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops at once, and says so, when NVIDIA reports its own model down', async () => {
    noKeys();
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    const fetch = vi.fn(async () => reply({ detail: "Function id 'x': DEGRADED function cannot be invoked" }, false, 400));
    vi.stubGlobal('fetch', fetch);
    await expect(getEmbedder().embed(['a', 'b', 'c'])).rejects.toThrow('down on its side');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('switches off thinking out loud for its default writer, and for no other model', async () => {
    noKeys();
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    vi.stubEnv('NVIDIA_FAST_CHAT_MODEL', '');
    vi.stubEnv('NVIDIA_CHAT_MODEL', 'another/model');
    const bodies: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(init.body as string));
      return reply({ choices: [{ message: { content: '{}' } }] });
    }));
    await chatJSON({ system: 's', user: 'u', fast: true });
    await chatJSON({ system: 's', user: 'u' });
    expect(bodies[0].chat_template_kwargs).toEqual({ enable_thinking: false });
    expect(bodies[1].model).toBe('another/model');
    expect(bodies[1].chat_template_kwargs).toBeUndefined();
  });

  it('reads a reply that writes a key twice', () => {
    expect(extractJSON('{ "a": "x", "checkFirst": "checkFirst": "Check cost." }')).toEqual({ a: 'x', checkFirst: 'Check cost.' });
    expect(extractJSON('{ "a": "a", "b": "b" }')).toEqual({ a: 'a', b: 'b' });
  });

  it('reads JSON out of a chat reply and reports a failed call', async () => {
    noKeys();
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    vi.stubGlobal('fetch', vi.fn(async () => reply({ choices: [{ message: { content: '```json\n{"score": 0.8}\n```' } }] })));
    expect(await chatJSON<{ score: number }>({ system: 's', user: 'u' })).toEqual({ score: 0.8 });

    vi.stubGlobal('fetch', vi.fn(async () => reply({ detail: 'Unauthorized' }, false, 401)));
    await expect(chatJSON({ system: 's', user: 'u' })).rejects.toThrow('401');
  });
});

describe('extractJSON', () => {
  it('repairs quote marks a model left unescaped inside a string', () => {
    const reply = '{ "answer": "Outthink uses a "Skunkworks" model [1].", "citations": [{ "passage": 1, "quote": "The \\"Skunkworks\\" Model" }] }';
    expect(extractJSON<any>(reply)).toEqual({ answer: 'Outthink uses a "Skunkworks" model [1].', citations: [{ passage: 1, quote: 'The "Skunkworks" Model' }] });
    expect(() => extractJSON('{ "answer": "unfinished }')).toThrow();
  });

  it('takes the JSON from fences, prose and reasoning blocks', () => {
    expect(extractJSON('<think>maybe {"a": 0}</think>Here it is: {"a": [1, 2]} Done.')).toEqual({ a: [1, 2] });
    expect(extractJSON('[{"a": 1}]')).toEqual([{ a: 1 }]);
    expect(() => extractJSON('no json here')).toThrow();
  });
});

describe('tagging passages when the model misbehaves', () => {
  const skills = [{ id: 'pricing', name: 'Pricing', description: 'Setting a price', keywords: ['price floor'] }];
  const FLOOR = 'The price floor is the unit cost.';

  it('tries a batch again, then uses the keyword tagger so the material is still stored', async () => {
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failing = vi.fn().mockRejectedValue(new Error('The LLM did not return JSON'));
    expect(await tagChunks([FLOOR], skills, undefined, undefined, failing)).toEqual([{ pricing: 0.15 }]);
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it('keeps the model tags when the second try works, and keyword-tags only a passage the reply left out', async () => {
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const flaky = vi.fn().mockRejectedValueOnce(new Error('The LLM did not return JSON')).mockResolvedValue([{ pricing: 0.9 }, null]);
    expect(await tagChunks([FLOOR, FLOOR], skills, undefined, undefined, flaky)).toEqual([{ pricing: 0.9 }, { pricing: 0.15 }]);
  });

  it('sends a few passages per request, a few requests at a time, and reports progress in order', async () => {
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    const texts = Array.from({ length: 20 }, (_, i) => `Passage ${i}`);
    let running = 0;
    let most = 0;
    const live = vi.fn(async (batch: string[]) => {
      most = Math.max(most, ++running);
      await new Promise(done => setTimeout(done, 5));
      running--;
      return batch.map(text => ({ pricing: Number(text.split(' ')[1]) / 100 }));
    });
    const progress: number[] = [];
    const tags = await tagChunks(texts, skills, undefined, done => progress.push(done), live);
    expect(tags).toEqual(texts.map((_t, i) => ({ pricing: i / 100 })));
    expect(live).toHaveBeenCalledTimes(Math.ceil(texts.length / config.tagging.batchSize));
    expect(live.mock.calls.every(([batch]) => batch.length <= config.tagging.batchSize)).toBe(true);
    expect(most).toBe(config.tagging.parallel);
    expect(progress.at(-1)).toBe(texts.length);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
  });
});
