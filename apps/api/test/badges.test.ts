import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { badgeAwards, missionTemplates, pointEntries } from '../src/db/schema';
import { creditApprovedCompletion } from '../src/lib/points';
import { setup, type TestEnv } from './helpers';

const DAY = 86_400_000;
const INPUT = { name: 'Gym hero', emoji: '💪', color: '#ff8800', prize: 'A smoothie', maxHeld: 3, points: 50 };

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

async function approve(missionId: number, createdAt?: number) {
  const { id } = await t.makeCompletion(missionId, createdAt);
  expect((await admin.post(`/admin/completions/${id}/review`, { status: 'approved' })).status).toBe(200);
  return id;
}

/** Earns the badge once through a new one-off mission. */
async function earn(badgeId: number, forUser = userId) {
  const mission = await t.assign((await t.makeTemplate({ badgeId })).id, forUser);
  return approve(mission.id);
}

const myBadges = async () => (await user.get('/me/badges')).body;
const balance = async () => (await user.get('/me/points')).body.balance;
const redeem = (awardId: number) => user.post(`/me/awards/${awardId}/redeem`);
const review = (id: number, status: string) => admin.post(`/admin/redemptions/${id}/review`, { status });

describe('earning badges', () => {
  it('awards the badge only when the target is reached', async () => {
    const badge = await t.makeBadge();
    const mission = await t.assign((await t.makeTemplate({ targetCount: 2, badgeId: badge.id })).id, userId);
    await approve(mission.id);
    expect(await myBadges()).toMatchObject([{ id: badge.id, held: 0, awards: [] }]);
    await approve(mission.id);
    expect(await myBadges()).toMatchObject([{ id: badge.id, held: 1, awards: [{ prize: 'A book', requested: false }] }]);
    expect((await user.get('/me/missions')).body[0].badge).toMatchObject({ id: badge.id, held: 1, maxHeld: 2 });
  });

  it('awards one badge per completed period', async () => {
    const badge = await t.makeBadge();
    const mission = await t.assign((await t.makeTemplate({ period: 'daily', badgeId: badge.id })).id, userId);
    await approve(mission.id, Date.now() - DAY);
    await approve(mission.id);
    expect((await myBadges())[0].held).toBe(2);
  });

  it('converts to points at the limit, across missions', async () => {
    const badge = await t.makeBadge({ maxHeld: 1, points: 70 });
    await earn(badge.id);
    expect(await balance()).toBe(0);
    await earn(badge.id);
    expect((await myBadges())[0].held).toBe(1);
    expect(await balance()).toBe(70);
    const [entry] = (await user.get('/me/points/history')).body;
    expect(entry).toMatchObject({ kind: 'badge', amount: 70, badgeName: 'Bookworm', description: 'Test mission' });
  });

  it('counts the limit per user and per badge', async () => {
    const a = await t.makeBadge({ maxHeld: 1 });
    const b = await t.makeBadge({ maxHeld: 1 });
    await earn(a.id, (await t.makeUser()).id);
    await earn(a.id);
    await earn(b.id);
    expect((await myBadges()).map((x: { held: number }) => x.held)).toEqual([1, 1]);
    expect(await balance()).toBe(0);
  });

  it('never exceeds the limit when approvals arrive at once', async () => {
    const badge = await t.makeBadge({ maxHeld: 1, points: 10 });
    await Promise.all([1, 2, 3].map(() => earn(badge.id)));
    expect((await myBadges())[0].held).toBe(1);
    expect(await balance()).toBe(20);
  });

  it('makes repeat credits a no-op, and recovers points missed by an interrupted one', async () => {
    const badge = await t.makeBadge({ maxHeld: 1, points: 10 });
    await earn(badge.id);
    const id = await earn(badge.id);
    await creditApprovedCompletion(t.db, id);
    expect(await t.db.select().from(badgeAwards)).toHaveLength(2);
    expect(await balance()).toBe(10);

    await t.db.delete(pointEntries);
    await creditApprovedCompletion(t.db, id);
    expect(await balance()).toBe(10);
  });

  it('keeps the prize it had when it was earned, and keeps badges when the limit is lowered', async () => {
    const badge = await t.makeBadge();
    await earn(badge.id);
    await earn(badge.id);
    expect((await admin.patch(`/admin/badges/${badge.id}`, { prize: 'A pen', maxHeld: 1 })).status).toBe(200);
    const [mine] = await myBadges();
    expect(mine).toMatchObject({ held: 2, maxHeld: 1, prize: 'A pen' });
    expect(mine.awards.map((a: { prize: string }) => a.prize)).toEqual(['A book', 'A book']);
  });
});

