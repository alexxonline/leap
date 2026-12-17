import { zValidator } from '@hono/zod-validator';
import { and, desc, eq } from 'drizzle-orm';
import { pointsToCents, type Cashout, type PointEntry } from '@leap/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { currentUser, requireUser } from '../auth/session';
import { cashouts, completions, missions, missionTemplates, pointEntries } from '../db/schema';
import { getMission, listMissions } from '../lib/missions';
import { getBalance } from '../lib/points';
import { imageResponse, imageSize, listedProof, parseProof, PROOF_BODY_LIMIT } from '../lib/proof';
import type { AppEnv } from '../types';

const idParam = zValidator('param', z.object({ id: z.coerce.number().int() }));

async function ownMission(c: Parameters<typeof currentUser>[0], id: number) {
  const mission = await getMission(c.var.db, id);
  if (!mission || mission.userId !== currentUser(c).id) {
    throw new HTTPException(404, { message: 'Mission not found' });
  }
  return mission;
}

const cashoutColumns = {
  id: cashouts.id,
  points: cashouts.points,
  pointsPerUnit: cashouts.pointsPerUnit,
  currency: cashouts.currency,
  amountCents: cashouts.amountCents,
  status: cashouts.status,
  createdAt: cashouts.createdAt,
  reviewedAt: cashouts.reviewedAt,
};

/** Endpoints for the logged-in user's own missions and points. */
export const me = new Hono<AppEnv>()
  .use(requireUser)
  .get('/missions', async (c) => {
    return c.json(await listMissions(c.var.db, { userId: currentUser(c).id }));
  })
  .get('/missions/:id/completions', idParam, async (c) => {
    const mission = await ownMission(c, c.req.valid('param').id);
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
      })
      .from(completions)
      .where(eq(completions.missionId, mission.id))
      .orderBy(desc(completions.createdAt))
      .limit(100);
    return c.json(rows);
  })
  .post(
    '/missions/:id/completions',
    // Reject oversized bodies before they are buffered and parsed.
    bodyLimit({
      maxSize: PROOF_BODY_LIMIT,
      onError: () => {
        throw new HTTPException(413, { message: 'Request is too large' });
      },
    }),
    idParam,
    // `proof` is validated against the mission's proof type below.
    zValidator('json', z.object({ note: z.string().trim().max(1000).optional(), proof: z.string().optional() })),
    async (c) => {
      const mission = await ownMission(c, c.req.valid('param').id);
      if (mission.archivedAt) throw new HTTPException(409, { message: 'Mission is archived' });
      const { approved, pending, target } = mission.progress;
      if (approved + pending >= target) {
        throw new HTTPException(409, { message: 'Target already reached for this period' });
      }
      const { note, proof } = c.req.valid('json');
      const [row] = await c.var.db
        .insert(completions)
        .values({
          missionId: mission.id,
          note: note || null,
          proofType: mission.proofType,
          proof: parseProof(mission.proofType, proof),
          createdAt: Date.now(),
        })
        .returning();
      const isImage = row!.proofType === 'image';
      return c.json({ ...row!, proof: isImage ? null : row!.proof, imageSize: isImage ? row!.proof!.length : null }, 201);
    },
  )
  .get('/completions/:id/proof', idParam, async (c) => {
    const [row] = await c.var.db
      .select({ proof: completions.proof, userId: missions.userId })
      .from(completions)
      .innerJoin(missions, eq(missions.id, completions.missionId))
      .where(and(eq(completions.id, c.req.valid('param').id), eq(completions.proofType, 'image')));
    if (!row || row.userId !== currentUser(c).id) throw new HTTPException(404, { message: 'Proof not found' });
    return imageResponse(row.proof);
  })
  .delete('/completions/:id', idParam, async (c) => {
    const { id } = c.req.valid('param');
    const [row] = await c.var.db
      .select({ completion: completions, userId: missions.userId })
      .from(completions)
      .innerJoin(missions, eq(missions.id, completions.missionId))
      .where(eq(completions.id, id));
    if (!row || row.userId !== currentUser(c).id) throw new HTTPException(404, { message: 'Completion not found' });
    if (row.completion.status !== 'pending') {
      throw new HTTPException(409, { message: 'Only pending completions can be withdrawn' });
    }
    await c.var.db.delete(completions).where(and(eq(completions.id, id), eq(completions.status, 'pending')));
    return c.body(null, 204);
  })
  // ---- Points ----
  .get('/points', async (c) => c.json(await getBalance(c.var.db, currentUser(c).id)))
  .get('/points/history', async (c) => {
    const rows = await c.var.db
      .select({
        id: pointEntries.id,
        kind: pointEntries.kind,
        amount: pointEntries.amount,
        createdAt: pointEntries.createdAt,
        description: missionTemplates.description,
        periodStart: pointEntries.periodStart,
        cashoutId: pointEntries.cashoutId,
      })
      .from(pointEntries)
      .leftJoin(missions, eq(missions.id, pointEntries.missionId))
      .leftJoin(missionTemplates, eq(missionTemplates.id, missions.templateId))
      .where(eq(pointEntries.userId, currentUser(c).id))
      .orderBy(desc(pointEntries.createdAt), desc(pointEntries.id))
      .limit(200);
    return c.json<PointEntry[]>(rows);
  })
  .get('/cashouts', async (c) => {
    const rows = await c.var.db
      .select(cashoutColumns)
      .from(cashouts)
      .where(eq(cashouts.userId, currentUser(c).id))
      .orderBy(desc(cashouts.createdAt))
      .limit(100);
    return c.json<Cashout[]>(rows);
  })
  .post('/cashouts', zValidator('json', z.object({ points: z.number().int().min(1) })), async (c) => {
    const userId = currentUser(c).id;
    const { points } = c.req.valid('json');
    const { available, held, settings } = await getBalance(c.var.db, userId);
    if (held > 0) throw new HTTPException(409, { message: 'You already have a pending cash-out request' });
    if (points < settings.minCashoutPoints) {
      throw new HTTPException(400, { message: `The minimum cash-out is ${settings.minCashoutPoints} points` });
    }
    if (points > available) throw new HTTPException(400, { message: `You only have ${available} points available` });
    // The partial unique index `cashouts_one_pending_idx` rejects a second pending request that races past the checks above.
    const [row] = await c.var.db
      .insert(cashouts)
      .values({
        userId,
        points,
        pointsPerUnit: settings.pointsPerUnit,
        currency: settings.currency,
        amountCents: pointsToCents(points, settings.pointsPerUnit),
        createdAt: Date.now(),
      })
      .onConflictDoNothing()
      .returning(cashoutColumns);
    if (!row) throw new HTTPException(409, { message: 'You already have a pending cash-out request' });
    return c.json<Cashout>(row, 201);
  });
