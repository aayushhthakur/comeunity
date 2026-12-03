import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';

// The API runs on :4100; the dev server proxies /api so the browser never
// needs to know that, and no key ever ships in the bundle.
export default defineConfig({
  plugins: [react()],
  // '@/...' is the alias shadcn/ui components import from.
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:4100' },
    // A GitHub Codespace serves the demo from a *.app.github.dev address, which Vite blocks by default.
    allowedHosts: ['.app.github.dev'],
  },
});
