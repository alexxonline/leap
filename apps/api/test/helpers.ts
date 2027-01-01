import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { fileURLToPath } from 'node:url';
import type { Period, ProofType, Role } from '@leap/shared';
import { createApp } from '../src/app';
import type { AppConfig } from '../src/types';
import { schema } from '../src/db';
import { badges, completions, missions, missionTemplates, users } from '../src/db/schema';
import { saveSettings } from '../src/lib/points';

const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));

/** A fresh in-memory database with every migration applied, and the app wired to it. */
export function setup(config: Partial<AppConfig> = {}) {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder });
  const app = createApp(() => ({ db, config: { authMode: 'dev', secureCookies: false, ...config } }));

  /** Sends a request to the app, optionally with a session cookie. */
  async function request(method: string, path: string, body?: unknown, cookie?: string) {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (cookie) headers.cookie = cookie;
    const res = await app.request(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
  }

  /** Logs in as `userId` through the dev login and returns a client that sends its session cookie. */
  async function as(userId: number) {
    const res = await request('POST', '/auth/dev/login', { userId });
    if (res.status !== 200) throw new Error(`Login failed: ${res.status}`);
    const cookie = res.headers.get('set-cookie')!.split(';')[0]!;
    return {
      cookie,
      get: (path: string) => request('GET', path, undefined, cookie),
      post: (path: string, body?: unknown) => request('POST', path, body ?? {}, cookie),
      put: (path: string, body?: unknown) => request('PUT', path, body ?? {}, cookie),
      patch: (path: string, body?: unknown) => request('PATCH', path, body ?? {}, cookie),
      delete: (path: string) => request('DELETE', path, undefined, cookie),
    };
  }

  let seq = 0;

  async function makeUser(role: Role = 'user') {
    seq++;
    const [row] = await db
      .insert(users)
      .values({ email: `user${seq}@test.local`, name: `User ${seq}`, role, createdAt: Date.now() })
      .returning();
    return row!;
  }

  async function makeTemplate(
    input: Partial<{ targetCount: number; period: Period; proofType: ProofType | null; points: number; bonusPoints: number; badgeId: number | null }> = {},
  ) {
    const [row] = await db
      .insert(missionTemplates)
      .values({ description: 'Test mission', targetCount: 1, period: 'once', points: 0, bonusPoints: 0, createdAt: Date.now(), ...input })
      .returning();
    return row!;
  }

  async function makeBadge(input: Partial<{ maxHeld: number; points: number; prize: string }> = {}) {
    const [row] = await db
      .insert(badges)
      .values({ name: 'Bookworm', emoji: '📚', color: '#3a7bd5', prize: 'A book', maxHeld: 2, points: 100, createdAt: Date.now(), ...input })
      .returning();
    return row!;
  }

  async function assign(templateId: number, userId: number) {
    const [row] = await db.insert(missions).values({ templateId, userId, createdAt: Date.now() }).returning();
    return row!;
  }

  /** Inserts a pending completion directly, e.g. to place it in a past period. */
  async function makeCompletion(missionId: number, createdAt = Date.now()) {
    const [row] = await db.insert(completions).values({ missionId, createdAt }).returning();
    return row!;
  }

  return { db, app, request, as, makeUser, makeTemplate, makeBadge, assign, makeCompletion, saveSettings: saveSettings.bind(null, db) };
}

export type TestEnv = ReturnType<typeof setup>;
