import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Tests never load the backup model; the ones about it pass a stand-in.
  test: { env: { BACKUP_EMBEDDINGS: 'off' } },
});
