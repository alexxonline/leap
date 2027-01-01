import { zValidator } from '@hono/zod-validator';
import { and, asc, desc, eq, gte, isNotNull, isNull, lt, lte, ne, sql, type SQL } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import {
  CASHOUT_STATUSES,
  COMPLETION_STATUSES,
  IMAGE_PURGE_STATUSES,
  isEmoji,
  PERIODS,
  periodRange,
  PROOF_TYPES,
  REDEMPTION_STATUSES,
  ROLES,
  type AdminCashout,
  type AdminRedemption,
  type CompletionStatus,
  type ImagePurgeFilter,
  type ShrinkResult,
  type StorageStats,
  type StorageTotal,
} from '@leap/shared';
import { currentUser, requireAdmin } from '../auth/session';
import type { Db } from '../db';
import {
  badgeAwards,
  badges,
  cashouts,
  completions,
  missions,
  missionTemplates,
  pointEntries,
  redemptions,
  users,
} from '../db/schema';
import { redemptionColumns } from '../lib/badges';
import { listMissions } from '../lib/missions';
import { creditApprovedCompletion, getSettings, saveSettings } from '../lib/points';
import { imageResponse, imageSize, listedProof, shrinkImageProof } from '../lib/proof';
import type { AppEnv } from '../types';

const idParam = zValidator('param', z.object({ id: z.coerce.number().int() }));

const userInput = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: z.string().trim().min(1).max(100),
  role: z.enum(ROLES).default('user'),
});

// No defaults here: on a partial update, an omitted field must stay unchanged.
const userUpdate = z.object({ name: userInput.shape.name, role: z.enum(ROLES) }).partial();

const templateInput = z.object({
  description: z.string().trim().min(1).max(2000),
  targetCount: z.number().int().min(1).max(1000),
  period: z.enum(PERIODS),
  proofType: z.enum(PROOF_TYPES).nullable(),
  points: z.number().int().min(0).max(1_000_000),
  bonusPoints: z.number().int().min(0).max(1_000_000),
  badgeId: z.number().int().nullable(),
});

