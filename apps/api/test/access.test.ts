import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { sessions } from '../src/db/schema';
import { setup, type TestEnv } from './helpers';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const ADMIN_ROUTES: [string, string][] = [
  ['GET', '/admin/users'],
  ['POST', '/admin/users'],
  ['PATCH', '/admin/users/1'],
  ['GET', '/admin/templates'],
  ['POST', '/admin/templates'],
  ['PATCH', '/admin/templates/1'],
  ['DELETE', '/admin/templates/1'],
  ['GET', '/admin/missions'],
  ['POST', '/admin/missions'],
  ['DELETE', '/admin/missions/1'],
  ['GET', '/admin/completions'],
  ['GET', '/admin/completions/1/proof'],
  ['POST', '/admin/completions/1/proof/shrink'],
  ['DELETE', '/admin/completions/1/proof'],
  ['POST', '/admin/completions/1/review'],
  ['GET', '/admin/settings'],
  ['PUT', '/admin/settings'],
  ['GET', '/admin/cashouts'],
  ['POST', '/admin/cashouts/1/review'],
  ['GET', '/admin/badges'],
  ['POST', '/admin/badges'],
  ['PATCH', '/admin/badges/1'],
  ['DELETE', '/admin/badges/1'],
  ['GET', '/admin/redemptions'],
  ['POST', '/admin/redemptions/1/review'],
  ['GET', '/admin/storage'],
  ['GET', '/admin/storage/purge?status=approved&olderThanDays=0'],
  ['POST', '/admin/storage/purge'],
];

const USER_ROUTES: [string, string][] = [
  ['GET', '/me/missions'],
  ['GET', '/me/missions/1/completions'],
  ['POST', '/me/missions/1/completions'],
  ['GET', '/me/completions/1/proof'],
  ['DELETE', '/me/completions/1'],
  ['GET', '/me/points'],
  ['GET', '/me/points/history'],
  ['GET', '/me/cashouts'],
  ['POST', '/me/cashouts'],
  ['GET', '/me/badges'],
  ['GET', '/me/redemptions'],
  ['POST', '/me/awards/1/redeem'],
];

let t: TestEnv;

beforeEach(() => {
  t = setup();
});

const send = (method: string, path: string, cookie?: string) =>
  t.request(method, path, method === 'GET' || method === 'DELETE' ? undefined : {}, cookie);

describe('logged out', () => {
  it('reports no user', async () => {
    expect((await t.request('GET', '/auth/me')).body).toBeNull();
  });

  it.each([...USER_ROUTES, ...ADMIN_ROUTES])('%s %s returns 401', async (method, path) => {
    expect((await send(method, path)).status).toBe(401);
  });
});

describe('regular user', () => {
  it.each(ADMIN_ROUTES)('%s %s returns 403', async (method, path) => {
    const user = await t.as((await t.makeUser()).id);
    expect((await send(method, path, user.cookie)).status).toBe(403);
  });
});

describe('sessions', () => {
  it('identifies the logged-in user', async () => {
    const created = await t.makeUser();
    const user = await t.as(created.id);
    expect((await user.get('/auth/me')).body).toMatchObject({ id: created.id, role: 'user' });
  });

  it('sets an httpOnly cookie, and Secure only when configured', async () => {
    const userId = (await t.makeUser()).id;
    const plain = await t.request('POST', '/auth/dev/login', { userId });
    expect(plain.headers.get('set-cookie')).toMatch(/HttpOnly/);
    expect(plain.headers.get('set-cookie')).not.toMatch(/Secure/);

    const secure = setup({ secureCookies: true });
    const secureUserId = (await secure.makeUser()).id;
    const res = await secure.request('POST', '/auth/dev/login', { userId: secureUserId });
    expect(res.headers.get('set-cookie')).toMatch(/Secure/);
  });

  it('ends the session on logout', async () => {
    const user = await t.as((await t.makeUser()).id);
    expect((await user.post('/auth/logout')).status).toBe(204);
    expect((await user.get('/me/missions')).status).toBe(401);
  });

  it('ignores an expired session', async () => {
    const user = await t.as((await t.makeUser()).id);
    const id = user.cookie.split('=')[1]!;
    await t.db.update(sessions).set({ expiresAt: Date.now() - 1 }).where(eq(sessions.id, id));
    expect((await user.get('/me/missions')).status).toBe(401);
  });

  it('ignores an unknown session id', async () => {
    expect((await send('GET', '/me/missions', 'leap_session=nope')).status).toBe(401);
  });

  it('returns 404 for login with an unknown user', async () => {
    expect((await t.request('POST', '/auth/dev/login', { userId: 9999 })).status).toBe(404);
  });
});

describe('dev login', () => {
  it('is not mounted outside dev mode', async () => {
    const prod = setup({ authMode: 'google' });
    const userId = (await prod.makeUser()).id;
    expect((await prod.request('GET', '/auth/config')).body).toEqual({ mode: 'google' });
    expect((await prod.request('GET', '/auth/dev/users')).status).toBe(404);
    expect((await prod.request('POST', '/auth/dev/login', { userId })).status).toBe(404);
  });
});

describe("other users' data", () => {
  let ownerId: number;
  let missionId: number;
  let completionId: number;
  let other: Awaited<ReturnType<TestEnv['as']>>;

  beforeEach(async () => {
    ownerId = (await t.makeUser()).id;
    missionId = (await t.assign((await t.makeTemplate({ proofType: 'image', targetCount: 5 })).id, ownerId)).id;
    const owner = await t.as(ownerId);
    completionId = (await owner.post(`/me/missions/${missionId}/completions`, { proof: PNG })).body.id;
    other = await t.as((await t.makeUser()).id);
  });

  it('hides the mission from the mission list', async () => {
    expect((await other.get('/me/missions')).body).toEqual([]);
  });

  it('returns 404 for the mission completions', async () => {
    expect((await other.get(`/me/missions/${missionId}/completions`)).status).toBe(404);
  });

  it('returns 404 when submitting to the mission', async () => {
    expect((await other.post(`/me/missions/${missionId}/completions`, { proof: PNG })).status).toBe(404);
  });

  it('returns 404 for the image proof', async () => {
    expect((await other.get(`/me/completions/${completionId}/proof`)).status).toBe(404);
  });

  it('returns 404 when withdrawing the completion, and keeps it', async () => {
    expect((await other.delete(`/me/completions/${completionId}`)).status).toBe(404);
    const owner = await t.as(ownerId);
    expect((await owner.get(`/me/missions/${missionId}/completions`)).body).toHaveLength(1);
  });
});

describe('admin users', () => {
  it('cannot remove their own admin role', async () => {
    const adminId = (await t.makeUser('admin')).id;
    const admin = await t.as(adminId);
    expect((await admin.patch(`/admin/users/${adminId}`, { role: 'user' })).status).toBe(409);
    expect((await admin.get('/auth/me')).body.role).toBe('admin');
  });
});
