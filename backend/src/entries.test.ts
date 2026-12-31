import 'dotenv/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { prisma } from './db.js';
import { getAppDate } from './rules/clock.js';
import { calculateDsaPoints } from './rules/points.js';

const TEST_PREFIX = `test_p3_${Date.now()}`;

describe('Phase 3: Clock & Points rules (pure)', () => {
  it('maps 5:29 a.m. IST to previous day and 5:30 a.m. IST to new day', () => {
    // 2026-12-29 05:29:00 +05:30 == 2026-12-28T23:59:00.000Z
    const beforeBoundary = new Date('2026-12-28T23:59:00.000Z');
    // 2026-12-29 05:30:00 +05:30 == 2026-12-29T00:00:00.000Z
    const atBoundary = new Date('2026-12-29T00:00:00.000Z');

    expect(getAppDate(beforeBoundary)).toBe('2026-12-28');
    expect(getAppDate(atBoundary)).toBe('2026-12-29');
  });

  it('awards 1/2/3 for Easy/Medium/Hard Optimal, 0 for Solved, 0 for repeat', () => {
    expect(calculateDsaPoints('EASY', 'OPTIMAL', false)).toBe(1);
    expect(calculateDsaPoints('MEDIUM', 'OPTIMAL', false)).toBe(2);
    expect(calculateDsaPoints('HARD', 'OPTIMAL', false)).toBe(3);
    expect(calculateDsaPoints('HARD', 'SOLVED', false)).toBe(0);
    expect(calculateDsaPoints('HARD', 'OPTIMAL', true)).toBe(0);
  });
});

