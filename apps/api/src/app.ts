import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { devAuth } from './auth/dev';
import { endSession, loadUser } from './auth/session';
import { admin } from './routes/admin';
import { me } from './routes/me';
import type { AppDeps, AppEnv } from './types';

/**
 * Builds the runtime-agnostic Hono app. `resolveDeps` receives the platform env
 * (empty on Node, the Worker bindings on Cloudflare) so the D1 entry point can
 * build its drizzle instance from `env.DB`.
 */
export function createApp(resolveDeps: (env: unknown) => AppDeps) {
  const app = new Hono<AppEnv>().basePath('/api');

  app.use(async (c, next) => {
    const { db, config } = resolveDeps(c.env);
    c.set('db', db);
    c.set('config', config);
    await next();
  });
  app.use(loadUser);

  app.get('/auth/config', (c) => c.json({ mode: c.var.config.authMode }));
  app.get('/auth/me', (c) => c.json(c.var.user));
  app.post('/auth/logout', async (c) => {
    await endSession(c);
    return c.body(null, 204);
  });

  app.route('/auth/dev', new Hono<AppEnv>().use(async (c, next) => {
    if (c.var.config.authMode !== 'dev') return c.notFound();
    await next();
  }).route('/', devAuth));

  app.route('/me', me);
  app.route('/admin', admin);

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: 'Internal server error' }, 500);
  });
  app.notFound((c) => c.json({ error: 'Not found' }, 404));

  return app;
}
