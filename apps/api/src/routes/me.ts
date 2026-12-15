import { zValidator } from '@hono/zod-validator';
import { and, desc, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { currentUser, requireUser } from '../auth/session';
import { completions, missions } from '../db/schema';
import { getMission, listMissions } from '../lib/missions';
import type { AppEnv } from '../types';

const idParam = zValidator('param', z.object({ id: z.coerce.number().int() }));

async function ownMission(c: Parameters<typeof currentUser>[0], id: number) {
  const mission = await getMission(c.var.db, id);
  if (!mission || mission.userId !== currentUser(c).id) {
    throw new HTTPException(404, { message: 'Mission not found' });
  }
  return mission;
}

/** Endpoints for the logged-in user's own missions. */
export const me = new Hono<AppEnv>()
  .use(requireUser)
  .get('/missions', async (c) => {
    return c.json(await listMissions(c.var.db, { userId: currentUser(c).id }));
  })
  .get('/missions/:id/completions', idParam, async (c) => {
    const mission = await ownMission(c, c.req.valid('param').id);
    const rows = await c.var.db
      .select()
      .from(completions)
      .where(eq(completions.missionId, mission.id))
      .orderBy(desc(completions.createdAt))
      .limit(100);
    return c.json(rows);
  })
  .post(
    '/missions/:id/completions',
    idParam,
    zValidator('json', z.object({ note: z.string().trim().max(1000).optional() })),
    async (c) => {
      const mission = await ownMission(c, c.req.valid('param').id);
      if (mission.archivedAt) throw new HTTPException(409, { message: 'Mission is archived' });
      const { approved, pending, target } = mission.progress;
      if (approved + pending >= target) {
        throw new HTTPException(409, { message: 'Target already reached for this period' });
      }
      const [row] = await c.var.db
        .insert(completions)
        .values({ missionId: mission.id, note: c.req.valid('json').note || null, createdAt: Date.now() })
        .returning();
      return c.json(row, 201);
    },
  )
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
  });
