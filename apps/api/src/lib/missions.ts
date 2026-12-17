import { and, desc, eq, isNull, sql, type SQL } from 'drizzle-orm';
import { periodRange, type AdminMission } from '@leap/shared';
import type { Db } from '../db';
import { completions, missions, missionTemplates, users } from '../db/schema';

/** SQL condition: the completion falls in its mission's current period. */
function inCurrentPeriod(now: number): SQL {
  const day = periodRange('daily', now)!.start;
  const week = periodRange('weekly', now)!.start;
  const month = periodRange('monthly', now)!.start;
  const p = missionTemplates.period;
  const at = completions.createdAt;
  return sql`(${p} = 'once'
    OR (${p} = 'daily' AND ${at} >= ${day})
    OR (${p} = 'weekly' AND ${at} >= ${week})
    OR (${p} = 'monthly' AND ${at} >= ${month}))`;
}

export interface MissionFilter {
  userId?: number;
  missionId?: number;
  includeArchived?: boolean;
}

/**
 * Missions with their template data and progress for the current period,
 * computed in a single aggregate query (keeps D1's bound-parameter limit happy).
 */
export async function listMissions(db: Db, filter: MissionFilter = {}): Promise<AdminMission[]> {
  const now = Date.now();
  const current = inCurrentPeriod(now);
  const where: SQL[] = [];
  if (filter.userId !== undefined) where.push(eq(missions.userId, filter.userId));
  if (filter.missionId !== undefined) where.push(eq(missions.id, filter.missionId));
  if (!filter.includeArchived) where.push(isNull(missions.archivedAt));

  const rows = await db
    .select({
      id: missions.id,
      templateId: missions.templateId,
      userId: missions.userId,
      createdAt: missions.createdAt,
      archivedAt: missions.archivedAt,
      description: missionTemplates.description,
      targetCount: missionTemplates.targetCount,
      period: missionTemplates.period,
      proofType: missionTemplates.proofType,
      points: missionTemplates.points,
      bonusPoints: missionTemplates.bonusPoints,
      userName: users.name,
      userEmail: users.email,
      approved: sql<number>`coalesce(sum(case when ${completions.status} = 'approved' and ${current} then 1 else 0 end), 0)`.mapWith(Number),
      pending: sql<number>`coalesce(sum(case when ${completions.status} = 'pending' and ${current} then 1 else 0 end), 0)`.mapWith(Number),
    })
    .from(missions)
    .innerJoin(missionTemplates, eq(missionTemplates.id, missions.templateId))
    .innerJoin(users, eq(users.id, missions.userId))
    .leftJoin(completions, eq(completions.missionId, missions.id))
    .where(and(...where))
    .groupBy(missions.id)
    .orderBy(desc(missions.createdAt));

  return rows.map(({ approved, pending, ...m }) => {
    const range = periodRange(m.period, now);
    return {
      ...m,
      progress: {
        periodStart: range?.start ?? null,
        periodEnd: range?.end ?? null,
        approved,
        pending,
        target: m.targetCount,
        complete: approved >= m.targetCount,
      },
    };
  });
}

export async function getMission(db: Db, missionId: number) {
  const [mission] = await listMissions(db, { missionId, includeArchived: true });
  return mission;
}
