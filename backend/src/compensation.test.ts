import 'dotenv/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { prisma } from './db.js';
import { addDays } from './rules/clock.js';
import { closePendingDays } from './services/dayCloser.js';

const TEST_PREFIX = `test_p5_${Date.now()}`;

describe('Phase 5: Compensation', () => {
  let fakeNow = new Date('2026-12-01T01:00:00.000Z');
  const app = createApp({ now: () => fakeNow });

  const agent1 = request.agent(app);
  const agent2 = request.agent(app);
  const agent3 = request.agent(app);

  let task1Id = '';
  let task2Id = '';
  let task3Id = '';

  beforeAll(async () => {
    for (const suffix of ['u1', 'u2', 'u3']) {
      const uname = `${TEST_PREFIX}_${suffix}`;
      await prisma.user.create({
        data: { username: uname, usernameLower: uname.toLowerCase(), passwordHash: '', role: 'USER' },
      });
    }
    await agent1.post('/auth/login').send({ username: `${TEST_PREFIX}_u1` });
    await agent2.post('/auth/login').send({ username: `${TEST_PREFIX}_u2` });
    await agent3.post('/auth/login').send({ username: `${TEST_PREFIX}_u3` });

    const r1 = await agent1.post('/tasks').send({
      name: `${TEST_PREFIX} T1`,
      type: 'TIME',
      unit: 'MINUTES',
      dailyMinimum: 30,
      leavesPerPeriod: 0,
      periodWeeks: 1,
    });
    task1Id = r1.body.task.id;

    const r2 = await agent2.post('/tasks').send({
      name: `${TEST_PREFIX} T2`,
      type: 'TIME',
      unit: 'MINUTES',
      dailyMinimum: 30,
      leavesPerPeriod: 0,
      periodWeeks: 1,
    });
    task2Id = r2.body.task.id;

    const r3 = await agent3.post('/tasks').send({
      name: `${TEST_PREFIX} T3`,
      type: 'TIME',
      unit: 'MINUTES',
      dailyMinimum: 30,
      leavesPerPeriod: 1,
      periodWeeks: 1,
    });
    task3Id = r3.body.task.id;
  });

  afterAll(async () => {
    await prisma.task.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
    await prisma.user.deleteMany({
      where: { usernameLower: { startsWith: TEST_PREFIX.toLowerCase() } },
    });
    await prisma.$disconnect();
  });

  it('restores a 31-day streak to 33 using 2x remaining missed-day work + 1x today', async () => {
    const startDate = '2026-11-01';
    const m = await prisma.membership.findFirstOrThrow({ where: { taskId: task1Id } });
    await prisma.membership.update({ where: { id: m.id }, data: { joinDate: startDate } });

    // Seed 31 completed days (Nov 1 .. Dec 1)
    const dayResults = Array.from({ length: 31 }, (_, i) => ({
      membershipId: m.id,
      appDate: addDays(startDate, i),
      result: 'COMPLETED' as const,
    }));
    await prisma.dayResult.createMany({ data: dayResults });

    // Dec 2: partial work (20 min < 30 min) -> remaining 10 min -> compensation target = 2*10 + 30 = 50 min
    fakeNow = new Date('2026-12-02T01:00:00.000Z');
    await agent1.post('/entries').send({ taskId: task1Id, amount: 20 });

    // Dec 3: Dec 2 closes as MISSED -> compensation OFFERED for Dec 3 with target 50
    fakeNow = new Date('2026-12-03T01:00:00.000Z');
    const homeDec3 = await agent1.get('/home');
    expect(homeDec3.status).toBe(200);
    expect(homeDec3.body.tasks[0].dailyStreak).toBe(0);
    expect(homeDec3.body.tasks[0].compensation).toMatchObject({
      state: 'OFFERED',
      streakBefore: 31,
      targetAmount: 50,
      missedDate: '2026-12-02',
    });

    // Activate compensation and log 50 min (2*10 + 30)
    const compRes = await agent1.post(`/tasks/${task1Id}/compensate`);
    expect(compRes.status).toBe(200);
    expect(compRes.body.compensation.state).toBe('ACTIVE');

    await agent1.post('/entries').send({ taskId: task1Id, amount: 50 });

    // Still on Dec 3, streak already shows restored 33
    const homeAfter50 = await agent1.get('/home');
    expect(homeAfter50.body.tasks[0].dailyStreak).toBe(33);

    // Advance to Dec 4 -> Dec 3 closes as COMPENSATED and streak remains 33
    fakeNow = new Date('2026-12-04T01:00:00.000Z');
    const homeDec4 = await agent1.get('/home');
    expect(homeDec4.body.tasks[0].dailyStreak).toBe(33);
    expect(homeDec4.body.tasks[0].compensation).toBeNull();
  });

  it('stays 0 with less than 3x and two missed days end the streak', async () => {
    const startDate = '2026-11-25';
    const m = await prisma.membership.findFirstOrThrow({ where: { taskId: task2Id } });
    await prisma.membership.update({ where: { id: m.id }, data: { joinDate: startDate } });

    // 5 completed days (Nov 25 .. Nov 29)
    await prisma.dayResult.createMany({
      data: Array.from({ length: 5 }, (_, i) => ({
        membershipId: m.id,
        appDate: addDays(startDate, i),
        result: 'COMPLETED' as const,
      })),
    });

    // Nov 30 missed -> Dec 1 offers compensation
    fakeNow = new Date('2026-12-01T01:00:00.000Z');
    const homeDec1 = await agent2.get('/home');
    expect(homeDec1.body.tasks[0].dailyStreak).toBe(0);
    expect(homeDec1.body.tasks[0].compensation.state).toBe('OFFERED');

    // Activate & log only 20 min (< 1x and < 3x)
    await agent2.post(`/tasks/${task2Id}/compensate`);
    await agent2.post('/entries').send({ taskId: task2Id, amount: 20 });

    const homeMid = await agent2.get('/home');
    expect(homeMid.body.tasks[0].dailyStreak).toBe(0);

    // Advance to Dec 2 (two missed days in a row) -> FAILED, streak 0, NO new compensation offered
    fakeNow = new Date('2026-12-02T01:00:00.000Z');
    await closePendingDays(fakeNow);
    const homeDec2 = await agent2.get('/home');
    expect(homeDec2.body.tasks[0].dailyStreak).toBe(0);
    expect(homeDec2.body.tasks[0].compensation).toBeNull();
  });

  it('does not offer compensation while a leave remains', async () => {
    const startDate = '2026-12-01';
    const m = await prisma.membership.findFirstOrThrow({ where: { taskId: task3Id } });
    await prisma.membership.update({ where: { id: m.id }, data: { joinDate: startDate } });

    // Dec 1 completed
    await prisma.dayResult.upsert({
      where: { membershipId_appDate: { membershipId: m.id, appDate: '2026-12-01' } },
      update: { result: 'COMPLETED' },
      create: { membershipId: m.id, appDate: '2026-12-01', result: 'COMPLETED' },
    });

    // Dec 2 missed -> Dec 3 should use LEAVE (not offer compensation)
    fakeNow = new Date('2026-12-03T01:00:00.000Z');
    const homeDec3 = await agent3.get('/home');
    expect(homeDec3.body.tasks[0].dailyStreak).toBe(1);
    expect(homeDec3.body.tasks[0].leavesLeft).toBe(0);
    expect(homeDec3.body.tasks[0].compensation).toBeNull();
  });
});