describe('Phase 3: Entries API', () => {
  let fakeNow = new Date('2026-12-28T23:59:00.000Z'); // 5:29 a.m. IST -> 2026-12-28
  const app = createApp({ now: () => fakeNow });

  const user1Agent = request.agent(app);
  const user2Agent = request.agent(app);
  let dsaTaskId = '';
  let timeTaskId = '';

  beforeAll(async () => {
    for (const suffix of ['u1', 'u2']) {
      const uname = `${TEST_PREFIX}_${suffix}`;
      await prisma.user.create({
        data: { username: uname, usernameLower: uname.toLowerCase(), passwordHash: '', role: 'USER' },
      });
    }
    await user1Agent.post('/auth/login').send({ username: `${TEST_PREFIX}_u1` });
    await user2Agent.post('/auth/login').send({ username: `${TEST_PREFIX}_u2` });

    const dsaRes = await user1Agent.post('/tasks').send({
      name: `${TEST_PREFIX} DSA`,
      type: 'DSA',
      dailyMinimum: 2,
      leavesPerPeriod: 2,
      periodWeeks: 4,
    });
    dsaTaskId = dsaRes.body.task.id;

    // Backdate user1 joinDate to 2026-12-25 so we can test 5:29 vs 5:30 and past-date validation
    await prisma.membership.updateMany({
      where: { taskId: dsaTaskId },
      data: { joinDate: '2026-12-25' },
    });

    const timeRes = await user1Agent.post('/tasks').send({
      name: `${TEST_PREFIX} Reading`,
      type: 'TIME',
      unit: 'HOURS',
      dailyMinimum: 1,
      leavesPerPeriod: 1,
      periodWeeks: 2,
    });
    timeTaskId = timeRes.body.task.id;

    await prisma.membership.updateMany({
      where: { taskId: timeTaskId },
      data: { joinDate: '2026-12-25' },
    });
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

  it('logs DSA entries with server-calculated points, repeat=0, and 5:29 vs 5:30 boundary', async () => {
    // At 5:29 a.m. IST -> appDate = 2026-12-28
    fakeNow = new Date('2026-12-28T23:59:00.000Z');
    const e1 = await user1Agent.post('/entries').send({
      taskId: dsaTaskId,
      questionNumber: 1,
      difficulty: 'EASY',
      status: 'OPTIMAL',
    });
    expect(e1.status).toBe(201);
    expect(e1.body.entry.appDate).toBe('2026-12-28');
    expect(e1.body.entry.pointsAwarded).toBe(1);

    // At 5:30 a.m. IST -> appDate = 2026-12-29
    fakeNow = new Date('2026-12-29T00:00:00.000Z');
    const e2 = await user1Agent.post('/entries').send({
      taskId: dsaTaskId,
      questionNumber: 2,
      difficulty: 'MEDIUM',
      status: 'OPTIMAL',
    });
    expect(e2.status).toBe(201);
    expect(e2.body.entry.appDate).toBe('2026-12-29');
    expect(e2.body.entry.pointsAwarded).toBe(2);

    const e3 = await user1Agent.post('/entries').send({
      taskId: dsaTaskId,
      questionNumber: 3,
      difficulty: 'HARD',
      status: 'OPTIMAL',
    });
    expect(e3.body.entry.pointsAwarded).toBe(3);

    // Solved gives 0
    const e4 = await user1Agent.post('/entries').send({
      taskId: dsaTaskId,
      questionNumber: 4,
      difficulty: 'HARD',
      status: 'SOLVED',
    });
    expect(e4.body.entry.pointsAwarded).toBe(0);

    // Repeat question 3 gives 0
    const repeat = await user1Agent.post('/entries').send({
      taskId: dsaTaskId,
      questionNumber: 3,
      difficulty: 'HARD',
      status: 'OPTIMAL',
    });
    expect(repeat.status).toBe(201);
    expect(repeat.body.entry.pointsAwarded).toBe(0);

    // Entry before joinDate (2026-12-25) is rejected
    const beforeJoin = await user1Agent.post('/entries').send({
      taskId: dsaTaskId,
      appDate: '2026-12-24',
      questionNumber: 5,
      difficulty: 'EASY',
      status: 'OPTIMAL',
    });
    expect(beforeJoin.status).toBe(400);

    // User 2 cannot edit or delete user 1's entry
    const forbiddenEdit = await user2Agent.patch(`/entries/${e1.body.entry.id}`).send({
      status: 'SOLVED',
    });
    expect(forbiddenEdit.status).toBe(403);

    const forbiddenDelete = await user2Agent.delete(`/entries/${e1.body.entry.id}`);
    expect(forbiddenDelete.status).toBe(403);

    // Edit e3 (q3) to SOLVED -> repeat entry for q3 automatically becomes 3!
    const editRes = await user1Agent.patch(`/entries/${e3.body.entry.id}`).send({
      status: 'SOLVED',
    });
    expect(editRes.status).toBe(200);
    expect(editRes.body.entry.pointsAwarded).toBe(0);

    const updatedRepeat = await prisma.entry.findUnique({ where: { id: repeat.body.entry.id } });
    expect(updatedRepeat?.pointsAwarded).toBe(3);

    // Delete repeat entry
    const delRes = await user1Agent.delete(`/entries/${repeat.body.entry.id}`);
    expect(delRes.status).toBe(200);
  });

  it('logs and updates time-based entries in whole minutes', async () => {
    fakeNow = new Date('2026-12-29T00:00:00.000Z');
    const res = await user1Agent.post('/entries').send({
      taskId: timeTaskId,
      amount: 1.5, // 1.5 hours -> 90 minutes
    });
    expect(res.status).toBe(201);
    expect(res.body.entry.minutes).toBe(90);

    const patchRes = await user1Agent.patch(`/entries/${res.body.entry.id}`).send({
      amount: 0.5, // 30 minutes
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.entry.minutes).toBe(30);

    // Log using hours + minutes directly (1 hour 30 min -> 90 min)
    const hmRes = await user1Agent.post('/entries').send({
      taskId: timeTaskId,
      hours: 1,
      minutes: 30,
    });
    expect(hmRes.status).toBe(201);
    expect(hmRes.body.entry.minutes).toBe(90);
  });
});
