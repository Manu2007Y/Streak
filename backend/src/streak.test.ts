import 'dotenv/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { prisma } from './db.js';
import {
  computeDailyStreak,
  downgradeClosedDay,
  evaluateClosedDay,
  getLeavePeriodIndex,
} from './rules/streak.js';
import { closePendingDays } from './services/dayCloser.js';

const TEST_PREFIX = `test_p4_${Date.now()}`;

describe('Phase 4: Daily streak and leave (pure rules)', () => {
  it('evaluates completed, leave (only when streak > 0), and missed', () => {
    expect(
      evaluateClosedDay({
        total: 2,
        dailyMinimum: 2,
        currentStreak: 0,
        leavesUsedInPeriod: 0,
        leavesPerPeriod: 1,
      }),
    ).toBe('COMPLETED');

    expect(
      evaluateClosedDay({
        total: 0,
        dailyMinimum: 2,
        currentStreak: 5,
        leavesUsedInPeriod: 0,
        leavesPerPeriod: 1,
      }),
    ).toBe('LEAVE');

    // No leave used when streak is already 0
    expect(
      evaluateClosedDay({
        total: 0,
        dailyMinimum: 2,
        currentStreak: 0,
        leavesUsedInPeriod: 0,
        leavesPerPeriod: 1,
      }),
    ).toBe('MISSED');

    // No leave left -> MISSED
    expect(
      evaluateClosedDay({
        total: 1,
        dailyMinimum: 2,
        currentStreak: 5,
        leavesUsedInPeriod: 1,
        leavesPerPeriod: 1,
      }),
    ).toBe('MISSED');
  });

  it('refills leaves on Monday-aligned P-week periods and computes daily streak', () => {
    // 2026-12-21 is Monday; 2026-12-27 is Sunday; 2026-12-28 is next Monday
    expect(getLeavePeriodIndex('2026-12-21', 1)).toBe(getLeavePeriodIndex('2026-12-27', 1));
    expect(getLeavePeriodIndex('2026-12-28', 1)).toBe(getLeavePeriodIndex('2026-12-21', 1) + 1);

    const streak = computeDailyStreak(
      [
        { appDate: '2026-12-21', result: 'COMPLETED' },
        { appDate: '2026-12-22', result: 'LEAVE' },
        { appDate: '2026-12-23', result: 'COMPLETED' },
      ],
      true,
    );
    expect(streak).toBe(3); // 1 + 0 (leave) + 1 + 1 (today)
  });

  it('downgrades a closed COMPLETED day if an edit drops it below minimum, never upgrades MISSED', () => {
    expect(
      downgradeClosedDay({
        currentResult: 'COMPLETED',
        newTotal: 1,
        dailyMinimum: 2,
        leavesUsedInPeriod: 0,
        leavesPerPeriod: 1,
      }),
    ).toBe('LEAVE');

    expect(
      downgradeClosedDay({
        currentResult: 'COMPLETED',
        newTotal: 1,
        dailyMinimum: 2,
        leavesUsedInPeriod: 1,
        leavesPerPeriod: 1,
      }),
    ).toBe('MISSED');

    expect(
      downgradeClosedDay({
        currentResult: 'MISSED',
        newTotal: 5,
        dailyMinimum: 2,
        leavesUsedInPeriod: 0,
        leavesPerPeriod: 1,
      }),
    ).toBe('MISSED');
  });
});

