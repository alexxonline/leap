import { and, eq, gt } from 'drizzle-orm';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import type { User } from '@leap/shared';
import { sessions, users } from '../db/schema';
import type { AppEnv } from '../types';

const COOKIE = 'leap_session';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Creates a session for `userId` and sets the cookie. Used by every login provider. */
export async function startSession(c: Context<AppEnv>, userId: number) {
  const id = randomToken();
  const expiresAt = Date.now() + SESSION_TTL_MS;
  await c.var.db.insert(sessions).values({ id, userId, expiresAt });
  setCookie(c, COOKIE, id, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: c.var.config.secureCookies,
    expires: new Date(expiresAt),
  });
}

export async function endSession(c: Context<AppEnv>) {
  const id = getCookie(c, COOKIE);
  if (id) await c.var.db.delete(sessions).where(eq(sessions.id, id));
  deleteCookie(c, COOKIE, { path: '/' });
}

/** Resolves the current user from the session cookie (or null). */
export const loadUser = createMiddleware<AppEnv>(async (c, next) => {
  const id = getCookie(c, COOKIE);
  let user: User | null = null;
  if (id) {
    const [row] = await c.var.db
      .select({ user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.id, id), gt(sessions.expiresAt, Date.now())));
    user = row?.user ?? null;
  }
  c.set('user', user);
  await next();
});

export const requireUser = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.var.user) throw new HTTPException(401, { message: 'Not logged in' });
  await next();
});

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.var.user) throw new HTTPException(401, { message: 'Not logged in' });
  if (c.var.user.role !== 'admin') throw new HTTPException(403, { message: 'Admins only' });
  await next();
});

/** Narrow `c.var.user` after requireUser/requireAdmin. */
export function currentUser(c: Context<AppEnv>): User {
  const user = c.var.user;
  if (!user) throw new HTTPException(401, { message: 'Not logged in' });
  return user;
}
