import 'dotenv/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { prisma } from './db.js';

const TEST_PREFIX = `test_p2_${Date.now()}`;

describe('Phase 2: Tasks', () => {
  let fakeNow = new Date('2026-12-20T01:00:00.000Z');
  const app = createApp({ now: () => fakeNow });

  const user1Agent = request.agent(app);
  const user2Agent = request.agent(app);

  beforeAll(async () => {
    for (const suffix of ['u1', 'u2']) {
      const uname = `${TEST_PREFIX}_${suffix}`;
      await prisma.user.create({
        data: { username: uname, usernameLower: uname.toLowerCase(), passwordHash: '', role: 'USER' },
      });
    }
    await user1Agent.post('/auth/login').send({ username: `${TEST_PREFIX}_u1` });
    await user2Agent.post('/auth/login').send({ username: `${TEST_PREFIX}_u2` });
  });

  afterAll(async () => {
    await prisma.task.deleteMany({
      where: { name: { startsWith: TEST_PREFIX } },
    });
    await prisma.user.deleteMany({
      where: { usernameLower: { startsWith: TEST_PREFIX.toLowerCase() } },
    });
    await prisma.$disconnect();
  });

  it('requires authentication for /tasks', async () => {
    const res = await request(app).get('/tasks');
    expect(res.status).toBe(401);
  });

  it('creates DSA, Time, and Number tasks, lets a second user join with identical rules, and locks rules', async () => {
    // User 1 creates a DSA task with both daily minimum and 1 Optimal Hard weekly target
    const dsaRes = await user1Agent.post('/tasks').send({
      name: `${TEST_PREFIX} DSA`,
      type: 'DSA',
      dailyMinimum: 2,
      weeklyTarget: 1,
      weeklyTargetType: 'HARD_COUNT',
      leavesPerPeriod: 2,
      periodWeeks: 4,
    });

    expect(dsaRes.status).toBe(201);
    expect(dsaRes.body.task.type).toBe('DSA');
    expect(dsaRes.body.task.unit).toBe('POINTS');
    expect(dsaRes.body.task.dailyMinimum).toBe(2);
    expect(dsaRes.body.task.weeklyTarget).toBe(1);
    expect(dsaRes.body.task.weeklyTargetType).toBe('HARD_COUNT');
    expect(dsaRes.body.task.isMember).toBe(true);

    const dsaId = dsaRes.body.task.id as string;

    // User 1 creates a Time task in HOURS (1.5h daily -> stored as 90 mins, no weekly target)
    const timeRes = await user1Agent.post('/tasks').send({
      name: `${TEST_PREFIX} Reading`,
      type: 'TIME',
      unit: 'HOURS',
      dailyMinimum: 1.5,
      leavesPerPeriod: 1,
      periodWeeks: 2,
    });

    expect(timeRes.status).toBe(201);
    expect(timeRes.body.task.unit).toBe('HOURS');
    expect(timeRes.body.task.dailyMinimum).toBe(90);
    expect(timeRes.body.task.weeklyTarget).toBeNull();

    // User 1 creates a Number-based task
    const numRes = await user1Agent.post('/tasks').send({
      name: `${TEST_PREFIX} Pushups`,
      type: 'NUMBER',
      dailyMinimum: 25,
      leavesPerPeriod: 2,
      periodWeeks: 2,
    });
    expect(numRes.status).toBe(201);
    expect(numRes.body.task.type).toBe('NUMBER');
    expect(numRes.body.task.unit).toBe('COUNT');
    expect(numRes.body.task.dailyMinimum).toBe(25);
    expect(numRes.body.task.weeklyTarget).toBeNull();

    // User 2 lists tasks and joins DSA task
    const listBefore = await user2Agent.get('/tasks');
    expect(listBefore.status).toBe(200);
    const listedDsa = listBefore.body.tasks.find((t: { id: string }) => t.id === dsaId);
    expect(listedDsa.isMember).toBe(false);

    const joinRes = await user2Agent.post(`/tasks/${dsaId}/join`);
    expect(joinRes.status).toBe(201);

    // User 2 sees identical rules and appears in members list
    const detailRes = await user2Agent.get(`/tasks/${dsaId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.task.dailyMinimum).toBe(dsaRes.body.task.dailyMinimum);
    expect(detailRes.body.task.weeklyTarget).toBe(dsaRes.body.task.weeklyTarget);
    expect(detailRes.body.task.leavesPerPeriod).toBe(dsaRes.body.task.leavesPerPeriod);
    expect(detailRes.body.task.periodWeeks).toBe(dsaRes.body.task.periodWeeks);
    expect(detailRes.body.task.isMember).toBe(true);
    expect(detailRes.body.task.members).toHaveLength(2);

    // Non-creator cannot edit task settings (403); creator can edit (200)
    const forbiddenPatch = await user2Agent.patch(`/tasks/${dsaId}`).send({ dailyMinimum: 3 });
    expect(forbiddenPatch.status).toBe(403);

    const patchRes = await user1Agent.patch(`/tasks/${dsaId}`).send({ dailyMinimum: 3 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.task.dailyMinimum).toBe(3);

    // Weekly-only task (no daily target) works, and task with neither daily nor weekly is rejected (400)
    const weeklyOnlyRes = await user1Agent.post('/tasks').send({
      name: `${TEST_PREFIX} Weekly Time`,
      type: 'TIME',
      unit: 'HOURS',
      dailyMinimum: null,
      weeklyTarget: 5,
    });
    expect(weeklyOnlyRes.status).toBe(201);
    expect(weeklyOnlyRes.body.task.dailyMinimum).toBeNull();
    expect(weeklyOnlyRes.body.task.weeklyTarget).toBe(300);

    const neitherRes = await user1Agent.post('/tasks').send({
      name: `${TEST_PREFIX} Empty`,
      type: 'NUMBER',
      dailyMinimum: null,
      weeklyTarget: null,
    });
    expect(neitherRes.status).toBe(400);

    // User 2 leaves on Dec 20 and re-joins the same day -> continues existing membership & streak
    await user2Agent.post(`/tasks/${dsaId}/leave`);
    const sameDayRejoin = await user2Agent.post(`/tasks/${dsaId}/join`);
    expect(sameDayRejoin.status).toBe(201);
    expect(sameDayRejoin.body.continued).toBe(true);

    // User 2 leaves on Dec 20 and re-joins on Dec 23 (missed Dec 21 & 22) -> starts fresh membership
    await user2Agent.post(`/tasks/${dsaId}/leave`);
    fakeNow = new Date('2026-12-23T01:00:00.000Z');
    const laterRejoin = await user2Agent.post(`/tasks/${dsaId}/join`);
    expect(laterRejoin.status).toBe(201);
    expect(laterRejoin.body.continued).toBe(false);

    const u2 = await prisma.user.findUnique({
      where: { usernameLower: `${TEST_PREFIX}_u2`.toLowerCase() },
    });
    const memberships = await prisma.membership.findMany({
      where: { userId: u2!.id, taskId: dsaId },
      orderBy: { createdAt: 'asc' },
    });
    expect(memberships).toHaveLength(2);
    expect(memberships[0].leaveDate).toBe('2026-12-20');
    expect(memberships[1].leaveDate).toBeNull();

    // Non-creator cannot delete a task (403); creator can delete (200)
    const forbiddenDel = await user2Agent.delete(`/tasks/${numRes.body.task.id}`);
    expect(forbiddenDel.status).toBe(403);

    const delRes = await user1Agent.delete(`/tasks/${numRes.body.task.id}`);
    expect(delRes.status).toBe(200);
    expect((await user1Agent.get(`/tasks/${numRes.body.task.id}`)).status).toBe(404);
  });
});