describe('Phase 4: Day closing, leave refill, late entries, and idempotency', () => {
  // Start at Monday 2026-12-21 06:00 IST -> 2026-12-21T00:30:00.000Z
  let fakeNow = new Date('2026-12-21T00:30:00.000Z');
  const app = createApp({ now: () => fakeNow });
  const agent = request.agent(app);

  let taskId = '';
  let membershipId = '';
  let userId = '';

  beforeAll(async () => {
    const uname = `${TEST_PREFIX}_u1`;
    await prisma.user.create({
      data: { username: uname, usernameLower: uname.toLowerCase(), passwordHash: '', role: 'USER' },
    });
    const loginRes = await agent.post('/auth/login').send({ username: uname });
    userId = loginRes.body.user.id;

    const taskRes = await agent.post('/tasks').send({
      name: `${TEST_PREFIX} Time`,
      type: 'TIME',
      unit: 'MINUTES',
      dailyMinimum: 30,
      leavesPerPeriod: 1,
      periodWeeks: 1,
    });
    taskId = taskRes.body.task.id;

    const m = await prisma.membership.findFirstOrThrow({
      where: { taskId, leaveDate: null },
    });
    membershipId = m.id;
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

  it('closes completed, leave, missed, refills on Monday, rejects late repair, and is idempotent', async () => {
    // Mon Dec 21: log 30 min -> completed
    await agent.post('/entries').send({ taskId, amount: 30 });

    // Advance to Wed Dec 23 (Tue Dec 22 had no entry -> should consume 1 leave)
    fakeNow = new Date('2026-12-23T01:00:00.000Z');
    await closePendingDays(fakeNow, userId);
    // Closing twice changes nothing
    await closePendingDays(fakeNow, userId);

    const resultsAfterTue = await prisma.dayResult.findMany({
      where: { membershipId },
      orderBy: { appDate: 'asc' },
    });
    expect(resultsAfterTue.map((r) => [r.appDate, r.result])).toEqual([
      ['2026-12-21', 'COMPLETED'],
      ['2026-12-22', 'LEAVE'],
    ]);

    // On Wed Dec 23, log only 10 min (below 30 min minimum) -> closes as MISSED on Thu Dec 24
    fakeNow = new Date('2026-12-23T01:00:00.000Z');
    const partialWed = await agent.post('/entries').send({ taskId, amount: 10 });
    expect(partialWed.status).toBe(201);

    // Advance to Thu Dec 24 (Wed Dec 23 had only 10 min & 0 leaves left -> MISSED)
    fakeNow = new Date('2026-12-24T01:00:00.000Z');
    await closePendingDays(fakeNow, userId);

    const wedResult = await prisma.dayResult.findUniqueOrThrow({
      where: { membershipId_appDate: { membershipId, appDate: '2026-12-23' } },
    });
    expect(wedResult.result).toBe('MISSED');

    // Adding a past-day entry without a commit message is rejected (400)
    const lateNoMsg = await agent.post('/entries').send({
      taskId,
      appDate: '2026-12-23',
      amount: 60,
    });
    expect(lateNoMsg.status).toBe(400);

    // Editing the existing Wed Dec 23 entry (10 -> 30 min) with a commit message repairs Wed to COMPLETED and restores streak!
    const editWed = await agent.patch(`/entries/${partialWed.body.entry.id}`).send({
      amount: 30,
      commitMessage: 'Fixed typo in Wed Dec 23 minutes',
    });
    expect(editWed.status).toBe(200);

    const wedRepaired = await prisma.dayResult.findUniqueOrThrow({
      where: { membershipId_appDate: { membershipId, appDate: '2026-12-23' } },
    });
    expect(wedRepaired.result).toBe('COMPLETED');

    const homeThu = await agent.get('/home');
    expect(homeThu.status).toBe(200);
    expect(homeThu.body.tasks[0].dailyStreak).toBe(2);

    // Log Thu Dec 24, Fri/Sat/Sun Dec 25..27 completed via entries (streak = 6)
    for (const date of ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']) {
      fakeNow = new Date(`${date}T01:00:00.000Z`);
      await agent.post('/entries').send({ taskId, amount: 30 });
    }

    // Advance to Tue Dec 29 (new week starting Mon Dec 28 -> leave refilled!)
    // Mon Dec 28 had no entry -> should use refilled leave and keep streak = 6
    fakeNow = new Date('2026-12-29T01:00:00.000Z');
    const homeTue = await agent.get('/home');
    expect(homeTue.status).toBe(200);
    expect(homeTue.body.tasks[0].dailyStreak).toBe(6);
    expect(homeTue.body.tasks[0].leavesLeft).toBe(0);

    // Delete Thu Dec 24 entry -> closed COMPLETED day drops below min -> downgraded to MISSED (no leave left in week 1)
    const thuEntries = await prisma.entry.findMany({
      where: { membershipId, appDate: '2026-12-24' },
    });
    await agent
      .delete(`/entries/${thuEntries[0].id}`)
      .send({ commitMessage: 'Logged on wrong day' });

    const thuResult = await prisma.dayResult.findUniqueOrThrow({
      where: { membershipId_appDate: { membershipId, appDate: '2026-12-24' } },
    });
    expect(thuResult.result).toBe('MISSED');
  });
});
