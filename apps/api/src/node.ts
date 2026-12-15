import { serve } from '@hono/node-server';
import { createApp } from './app';
import { createNodeDb } from './db/node';
import type { AppDeps } from './types';

const deps: AppDeps = {
  db: createNodeDb(),
  config: {
    authMode: process.env.AUTH_MODE === 'google' ? 'google' : 'dev',
    secureCookies: process.env.NODE_ENV === 'production',
  },
};

const app = createApp(() => deps);
const port = Number(process.env.PORT ?? 8787);

serve({ fetch: app.fetch, port }, () => {
  console.log(`Leap API on http://localhost:${port} (auth: ${deps.config.authMode})`);
});
