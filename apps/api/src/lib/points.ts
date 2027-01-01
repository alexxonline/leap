import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { DEFAULT_POINTS_SETTINGS, periodRange, type PointsBalance, type PointsSettings } from '@leap/shared';
import type { Db } from '../db';
import { cashouts, completions, missions, missionTemplates, pointEntries, settings } from '../db/schema';
import { awardBadge } from './badges';

const SETTINGS_ID = 1;

export async function getSettings(db: Db): Promise<PointsSettings> {
  const [row] = await db
    .select({
      pointsPerUnit: settings.pointsPerUnit,
      currency: settings.currency,
      minCashoutPoints: settings.minCashoutPoints,
    })
    .from(settings)
    .where(eq(settings.id, SETTINGS_ID));
  return row ?? DEFAULT_POINTS_SETTINGS;
}

export async function saveSettings(db: Db, input: PointsSettings): Promise<PointsSettings> {
  const values = { ...input, updatedAt: Date.now() };
  await db
    .insert(settings)
    .values({ id: SETTINGS_ID, ...values })
    .onConflictDoUpdate({ target: settings.id, set: values });
  return input;
}

const sumOf = (col: typeof pointEntries.amount | typeof cashouts.points) =>
  sql<number>`coalesce(sum(${col}), 0)`.mapWith(Number);

export async function getBalance(db: Db, userId: number): Promise<PointsBalance> {
  const [[ledger], [held], current] = await Promise.all([
    db.select({ balance: sumOf(pointEntries.amount) }).from(pointEntries).where(eq(pointEntries.userId, userId)),
    db
      .select({ points: sumOf(cashouts.points) })
      .from(cashouts)
      .where(and(eq(cashouts.userId, userId), eq(cashouts.status, 'pending'))),
    getSettings(db),
  ]);
  const balance = ledger?.balance ?? 0;
  const heldPoints = held?.points ?? 0;
  return { balance, held: heldPoints, available: balance - heldPoints, settings: current };
}

/**
 * Credits the points for a just-approved completion, plus the template's bonus
 * and badge if this approval brought the mission to its target for the period the
 * completion was logged in. Values are read from the template now and stored in
 * the ledger, so later template edits don't change them.
 *
 * Safe to call more than once: the unique indexes on `point_entries` and
 * `badge_awards` turn repeat credits into no-ops.
 */
export async function creditApprovedCompletion(db: Db, completionId: number, now = Date.now()) {
  const [row] = await db
    .select({
      missionId: completions.missionId,
      createdAt: completions.createdAt,
      userId: missions.userId,
      period: missionTemplates.period,
      target: missionTemplates.targetCount,
      points: missionTemplates.points,
      bonusPoints: missionTemplates.bonusPoints,
      badgeId: missionTemplates.badgeId,
    })
    .from(completions)
    .innerJoin(missions, eq(missions.id, completions.missionId))
    .innerJoin(missionTemplates, eq(missionTemplates.id, missions.templateId))
    .where(and(eq(completions.id, completionId), eq(completions.status, 'approved')));
  if (!row) return;

  if (row.points > 0) {
    await db
      .insert(pointEntries)
      .values({
        userId: row.userId,
        kind: 'completion',
        amount: row.points,
        completionId,
        missionId: row.missionId,
        createdAt: now,
      })
      .onConflictDoNothing();
  }

  if (row.bonusPoints === 0 && row.badgeId === null) return;
  const range = periodRange(row.period, row.createdAt);
  // `once` missions have a single all-time period; 0 keeps the unique indexes effective (NULLs never collide).
  const periodStart = range?.start ?? 0;
  const [approved] = await db
    .select({ count: sql<number>`count(*)`.mapWith(Number) })
    .from(completions)
    .where(
      and(
        eq(completions.missionId, row.missionId),
        eq(completions.status, 'approved'),
        range ? gte(completions.createdAt, range.start) : undefined,
        range ? lt(completions.createdAt, range.end) : undefined,
      ),
    );
  if ((approved?.count ?? 0) < row.target) return;

  if (row.bonusPoints > 0) {
    await db
      .insert(pointEntries)
      .values({
        userId: row.userId,
        kind: 'bonus',
        amount: row.bonusPoints,
        missionId: row.missionId,
        periodStart,
        createdAt: now,
      })
      .onConflictDoNothing();
  }
  if (row.badgeId !== null) {
    await awardBadge(db, { badgeId: row.badgeId, userId: row.userId, missionId: row.missionId, periodStart }, now);
  }
}
