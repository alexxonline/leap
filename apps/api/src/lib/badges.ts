import { and, desc, eq, isNull, sql, type SQL } from 'drizzle-orm';
import type { MyBadge } from '@leap/shared';
import type { Db } from '../db';
import { badgeAwards, badges, missions, missionTemplates, pointEntries, redemptions } from '../db/schema';

/** SQL condition: the award is a badge the user still has (not converted to points, prize not delivered). */
const isHeld = sql`(${badgeAwards.convertedPoints} is null and not exists (
  select 1 from ${redemptions} where ${redemptions.awardId} = ${badgeAwards.id} and ${redemptions.status} = 'delivered'))`;

/** SQL subquery: how many unredeemed copies of a badge a user holds. */
export const heldCount = (userId: number | typeof missions.userId, badgeId: number | typeof badges.id) =>
  sql<number>`(select count(*) from ${badgeAwards}
    where ${badgeAwards.userId} = ${userId} and ${badgeAwards.badgeId} = ${badgeId} and ${isHeld})`.mapWith(Number);

/**
 * Gives a user the badge for reaching a mission's target in a period, or its
 * points value if they already hold the maximum. The limit is checked inside the
 * insert, so simultaneous awards can't exceed it. Safe to call more than once.
 */
export async function awardBadge(
  db: Db,
  input: { badgeId: number; userId: number; missionId: number; periodStart: number },
  now: number,
) {
  const [badge] = await db
    .select()
    .from(badges)
    .where(and(eq(badges.id, input.badgeId), isNull(badges.archivedAt)));
  if (badge) {
    const held: SQL = heldCount(input.userId, badge.id);
    await db
      .insert(badgeAwards)
      .values({
        ...input,
        prize: badge.prize,
        convertedPoints: sql`case when ${held} < ${badge.maxHeld} then null else ${badge.points} end`,
        createdAt: now,
      })
      .onConflictDoNothing();
  }

  // Read back rather than using `returning`, so a retry still credits points if an earlier call stopped here.
  const [award] = await db
    .select()
    .from(badgeAwards)
    .where(and(eq(badgeAwards.missionId, input.missionId), eq(badgeAwards.periodStart, input.periodStart)));
  if (award?.convertedPoints) {
    await db
      .insert(pointEntries)
      .values({
        userId: award.userId,
        kind: 'badge',
        amount: award.convertedPoints,
        missionId: award.missionId,
        badgeAwardId: award.id,
        createdAt: now,
      })
      .onConflictDoNothing();
  }
}

const badgeColumns = {
  id: badges.id,
  name: badges.name,
  emoji: badges.emoji,
  color: badges.color,
  prize: badges.prize,
  maxHeld: badges.maxHeld,
  points: badges.points,
};

/** Badges the user holds, followed by others they can earn from their active missions. */
export async function listMyBadges(db: Db, userId: number): Promise<MyBadge[]> {
  const [awards, earnable] = await Promise.all([
    db
      .select({
        badge: badgeColumns,
        id: badgeAwards.id,
        prize: badgeAwards.prize,
        createdAt: badgeAwards.createdAt,
        redemptionId: redemptions.id,
      })
      .from(badgeAwards)
      .innerJoin(badges, eq(badges.id, badgeAwards.badgeId))
      .leftJoin(redemptions, and(eq(redemptions.awardId, badgeAwards.id), eq(redemptions.status, 'pending')))
      .where(and(eq(badgeAwards.userId, userId), isHeld))
      .orderBy(desc(badgeAwards.createdAt), desc(badgeAwards.id)),
    db
      .selectDistinct(badgeColumns)
      .from(missions)
      .innerJoin(missionTemplates, eq(missionTemplates.id, missions.templateId))
      .innerJoin(badges, eq(badges.id, missionTemplates.badgeId))
      .where(and(eq(missions.userId, userId), isNull(missions.archivedAt), isNull(badges.archivedAt))),
  ]);

  const byId = new Map<number, MyBadge>();
  for (const { badge, redemptionId, ...award } of awards) {
    const entry = byId.get(badge.id) ?? { ...badge, held: 0, awards: [] };
    entry.held++;
    entry.awards.push({ ...award, requested: redemptionId !== null });
    byId.set(badge.id, entry);
  }
  for (const badge of earnable) {
    if (!byId.has(badge.id)) byId.set(badge.id, { ...badge, held: 0, awards: [] });
  }
  return [...byId.values()];
}

/** Columns of a `Redemption`, for queries joining `redemptions`, `badge_awards` and `badges`. */
export const redemptionColumns = {
  id: redemptions.id,
  badgeName: badges.name,
  emoji: badges.emoji,
  color: badges.color,
  prize: badgeAwards.prize,
  status: redemptions.status,
  createdAt: redemptions.createdAt,
  reviewedAt: redemptions.reviewedAt,
};
