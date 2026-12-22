import { beforeEach, describe, expect, it } from 'vitest';
import { setup, type TestEnv } from './helpers';

// A real 1x1 PNG.
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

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

const submit = (missionId: number, body: { note?: string; proof?: string } = {}) =>
  user.post(`/me/missions/${missionId}/completions`, body);
const review = (id: number, status: 'approved' | 'rejected') => admin.post(`/admin/completions/${id}/review`, { status });

describe('submitting a completion', () => {
  it('counts pending completions toward the target', async () => {
    const mission = await t.assign((await t.makeTemplate({ targetCount: 2 })).id, userId);
    expect((await submit(mission.id)).status).toBe(201);
    expect((await submit(mission.id)).status).toBe(201);

    const res = await submit(mission.id);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/Target already reached/);
  });

  it('frees the slot again when a completion is rejected', async () => {
    const mission = await t.assign((await t.makeTemplate()).id, userId);
    const { body } = await submit(mission.id);
    expect((await submit(mission.id)).status).toBe(409);

    await review(body.id, 'rejected');
    expect((await submit(mission.id)).status).toBe(201);
  });

  it('shows the progress on the mission list', async () => {
    const mission = await t.assign((await t.makeTemplate({ targetCount: 3 })).id, userId);
    const { body } = await submit(mission.id);
    await submit(mission.id);
    await review(body.id, 'approved');

    const [listed] = (await user.get('/me/missions')).body;
    expect(listed.progress).toMatchObject({ approved: 1, pending: 1, target: 3, complete: false });
  });

  it('refuses completions on an archived mission', async () => {
    const mission = await t.assign((await t.makeTemplate({ targetCount: 5 })).id, userId);
    expect((await admin.delete(`/admin/missions/${mission.id}`)).status).toBe(204);

    const res = await submit(mission.id);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/archived/);
  });

  it('trims the note and stores an empty one as null', async () => {
    const mission = await t.assign((await t.makeTemplate({ targetCount: 2 })).id, userId);
    expect((await submit(mission.id, { note: '  did it  ' })).body.note).toBe('did it');
    expect((await submit(mission.id, { note: '   ' })).body.note).toBeNull();
  });

  it('rejects a note over 1000 characters', async () => {
    const mission = await t.assign((await t.makeTemplate()).id, userId);
    expect((await submit(mission.id, { note: 'x'.repeat(1001) })).status).toBe(400);
  });
});

describe('withdrawing a completion', () => {
  it('deletes a pending completion', async () => {
    const mission = await t.assign((await t.makeTemplate()).id, userId);
    const { body } = await submit(mission.id);

    expect((await user.delete(`/me/completions/${body.id}`)).status).toBe(204);
    expect((await user.get(`/me/missions/${mission.id}/completions`)).body).toEqual([]);
    expect((await submit(mission.id)).status).toBe(201);
  });

  it('refuses once the completion is reviewed', async () => {
    const mission = await t.assign((await t.makeTemplate()).id, userId);
    const { body } = await submit(mission.id);
    await review(body.id, 'approved');
    expect((await user.delete(`/me/completions/${body.id}`)).status).toBe(409);
  });
});

describe('proof', () => {
  async function missionWithProof(proofType: 'text' | 'link' | 'image') {
    return t.assign((await t.makeTemplate({ proofType, targetCount: 10 })).id, userId);
  }

  it('requires proof when the mission asks for it', async () => {
    const mission = await missionWithProof('text');
    expect((await submit(mission.id)).status).toBe(400);
    expect((await submit(mission.id, { proof: '' })).status).toBe(400);
    expect((await submit(mission.id, { proof: '   ' })).status).toBe(400);
    expect((await submit(mission.id, { proof: ' ran 5k ' })).body.proof).toBe('ran 5k');
  });

  it('ignores proof sent for a mission without a proof type', async () => {
    const mission = await t.assign((await t.makeTemplate()).id, userId);
    const res = await submit(mission.id, { proof: 'something' });
    expect(res.status).toBe(201);
    expect(res.body.proof).toBeNull();
  });

  it('accepts only http(s) links', async () => {
    const mission = await missionWithProof('link');
    expect((await submit(mission.id, { proof: 'https://example.com/run' })).status).toBe(201);
    expect((await submit(mission.id, { proof: 'not a url' })).status).toBe(400);
    expect((await submit(mission.id, { proof: 'javascript:alert(1)' })).status).toBe(400);
    expect((await submit(mission.id, { proof: 'ftp://example.com/file' })).status).toBe(400);
  });

  it('stores an image and serves it back to its owner', async () => {
    const mission = await missionWithProof('image');
    const res = await submit(mission.id, { proof: PNG });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ proof: null, imageSize: PNG.length });

    const app = await t.app.request(`/api/me/completions/${res.body.id}/proof`, { headers: { cookie: user.cookie } });
    expect(app.status).toBe(200);
    expect(app.headers.get('content-type')).toBe('image/png');
    expect(app.headers.get('x-content-type-options')).toBe('nosniff');
    const bytes = new Uint8Array(await app.arrayBuffer());
    expect(Array.from(bytes.subarray(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });

  it('rejects an image whose bytes do not match its type', async () => {
    const mission = await missionWithProof('image');
    const jpegLabelledPng = PNG.replace('image/png', 'image/jpeg');
    expect((await submit(mission.id, { proof: jpegLabelledPng })).status).toBe(400);
    expect((await submit(mission.id, { proof: 'data:image/svg+xml;base64,PHN2Zz4=' })).status).toBe(400);
    expect((await submit(mission.id, { proof: 'https://example.com/a.png' })).status).toBe(400);
  });

  it('rejects an image over the size limit', async () => {
    const mission = await missionWithProof('image');
    const res = await submit(mission.id, { proof: PNG + 'A'.repeat(1_500_000) });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/too large/);
  });

  it('rejects a request body over the limit before parsing it', async () => {
    const mission = await missionWithProof('image');
    const res = await submit(mission.id, { proof: 'A'.repeat(2_000_000) });
    expect(res.status).toBe(413);
  });
});
