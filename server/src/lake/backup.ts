import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '@comeunity/shared';
import type { Embedder } from '../llm';

// The backup embedder: a small open meaning model (config.backup.model) that runs on
// this machine. It is downloaded once from Hugging Face into server/data/models; after
// that the library is not allowed to reach the internet. Passages and questions never
// leave the machine. Set BACKUP_EMBEDDINGS=off to switch it off (the tests do).
const MODELS = join(dirname(fileURLToPath(import.meta.url)), '../../data/models');

type Extractor = (texts: string[], options: { pooling: 'cls'; normalize: boolean }) => Promise<{ tolist(): number[][] }>;
let loading: Promise<Extractor> | null = null;

function load(): Promise<Extractor> {
  loading ??= (async () => {
    const { env, pipeline } = await import('@huggingface/transformers');
    env.cacheDir = MODELS;
    env.allowRemoteModels = !existsSync(join(MODELS, config.backup.model));
    return await pipeline('feature-extraction', config.backup.model, { dtype: config.backup.dtype }) as unknown as Extractor;
  })();
  // A failed load (no internet for the first download, say) is tried again next time.
  loading.catch(() => { loading = null; });
  return loading;
}

const backup: Embedder = {
  model: `${config.backup.model}@${config.backup.dtype}+title`,
  live: true,
  titled: true,
  async embed(texts, kind = 'passage') {
    const extract = await load();
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += config.backup.batch) {
      const batch = texts.slice(i, i + config.backup.batch).map(t => (kind === 'query' ? config.backup.queryPrefix + t : t));
      vectors.push(...(await extract(batch, { pooling: 'cls', normalize: true })).tolist());
    }
    return vectors;
  },
};

export function backupEmbedder(): Embedder | null {
  return process.env.BACKUP_EMBEDDINGS === 'off' || !config.backup.model ? null : backup;
}
