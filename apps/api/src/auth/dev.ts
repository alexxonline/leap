import { zValidator } from '@hono/zod-validator';
import { asc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { users } from '../db/schema';
import type { AppEnv } from '../types';
import { startSession } from './session';

/**
 * Login simulator for development: pick any existing user and become them.
 * Only mounted when AUTH_MODE=dev. Google login will live next to this file.
 */
export const devAuth = new Hono<AppEnv>()
  .get('/users', async (c) => {
    const rows = await c.var.db.select().from(users).orderBy(asc(users.role), asc(users.name));
    return c.json(rows);
  })
  .post('/login', zValidator('json', z.object({ userId: z.number().int() })), async (c) => {
    const { userId } = c.req.valid('json');
    const [user] = await c.var.db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new HTTPException(404, { message: 'User not found' });
    await startSession(c, user.id);
    return c.json(user);
  });
