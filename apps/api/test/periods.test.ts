import { periodRange } from '@leap/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setup, type TestEnv } from './helpers';

const utc = (s: string) => Date.parse(`${s}Z`);

describe('periodRange', () => {
  it('returns null for once', () => {
    expect(periodRange('once', utc('2026-12-16T12:00:00'))).toBeNull();
  });

  it('splits days at UTC midnight', () => {
    expect(periodRange('daily', utc('2026-12-16T23:59:59.999'))).toEqual({
      start: utc('2026-12-16T00:00:00'),
      end: utc('2026-12-17T00:00:00'),
    });
    expect(periodRange('daily', utc('2026-12-17T00:00:00'))!.start).toBe(utc('2026-12-17T00:00:00'));
  });

  it('starts weeks on Monday', () => {
    const week = { start: utc('2026-12-14T00:00:00'), end: utc('2026-12-21T00:00:00') };
    expect(periodRange('weekly', utc('2026-12-14T00:00:00'))).toEqual(week); // Monday
    expect(periodRange('weekly', utc('2026-12-16T12:00:00'))).toEqual(week); // Wednesday
    expect(periodRange('weekly', utc('2026-12-20T23:59:59.999'))).toEqual(week); // Sunday
  });

  it('handles weeks and months that cross a year end', () => {
    expect(periodRange('weekly', utc('2027-01-01T12:00:00'))).toEqual({
      start: utc('2026-12-28T00:00:00'),
      end: utc('2027-01-04T00:00:00'),
    });
    expect(periodRange('monthly', utc('2026-12-31T23:59:59.999'))).toEqual({
      start: utc('2026-12-01T00:00:00'),
      end: utc('2027-01-01T00:00:00'),
    });
  });

  it('handles February in a leap year', () => {
    expect(periodRange('monthly', utc('2028-02-29T12:00:00'))!.end).toBe(utc('2028-03-01T00:00:00'));
  });
});

describe('progress and bonuses across period boundaries', () => {
  // Wednesday; the week runs from Monday 14 to Monday 21 December.
  const NOW = utc('2026-12-16T12:00:00');
  const WEEK_START = utc('2026-12-14T00:00:00');

  let t: TestEnv;
  let admin: Awaited<ReturnType<TestEnv['as']>>;
  let user: Awaited<ReturnType<TestEnv['as']>>;
  let userId: number;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    t = setup();
    admin = await t.as((await t.makeUser('admin')).id);
    userId = (await t.makeUser()).id;
    user = await t.as(userId);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const approve = (id: number) => admin.post(`/admin/completions/${id}/review`, { status: 'approved' });

  it('counts only completions from the current period', async () => {
    const mission = await t.assign((await t.makeTemplate({ period: 'weekly' })).id, userId);
    await approve((await t.makeCompletion(mission.id, WEEK_START - 1)).id);

    const [listed] = (await user.get('/me/missions')).body;
    expect(listed.progress).toMatchObject({ approved: 0, periodStart: WEEK_START, complete: false });
    expect((await user.post(`/me/missions/${mission.id}/completions`)).status).toBe(201);
    expect((await user.post(`/me/missions/${mission.id}/completions`)).status).toBe(409);
  });

  it('counts a completion at the exact start of the period', async () => {
    const mission = await t.assign((await t.makeTemplate({ period: 'weekly' })).id, userId);
    await approve((await t.makeCompletion(mission.id, WEEK_START)).id);

    const [listed] = (await user.get('/me/missions')).body;
    expect(listed.progress).toMatchObject({ approved: 1, complete: true });
    expect((await user.post(`/me/missions/${mission.id}/completions`)).status).toBe(409);
  });

  it('never resets a once mission', async () => {
    const mission = await t.assign((await t.makeTemplate({ period: 'once' })).id, userId);
    await approve((await t.makeCompletion(mission.id, utc('2020-01-01T00:00:00'))).id);
    expect((await user.post(`/me/missions/${mission.id}/completions`)).status).toBe(409);
  });

  it('credits the bonus for the period the completion was logged in', async () => {
    const mission = await t.assign((await t.makeTemplate({ period: 'weekly', targetCount: 2, bonusPoints: 50 })).id, userId);
    // One completion each side of the boundary: neither week reaches the target.
    const lastWeek = await t.makeCompletion(mission.id, WEEK_START - 1);
    const thisWeek = await t.makeCompletion(mission.id, WEEK_START);
    expect((await approve(lastWeek.id)).status).toBe(200);
    expect((await approve(thisWeek.id)).status).toBe(200);
    expect((await user.get('/me/points')).body.balance).toBe(0);

    // Late review of a second completion from last week completes that week.
    const lateLastWeek = await t.makeCompletion(mission.id, WEEK_START - 2 * 86_400_000);
    expect((await approve(lateLastWeek.id)).status).toBe(200);
    const [bonus] = (await user.get('/me/points/history')).body;
    expect(bonus).toMatchObject({ kind: 'bonus', amount: 50, periodStart: utc('2026-12-07T00:00:00') });
  });

  it('checks the target of the period the completion was logged in', async () => {
    const mission = await t.assign((await t.makeTemplate({ period: 'weekly' })).id, userId);
    await approve((await t.makeCompletion(mission.id, WEEK_START)).id);
    // Last week still has room, even though this week is full.
    expect((await approve((await t.makeCompletion(mission.id, WEEK_START - 1)).id)).status).toBe(200);
    expect((await approve((await t.makeCompletion(mission.id, WEEK_START + 1)).id)).status).toBe(409);
  });
});