describe('redeeming badges', () => {
  let badgeId: number;
  let awardId: number;

  beforeEach(async () => {
    badgeId = (await t.makeBadge({ maxHeld: 1, points: 70 })).id;
    await earn(badgeId);
    awardId = (await myBadges())[0].awards[0].id;
  });

  it('keeps the slot taken while pending and frees it on delivery', async () => {
    const { status, body } = await redeem(awardId);
    expect(status).toBe(201);
    expect((await myBadges())[0]).toMatchObject({ held: 1, awards: [{ requested: true }] });
    await earn(badgeId);
    expect(await balance()).toBe(70);

    expect((await admin.get('/admin/redemptions')).body).toMatchObject([{ id: body.id, userId, prize: 'A book' }]);
    expect((await review(body.id, 'delivered')).status).toBe(200);
    expect((await myBadges())[0].held).toBe(0);
    expect((await user.get('/me/redemptions')).body).toMatchObject([{ status: 'delivered', badgeName: 'Bookworm' }]);

    await earn(badgeId);
    expect((await myBadges())[0].held).toBe(1);
    expect(await balance()).toBe(70);
  });

  it('returns the badge on rejection, so it can be requested again', async () => {
    const { body } = await redeem(awardId);
    expect((await review(body.id, 'rejected')).status).toBe(200);
    expect((await myBadges())[0]).toMatchObject({ held: 1, awards: [{ requested: false }] });
    expect((await redeem(awardId)).status).toBe(201);
  });

  it('refuses to redeem the same badge twice', async () => {
    const results = await Promise.all([redeem(awardId), redeem(awardId)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const id = results.find((r) => r.status === 201)!.body.id;
    await review(id, 'delivered');
    expect((await redeem(awardId)).status).toBe(409);
    expect((await review(id, 'rejected')).status).toBe(409);
    expect((await review(9999, 'delivered')).status).toBe(404);
  });

  it("refuses other users' badges and converted ones", async () => {
    const other = await t.as((await t.makeUser()).id);
    expect((await other.post(`/me/awards/${awardId}/redeem`)).status).toBe(404);
    expect((await other.get('/me/badges')).body).toEqual([]);

    await earn(badgeId);
    const converted = (await t.db.select().from(badgeAwards)).find((a) => a.convertedPoints !== null)!;
    expect((await redeem(converted.id)).status).toBe(404);
  });
});

describe('managing badges', () => {
  it('creates a badge and attaches it to a template', async () => {
    const { status, body } = await admin.post('/admin/badges', INPUT);
    expect(status).toBe(201);
    const template = { description: 'Gym', targetCount: 1, period: 'once', proofType: null, points: 0, bonusPoints: 0 };
    expect((await admin.post('/admin/templates', { ...template, badgeId: body.id })).body.badgeId).toBe(body.id);
    expect((await admin.post('/admin/templates', { ...template, badgeId: 9999 })).status).toBe(400);
  });

  it.each([{ emoji: 'abc' }, { emoji: '💪💪' }, { emoji: '' }, { color: 'red' }, { prize: ' ' }, { maxHeld: 0 }, { points: -1 }])(
    'rejects %o',
    async (bad) => {
      expect((await admin.post('/admin/badges', { ...INPUT, ...bad })).status).toBe(400);
    },
  );

  it.each(['🏳️‍🌈', '👩🏽‍💻', '🇪🇸', '❤️'])('accepts the emoji %s', async (emoji) => {
    expect((await admin.post('/admin/badges', { ...INPUT, emoji })).status).toBe(201);
  });

  it('stops awarding an archived badge, but earned copies stay redeemable', async () => {
    const badge = await t.makeBadge();
    await earn(badge.id);
    const template = await t.makeTemplate({ badgeId: badge.id });
    const mission = await t.assign(template.id, userId);
    expect((await admin.delete(`/admin/badges/${badge.id}`)).status).toBe(204);

    const [row] = await t.db.select().from(missionTemplates).where(eq(missionTemplates.id, template.id));
    expect(row!.badgeId).toBeNull();
    await approve(mission.id);
    const [mine] = await myBadges();
    expect(mine.held).toBe(1);
    expect((await redeem(mine.awards[0].id)).status).toBe(201);
  });
});
