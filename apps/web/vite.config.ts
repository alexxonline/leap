import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  server: {
    port: 5173,
    // Same-origin API calls in dev so the session cookie just works.
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:8787' },
  },
});
