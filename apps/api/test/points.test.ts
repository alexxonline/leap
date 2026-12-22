import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { pointEntries } from '../src/db/schema';
import { creditApprovedCompletion } from '../src/lib/points';
import { setup, type TestEnv } from './helpers';

const DAY = 86_400_000;

let t: TestEnv;
let admin: Awaited<ReturnType<TestEnv['as']>>;
let user: Awaited<ReturnType<TestEnv['as']>>;
let userId: number;

beforeEach(async () => {
  t = setup();
  admin = await t.as((await t.makeUser('admin')).id);
  userId = (await t.makeUser()).id;
  user = await t.as(userId);
});

async function submit(missionId: number) {
  const res = await user.post(`/me/missions/${missionId}/completions`);
  expect(res.status).toBe(201);
  return res.body.id as number;
}

const review = (completionId: number, status: 'approved' | 'rejected') =>
  admin.post(`/admin/completions/${completionId}/review`, { status });

const balance = async () => (await user.get('/me/points')).body;

describe('completion points', () => {
  it('credits points when a completion is approved', async () => {
    const tpl = await t.makeTemplate({ points: 10 });
    const mission = await t.assign(tpl.id, userId);
    const id = await submit(mission.id);

    expect((await balance()).balance).toBe(0);
    expect((await review(id, 'approved')).status).toBe(200);
    expect(await balance()).toMatchObject({ balance: 10, held: 0, available: 10 });

    const history = (await user.get('/me/points/history')).body;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ kind: 'completion', amount: 10, description: 'Test mission' });
  });

  it('credits nothing for a rejected completion', async () => {
    const mission = await t.assign((await t.makeTemplate({ points: 10, bonusPoints: 5 })).id, userId);
    const id = await submit(mission.id);
    expect((await review(id, 'rejected')).status).toBe(200);
    expect((await balance()).balance).toBe(0);
  });

  it('refuses a second review and credits only once', async () => {
    const mission = await t.assign((await t.makeTemplate({ points: 10 })).id, userId);
    const id = await submit(mission.id);
    await review(id, 'approved');

    expect((await review(id, 'approved')).status).toBe(409);
    expect((await review(id, 'rejected')).status).toBe(409);
    expect((await balance()).balance).toBe(10);
  });

  it('returns 404 when reviewing a completion that does not exist', async () => {
    expect((await review(9999, 'approved')).status).toBe(404);
  });

  it('keeps credited points when the template changes later', async () => {
    const tpl = await t.makeTemplate({ points: 10 });
    const mission = await t.assign(tpl.id, userId);
    await review(await submit(mission.id), 'approved');

    const patch = await admin.patch(`/admin/templates/${tpl.id}`, { points: 999 });
    expect(patch.status).toBe(200);
    expect((await balance()).balance).toBe(10);
  });

  it('makes repeat credits a no-op', async () => {
    const mission = await t.assign((await t.makeTemplate({ points: 10, bonusPoints: 5 })).id, userId);
    const id = await submit(mission.id);
    await review(id, 'approved');

    await creditApprovedCompletion(t.db, id);
    await creditApprovedCompletion(t.db, id);
    const entries = await t.db.select().from(pointEntries).where(eq(pointEntries.userId, userId));
    expect(entries.map((e) => e.kind).sort()).toEqual(['bonus', 'completion']);
    expect((await balance()).balance).toBe(15);
  });
});

describe('bonus points', () => {
  it('credits the bonus only once the target is reached', async () => {
    const mission = await t.assign((await t.makeTemplate({ targetCount: 2, points: 10, bonusPoints: 50 })).id, userId);
    const first = await submit(mission.id);
    const second = await submit(mission.id);

    await review(first, 'approved');
    expect((await balance()).balance).toBe(10);

    await review(second, 'approved');
    expect((await balance()).balance).toBe(70);
    const kinds = (await user.get('/me/points/history')).body.map((e: { kind: string }) => e.kind);
    expect(kinds.sort()).toEqual(['bonus', 'completion', 'completion']);
  });

  it('does not count a rejected completion toward the target', async () => {
    const mission = await t.assign((await t.makeTemplate({ targetCount: 2, bonusPoints: 50 })).id, userId);
    const first = await submit(mission.id);
    const second = await submit(mission.id);
    await review(first, 'approved');
    await review(second, 'rejected');
    expect((await balance()).balance).toBe(0);
  });

  it('credits the bonus once per period', async () => {
    const mission = await t.assign((await t.makeTemplate({ period: 'daily', points: 1, bonusPoints: 5 })).id, userId);
    const yesterday = await t.makeCompletion(mission.id, Date.now() - DAY);
    const today = await submit(mission.id);

    expect((await review(yesterday.id, 'approved')).status).toBe(200);
    expect((await review(today, 'approved')).status).toBe(200);

    const bonuses = (await user.get('/me/points/history')).body.filter((e: { kind: string }) => e.kind === 'bonus');
    expect(bonuses).toHaveLength(2);
    expect(new Set(bonuses.map((e: { periodStart: number }) => e.periodStart)).size).toBe(2);
    expect((await balance()).balance).toBe(12);
  });

  it('refuses to approve past the target for a period', async () => {
    const mission = await t.assign((await t.makeTemplate({ points: 10, bonusPoints: 5 })).id, userId);
    // Two pending completions in the same period, inserted directly to get past the submission check.
    const a = await t.makeCompletion(mission.id);
    const b = await t.makeCompletion(mission.id);

    expect((await review(a.id, 'approved')).status).toBe(200);
    expect((await review(b.id, 'approved')).status).toBe(409);
    expect((await balance()).balance).toBe(15);
  });
});
