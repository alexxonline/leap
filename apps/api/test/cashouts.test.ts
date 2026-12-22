import { beforeEach, describe, expect, it } from 'vitest';
import { setup, type TestEnv } from './helpers';

let t: TestEnv;
let admin: Awaited<ReturnType<TestEnv['as']>>;
let user: Awaited<ReturnType<TestEnv['as']>>;
let userId: number;

/** Gives the user `points` by approving a completion worth that much. */
async function earn(points: number) {
  const mission = await t.assign((await t.makeTemplate({ points })).id, userId);
  const completion = await t.makeCompletion(mission.id);
  const res = await admin.post(`/admin/completions/${completion.id}/review`, { status: 'approved' });
  expect(res.status).toBe(200);
}

const request = (points: number) => user.post('/me/cashouts', { points });
const review = (id: number, status: 'approved' | 'rejected') => admin.post(`/admin/cashouts/${id}/review`, { status });
const balance = async () => (await user.get('/me/points')).body;

beforeEach(async () => {
  t = setup();
  admin = await t.as((await t.makeUser('admin')).id);
  userId = (await t.makeUser()).id;
  user = await t.as(userId);
  await t.saveSettings({ pointsPerUnit: 100, currency: 'EUR', minCashoutPoints: 500 });
  await earn(2000);
});

describe('requesting a cash-out', () => {
  it('holds the requested points and saves the rate', async () => {
    const res = await request(1250);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ points: 1250, pointsPerUnit: 100, currency: 'EUR', amountCents: 1250, status: 'pending' });
    expect(await balance()).toMatchObject({ balance: 2000, held: 1250, available: 750 });
  });

  it('rejects a request below the minimum', async () => {
    const res = await request(499);
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/minimum/);
  });

  it('rejects a request above the available points', async () => {
    expect((await request(2001)).status).toBe(400);
    expect((await balance()).held).toBe(0);
  });

  it('allows only one pending request at a time', async () => {
    expect((await request(500)).status).toBe(201);
    expect((await request(500)).status).toBe(409);
  });

  it('allows only one pending request when two arrive at once', async () => {
    const results = await Promise.all([request(500), request(500)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await balance()).held).toBe(500);
  });

  it('keeps the saved rate when settings change later', async () => {
    const { body } = await request(1000);
    await t.saveSettings({ pointsPerUnit: 10, currency: 'USD', minCashoutPoints: 500 });
    const [mine] = (await user.get('/me/cashouts')).body;
    expect(mine).toMatchObject({ id: body.id, pointsPerUnit: 100, currency: 'EUR', amountCents: 1000 });
  });

  it('requires a logged-in user', async () => {
    expect((await t.request('POST', '/me/cashouts', { points: 500 })).status).toBe(401);
  });
});

describe('reviewing a cash-out', () => {
  it('deducts the points when approved', async () => {
    const { body } = await request(1500);
    expect((await review(body.id, 'approved')).status).toBe(200);
    expect(await balance()).toMatchObject({ balance: 500, held: 0, available: 500 });

    const history = (await user.get('/me/points/history')).body;
    expect(history[0]).toMatchObject({ kind: 'cashout', amount: -1500, cashoutId: body.id });
  });

  it('releases the points when rejected', async () => {
    const { body } = await request(1500);
    expect((await review(body.id, 'rejected')).status).toBe(200);
    expect(await balance()).toMatchObject({ balance: 2000, held: 0, available: 2000 });
  });

  it('allows a new request once the previous one is reviewed', async () => {
    const { body } = await request(500);
    await review(body.id, 'approved');
    expect((await request(1500)).status).toBe(201);
    expect((await request(1)).status).toBe(409);
  });

  it('refuses a second review and deducts only once', async () => {
    const { body } = await request(1000);
    await review(body.id, 'approved');
    expect((await review(body.id, 'approved')).status).toBe(409);
    expect((await review(body.id, 'rejected')).status).toBe(409);
    expect((await balance()).balance).toBe(1000);
  });

  it('returns 404 for a cash-out that does not exist', async () => {
    expect((await review(9999, 'approved')).status).toBe(404);
  });

  it('is admin-only', async () => {
    const { body } = await request(500);
    expect((await user.post(`/admin/cashouts/${body.id}/review`, { status: 'approved' })).status).toBe(403);
    expect((await user.get('/admin/cashouts')).status).toBe(403);
    expect((await balance()).held).toBe(500);
  });
});
