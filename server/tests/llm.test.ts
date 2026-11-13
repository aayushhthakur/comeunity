import { afterEach, describe, expect, it, vi } from 'vitest';
import { chatJSON, extractJSON, getEmbedder, llmConfigured, llmProvider, localEmbedder } from '../src/llm';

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
    expect(embedder.model).toBe('nvidia/nemotron-3.5-embed-1b');
    expect(await embedder.embed(['a', 'b'])).toEqual([[1, 0], [0, 1]]);
    await embedder.embed(['a', 'b'], 'query');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://integrate.api.nvidia.com/v1/embeddings');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-nvidia');
    expect(JSON.parse(init.body as string).input_type).toBe('passage');
    expect(JSON.parse(fetchMock.mock.calls[1][1].body as string).input_type).toBe('query');
  });

  it('reads JSON out of a chat reply and reports a failed call', async () => {
    noKeys();
    vi.stubEnv('NVIDIA_API_KEY', 'test-nvidia');
    vi.stubGlobal('fetch', vi.fn(async () => reply({ choices: [{ message: { content: '```json\n{"score": 0.8}\n```' } }] })));
    expect(await chatJSON<{ score: number }>({ system: 's', user: 'u' })).toEqual({ score: 0.8 });

    vi.stubGlobal('fetch', vi.fn(async () => reply({ detail: 'Too Many Requests' }, false, 429)));
    await expect(chatJSON({ system: 's', user: 'u' })).rejects.toThrow('429');
  });
});

describe('extractJSON', () => {
  it('takes the JSON from fences, prose and reasoning blocks', () => {
    expect(extractJSON('<think>maybe {"a": 0}</think>Here it is: {"a": [1, 2]} Done.')).toEqual({ a: [1, 2] });
    expect(extractJSON('[{"a": 1}]')).toEqual([{ a: 1 }]);
    expect(() => extractJSON('no json here')).toThrow();
  });
});
