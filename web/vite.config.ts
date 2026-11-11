import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The API runs on :4100; the dev server proxies /api so the browser never
// needs to know that, and no key ever ships in the bundle.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4100' },
  },
});