const badgeInput = z.object({
  name: z.string().trim().min(1).max(60),
  emoji: z.string().trim().max(32).refine(isEmoji, 'Use a single emoji'),
  color: z.string().regex(/^#[0-9a-f]{6}$/i, 'Use a #rrggbb color'),
  prize: z.string().trim().min(1).max(200),
  maxHeld: z.number().int().min(1).max(1000),
  points: z.number().int().min(0).max(1_000_000),
});

/** Throws unless the badge exists and isn't archived. */
async function assertBadgeUsable(db: Db, badgeId: number | null | undefined) {
  if (badgeId == null) return;
  const [badge] = await db
    .select({ id: badges.id })
    .from(badges)
    .where(and(eq(badges.id, badgeId), isNull(badges.archivedAt)));
  if (!badge) throw new HTTPException(400, { message: 'Badge not found' });
}

const settingsInput = z.object({
  pointsPerUnit: z.number().int().min(1).max(1_000_000),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code, e.g. EUR'),
  minCashoutPoints: z.number().int().min(1).max(100_000_000),
});

const reviewInput = zValidator('json', z.object({ status: z.enum(['approved', 'rejected']) }));

/** Throws if approving this completion would exceed the target of the period it was logged in. */
async function assertBelowTarget(db: Db, completionId: number) {
  const [row] = await db
    .select({
      missionId: completions.missionId,
      createdAt: completions.createdAt,
      period: missionTemplates.period,
      target: missionTemplates.targetCount,
    })
    .from(completions)
    .innerJoin(missions, eq(missions.id, completions.missionId))
    .innerJoin(missionTemplates, eq(missionTemplates.id, missions.templateId))
    .where(eq(completions.id, completionId));
  if (!row) throw new HTTPException(404, { message: 'Completion not found' });
  const range = periodRange(row.period, row.createdAt);
  const approved = await db
    .select({ id: completions.id })
    .from(completions)
    .where(
      and(
        eq(completions.missionId, row.missionId),
        eq(completions.status, 'approved'),
        ne(completions.id, completionId),
        range ? gte(completions.createdAt, range.start) : undefined,
        range ? lt(completions.createdAt, range.end) : undefined,
      ),
    );
  if (approved.length >= row.target) {
    throw new HTTPException(409, { message: 'Target already reached for that period' });
  }
}

const DAY = 86_400_000;

/** Image proofs that are still stored. */
const hasImage = and(eq(completions.proofType, 'image'), isNotNull(completions.proof));

const purgeFilter = z.object({
  status: z.enum(IMAGE_PURGE_STATUSES),
  olderThanDays: z.coerce.number().int().min(0).max(3650),
});

/** Stored images matching a bulk-deletion filter. Pending completions are never included. */
function purgeWhere({ status, olderThanDays }: ImagePurgeFilter, now: number) {
  return and(
    hasImage,
    status === 'reviewed' ? ne(completions.status, 'pending') : eq(completions.status, status),
    lte(completions.reviewedAt, now - olderThanDays * DAY),
  );
}

const bytes = (col: SQL | typeof completions.proof) =>
  sql<number>`coalesce(sum(length(cast(${col} as blob))), 0)`.mapWith(Number);
const count = () => sql<number>`count(*)`.mapWith(Number);

async function imageTotals(db: Db, where: SQL | undefined): Promise<StorageTotal> {
  const [row] = await db.select({ count: count(), bytes: bytes(completions.proof) }).from(completions).where(where);
  return row ?? { count: 0, bytes: 0 };
}

export const admin = new Hono<AppEnv>()
  .use(requireAdmin)

  // ---- Users ----
  .get('/users', async (c) => {
    return c.json(await c.var.db.select().from(users).orderBy(asc(users.name)));
  })
  .post('/users', zValidator('json', userInput), async (c) => {
    const input = c.req.valid('json');
    const [dupe] = await c.var.db.select({ id: users.id }).from(users).where(eq(users.email, input.email));
    if (dupe) throw new HTTPException(409, { message: 'A user with that email already exists' });
    const [row] = await c.var.db.insert(users).values({ ...input, createdAt: Date.now() }).returning();
    return c.json(row, 201);
  })
  .patch('/users/:id', idParam, zValidator('json', userUpdate), async (c) => {
    const { id } = c.req.valid('param');
    const input = c.req.valid('json');
    if (id === currentUser(c).id && input.role && input.role !== 'admin') {
      throw new HTTPException(409, { message: 'You cannot remove your own admin role' });
    }
    const [row] = await c.var.db.update(users).set(input).where(eq(users.id, id)).returning();
    if (!row) throw new HTTPException(404, { message: 'User not found' });
    return c.json(row);
  })

  // ---- Templates ----
  .get('/templates', zValidator('query', z.object({ archived: z.literal('1').optional() })), async (c) => {
    const showArchived = c.req.valid('query').archived === '1';
    const rows = await c.var.db
      .select()
      .from(missionTemplates)
      .where(showArchived ? undefined : isNull(missionTemplates.archivedAt))
      .orderBy(desc(missionTemplates.createdAt));
    return c.json(rows);
  })
  .post('/templates', zValidator('json', templateInput), async (c) => {
    await assertBadgeUsable(c.var.db, c.req.valid('json').badgeId);
    const [row] = await c.var.db
      .insert(missionTemplates)
      .values({ ...c.req.valid('json'), createdBy: currentUser(c).id, createdAt: Date.now() })
      .returning();
    return c.json(row, 201);
  })
  .patch('/templates/:id', idParam, zValidator('json', templateInput.partial()), async (c) => {
    await assertBadgeUsable(c.var.db, c.req.valid('json').badgeId);
    const [row] = await c.var.db
      .update(missionTemplates)
      .set(c.req.valid('json'))
      .where(eq(missionTemplates.id, c.req.valid('param').id))
      .returning();
    if (!row) throw new HTTPException(404, { message: 'Template not found' });
    return c.json(row);
  })
  .delete('/templates/:id', idParam, async (c) => {
    // Soft delete: hides the template from new assignments, existing missions keep working.
    await c.var.db
      .update(missionTemplates)
      .set({ archivedAt: Date.now() })
      .where(eq(missionTemplates.id, c.req.valid('param').id));
    return c.body(null, 204);
  })

  // ---- Missions (template assignments) ----
  .get('/missions', zValidator('query', z.object({ userId: z.coerce.number().int().optional() })), async (c) => {
    return c.json(await listMissions(c.var.db, { userId: c.req.valid('query').userId }));
  })
  .post(
    '/missions',
    zValidator('json', z.object({ templateId: z.number().int(), userIds: z.array(z.number().int()).min(1).max(50) })),
    async (c) => {
      const { templateId, userIds } = c.req.valid('json');
      const [template] = await c.var.db
        .select()
        .from(missionTemplates)
        .where(and(eq(missionTemplates.id, templateId), isNull(missionTemplates.archivedAt)));
      if (!template) throw new HTTPException(404, { message: 'Template not found' });
      const now = Date.now();
      const rows = await c.var.db
        .insert(missions)
        .values([...new Set(userIds)].map((userId) => ({ templateId, userId, assignedBy: currentUser(c).id, createdAt: now })))
        .returning();
      return c.json(rows, 201);
    },
  )
  .delete('/missions/:id', idParam, async (c) => {
    await c.var.db.update(missions).set({ archivedAt: Date.now() }).where(eq(missions.id, c.req.valid('param').id));
    return c.body(null, 204);
  })

  // ---- Completion review ----
  .get('/completions', zValidator('query', z.object({ status: z.enum(COMPLETION_STATUSES).default('pending') })), async (c) => {
    const rows = await c.var.db
      .select({
        id: completions.id,
        missionId: completions.missionId,
        note: completions.note,
        proofType: completions.proofType,
        proof: listedProof,
        imageSize,
        status: completions.status,
        createdAt: completions.createdAt,
        reviewedAt: completions.reviewedAt,
        userId: users.id,
        userName: users.name,
        description: missionTemplates.description,
      })
      .from(completions)
      .innerJoin(missions, eq(missions.id, completions.missionId))
      .innerJoin(users, eq(users.id, missions.userId))
      .innerJoin(missionTemplates, eq(missionTemplates.id, missions.templateId))
      .where(eq(completions.status, c.req.valid('query').status))
      .orderBy(desc(completions.createdAt))
      .limit(200);
    return c.json(rows);
  })
  .get('/completions/:id/proof', idParam, async (c) => {
    const [row] = await c.var.db
      .select({ proof: completions.proof })
      .from(completions)
      .where(and(eq(completions.id, c.req.valid('param').id), eq(completions.proofType, 'image')));
    return imageResponse(row?.proof ?? null);
  })
  /**
   * Shrinks a reviewed completion's image to a thumbnail. Kept separate from the
   * review so that, if this request fails (e.g. CPU limit on the Workers free
   * plan), the review is already saved and the original image is untouched.
   */
  .post('/completions/:id/proof/shrink', idParam, async (c) => {
    const id = c.req.valid('param').id;
    const [row] = await c.var.db
      .select({ proof: completions.proof, status: completions.status })
      .from(completions)
      .where(and(eq(completions.id, id), hasImage));
    if (!row) throw new HTTPException(404, { message: 'No image proof' });
    if (row.status === 'pending') throw new HTTPException(409, { message: 'Review the completion first' });
    const bytesBefore = row.proof!.length;
    let thumbnail: string | null;
    try {
      thumbnail = shrinkImageProof(row.proof);
    } catch (err) {
      console.error('Could not shrink image proof', id, err);
      return c.json<ShrinkResult>({ result: 'failed', bytesBefore });
    }
    if (!thumbnail || thumbnail.length >= bytesBefore) return c.json<ShrinkResult>({ result: 'unchanged', bytesBefore });
    await c.var.db.update(completions).set({ proof: thumbnail }).where(eq(completions.id, id));
    return c.json<ShrinkResult>({ result: 'shrunk', bytesBefore, bytesAfter: thumbnail.length });
  })
  .delete('/completions/:id/proof', idParam, async (c) => {
    const [row] = await c.var.db
      .update(completions)
      .set({ proof: null })
      .where(and(eq(completions.id, c.req.valid('param').id), hasImage))
      .returning({ id: completions.id });
    if (!row) throw new HTTPException(404, { message: 'No image proof' });
    return c.body(null, 204);
  })
  .post(
    '/completions/:id/review',
    idParam,
    reviewInput,
    async (c) => {
      const { id } = c.req.valid('param');
      const { status } = c.req.valid('json');
      if (status === 'approved') await assertBelowTarget(c.var.db, id);
      // Reviews are final: the `pending` condition makes sure points are credited at most once,
      // even if two admins review the same completion at the same time.
      // Image proofs are shrunk afterwards by a separate request (see `/completions/:id/proof/shrink`).
      const [row] = await c.var.db
        .update(completions)
        .set({ status, reviewedAt: Date.now(), reviewedBy: currentUser(c).id })
        .where(and(eq(completions.id, id), eq(completions.status, 'pending')))
        .returning({ id: completions.id, status: completions.status, reviewedAt: completions.reviewedAt });
      if (!row) {
        const [exists] = await c.var.db.select({ id: completions.id }).from(completions).where(eq(completions.id, id));
        if (!exists) throw new HTTPException(404, { message: 'Completion not found' });
        throw new HTTPException(409, { message: 'This completion has already been reviewed' });
      }
      if (status === 'approved') await creditApprovedCompletion(c.var.db, id);
      return c.json(row);
    },
  )

  // ---- Points ----
  .get('/settings', async (c) => c.json(await getSettings(c.var.db)))
  .put('/settings', zValidator('json', settingsInput), async (c) => {
    return c.json(await saveSettings(c.var.db, c.req.valid('json')));
  })
  .get('/cashouts', zValidator('query', z.object({ status: z.enum(CASHOUT_STATUSES).default('pending') })), async (c) => {
    const rows = await c.var.db
      .select({
        id: cashouts.id,
        points: cashouts.points,
        pointsPerUnit: cashouts.pointsPerUnit,
        currency: cashouts.currency,
        amountCents: cashouts.amountCents,
        status: cashouts.status,
        createdAt: cashouts.createdAt,
        reviewedAt: cashouts.reviewedAt,
        userId: users.id,
        userName: users.name,
        userEmail: users.email,
      })
      .from(cashouts)
      .innerJoin(users, eq(users.id, cashouts.userId))
      .where(eq(cashouts.status, c.req.valid('query').status))
      .orderBy(desc(cashouts.createdAt))
      .limit(200);
    return c.json<AdminCashout[]>(rows);
  })
  /** Approve after paying the user outside the app: this deducts the points. Rejecting releases them. */
  .post('/cashouts/:id/review', idParam, reviewInput, async (c) => {
    const { id } = c.req.valid('param');
    const { status } = c.req.valid('json');
    const now = Date.now();
    const [row] = await c.var.db
      .update(cashouts)
      .set({ status, reviewedAt: now, reviewedBy: currentUser(c).id })
      .where(and(eq(cashouts.id, id), eq(cashouts.status, 'pending')))
      .returning();
    if (!row) {
      const [exists] = await c.var.db.select({ id: cashouts.id }).from(cashouts).where(eq(cashouts.id, id));
      if (!exists) throw new HTTPException(404, { message: 'Cash-out not found' });
      throw new HTTPException(409, { message: 'This cash-out has already been reviewed' });
    }
    if (status === 'approved') {
      await c.var.db
        .insert(pointEntries)
        .values({ userId: row.userId, kind: 'cashout', amount: -row.points, cashoutId: row.id, createdAt: now })
        .onConflictDoNothing();
    }
    return c.json({ id: row.id, status: row.status, reviewedAt: row.reviewedAt });
  })

  // ---- Badges ----
  .get('/badges', async (c) => {
    return c.json(await c.var.db.select().from(badges).where(isNull(badges.archivedAt)).orderBy(asc(badges.name)));
  })
  .post('/badges', zValidator('json', badgeInput), async (c) => {
    const [row] = await c.var.db
      .insert(badges)
      .values({ ...c.req.valid('json'), createdBy: currentUser(c).id, createdAt: Date.now() })
      .returning();
    return c.json(row, 201);
  })
  .patch('/badges/:id', idParam, zValidator('json', badgeInput.partial()), async (c) => {
    const [row] = await c.var.db
      .update(badges)
      .set(c.req.valid('json'))
      .where(eq(badges.id, c.req.valid('param').id))
      .returning();
    if (!row) throw new HTTPException(404, { message: 'Badge not found' });
    return c.json(row);
  })
  .delete('/badges/:id', idParam, async (c) => {
    // Soft delete: missions stop awarding the badge, copies already earned can still be redeemed.
    const { id } = c.req.valid('param');
    await c.var.db.update(badges).set({ archivedAt: Date.now() }).where(eq(badges.id, id));
    await c.var.db.update(missionTemplates).set({ badgeId: null }).where(eq(missionTemplates.badgeId, id));
    return c.body(null, 204);
  })
  .get('/redemptions', zValidator('query', z.object({ status: z.enum(REDEMPTION_STATUSES).default('pending') })), async (c) => {
    const rows = await c.var.db
      .select({ ...redemptionColumns, userId: users.id, userName: users.name, userEmail: users.email })
      .from(redemptions)
      .innerJoin(badgeAwards, eq(badgeAwards.id, redemptions.awardId))
      .innerJoin(badges, eq(badges.id, badgeAwards.badgeId))
      .innerJoin(users, eq(users.id, badgeAwards.userId))
      .where(eq(redemptions.status, c.req.valid('query').status))
      .orderBy(desc(redemptions.createdAt))
      .limit(200);
    return c.json<AdminRedemption[]>(rows);
  })
  /** Mark delivered after handing over the prize: this uses up the badge. Rejecting leaves it with the user. */
  .post(
    '/redemptions/:id/review',
    idParam,
    zValidator('json', z.object({ status: z.enum(['delivered', 'rejected']) })),
    async (c) => {
      const { id } = c.req.valid('param');
      const [row] = await c.var.db
        .update(redemptions)
        .set({ status: c.req.valid('json').status, reviewedAt: Date.now(), reviewedBy: currentUser(c).id })
        .where(and(eq(redemptions.id, id), eq(redemptions.status, 'pending')))
        .returning({ id: redemptions.id, status: redemptions.status, reviewedAt: redemptions.reviewedAt });
      if (!row) {
        const [exists] = await c.var.db.select({ id: redemptions.id }).from(redemptions).where(eq(redemptions.id, id));
        if (!exists) throw new HTTPException(404, { message: 'Prize request not found' });
        throw new HTTPException(409, { message: 'This prize request has already been reviewed' });
      }
      return c.json(row);
    },
  )

  // ---- Storage ----
  .get('/storage', async (c) => {
    const db = c.var.db;
    // Text proofs (not images) and notes; `cast(... as blob)` measures bytes, not characters.
    const textBytes = sql`coalesce(case when ${completions.proofType} = 'image' then null else ${completions.proof} end, '') || coalesce(${completions.note}, '')`;
    const [images, [text], statusRows, byUser, largest] = await Promise.all([
      imageTotals(db, hasImage),
      db
        .select({ count: count(), bytes: bytes(textBytes) })
        .from(completions)
        .where(sql`length(${textBytes}) > 0`),
      db
        .select({ status: completions.status, count: count(), bytes: bytes(completions.proof) })
        .from(completions)
        .where(hasImage)
        .groupBy(completions.status),
      db
        .select({ userId: users.id, userName: users.name, count: count(), bytes: bytes(completions.proof) })
        .from(completions)
        .innerJoin(missions, eq(missions.id, completions.missionId))
        .innerJoin(users, eq(users.id, missions.userId))
        .where(hasImage)
        .groupBy(users.id)
        .orderBy(desc(bytes(completions.proof))),
      db
        .select({
          completionId: completions.id,
          userName: users.name,
          description: missionTemplates.description,
          status: completions.status,
          createdAt: completions.createdAt,
          bytes: sql<number>`length(${completions.proof})`.mapWith(Number),
        })
        .from(completions)
        .innerJoin(missions, eq(missions.id, completions.missionId))
        .innerJoin(users, eq(users.id, missions.userId))
        .innerJoin(missionTemplates, eq(missionTemplates.id, missions.templateId))
        .where(hasImage)
        .orderBy(sql`length(${completions.proof}) desc`)
        .limit(20),
    ]);
    const byStatus = Object.fromEntries(COMPLETION_STATUSES.map((s) => [s, { count: 0, bytes: 0 }])) as Record<
      CompletionStatus,
      StorageTotal
    >;
    for (const { status, ...total } of statusRows) byStatus[status] = total;
    return c.json<StorageStats>({ images, text: text ?? { count: 0, bytes: 0 }, byStatus, byUser, largest });
  })
  /** How many images (and bytes) a bulk deletion would remove. */
  .get('/storage/purge', zValidator('query', purgeFilter), async (c) => {
    return c.json(await imageTotals(c.var.db, purgeWhere(c.req.valid('query'), Date.now())));
  })
  .post('/storage/purge', zValidator('json', purgeFilter), async (c) => {
    const where = purgeWhere(c.req.valid('json'), Date.now());
    const freed = await imageTotals(c.var.db, where);
    await c.var.db.update(completions).set({ proof: null }).where(where);
    return c.json(freed);
  });
