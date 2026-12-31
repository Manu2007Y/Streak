import 'dotenv/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { prisma } from './db.js';
import { determineWinners, rankLeaderboard } from './rules/leaderboard.js';

const TEST_PREFIX = `test_p7_${Date.now()}`;

describe('Phase 7: Leaderboard pure rules', () => {
  it('shares rank and win on ties, and gives no winner for 1-member or all-zero tasks', () => {
    expect(
      determineWinners([{ userId: 'u1', username: 'a', score: 10 }]),
    ).toEqual([]);

    expect(
      determineWinners([
        { userId: 'u1', username: 'a', score: 0 },
        { userId: 'u2', username: 'b', score: 0 },
      ]),
    ).toEqual([]);

    const winners = determineWinners([
      { userId: 'u1', username: 'alice', score: 20 },
      { userId: 'u2', username: 'bob', score: 20 },
      { userId: 'u3', username: 'charlie', score: 10 },
    ]);
    expect(winners.map((w) => w.userId)).toEqual(['u1', 'u2']);

    const ranked = rankLeaderboard([
      { userId: 'u1', username: 'alice', score: 20 },
      { userId: 'u2', username: 'bob', score: 20 },
      { userId: 'u3', username: 'charlie', score: 10 },
    ]);
    expect(ranked.map((r) => [r.username, r.rank, r.isTied])).toEqual([
      ['alice', 1, true],
      ['bob', 1, true],
      ['charlie', 3, false],
    ]);
  });
});

describe('Phase 7: Leaderboards API, locking, and month reset', () => {
  let fakeNow = new Date('2026-12-14T01:00:00.000Z'); // Mon Dec 14
  const app = createApp({ now: () => fakeNow });

  const agent1 = request.agent(app);
  const agent2 = request.agent(app);
  let taskId = '';

  beforeAll(async () => {
    for (const suffix of ['u1', 'u2']) {
      const uname = `${TEST_PREFIX}_${suffix}`;
      await prisma.user.create({
        data: { username: uname, usernameLower: uname.toLowerCase(), passwordHash: '', role: 'USER' },
      });
    }
    await agent1.post('/auth/login').send({ username: `${TEST_PREFIX}_u1` });
    await agent2.post('/auth/login').send({ username: `${TEST_PREFIX}_u2` });

    const taskRes = await agent1.post('/tasks').send({
      name: `${TEST_PREFIX} Time`,
      type: 'TIME',
      unit: 'MINUTES',
      dailyMinimum: 30,
      leavesPerPeriod: 1,
      periodWeeks: 1,
    });
    taskId = taskRes.body.task.id;
  });

  afterAll(async () => {
    await prisma.task.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
    await prisma.user.deleteMany({
      where: { usernameLower: { startsWith: TEST_PREFIX.toLowerCase() } },
    });
    await prisma.$disconnect();
  });

  it('locks weekly/monthly results, shares ties, survives later edits, and resets on month change', async () => {
    // Week 1 (Dec 14..20): only 1 member -> logs 60 min
    await agent1.post('/entries').send({ taskId, amount: 60 });

    // Week 2 (Mon Dec 21): user2 joins, both log 45 min (tie!)
    fakeNow = new Date('2026-12-21T01:00:00.000Z');
    await agent2.post(`/tasks/${taskId}/join`);

    const e1 = await agent1.post('/entries').send({ taskId, amount: 45 });
    await agent2.post('/entries').send({ taskId, amount: 45 });

    // Advance to Mon Dec 28: Week 1 (1 member -> no winner) & Week 2 (tie -> both get 1 win) are locked
    fakeNow = new Date('2026-12-28T01:00:00.000Z');
    const lbDec28 = await agent1.get(`/leaderboards/${taskId}`);
    expect(lbDec28.status).toBe(200);

    const w1 = lbDec28.body.pastWinners.find(
      (p: { periodType: string; periodKey: string }) =>
        p.periodType === 'WEEKLY' && p.periodKey === '2026-12-14',
    );
    expect(w1.winners).toEqual([]);

    const w2 = lbDec28.body.pastWinners.find(
      (p: { periodType: string; periodKey: string }) =>
        p.periodType === 'WEEKLY' && p.periodKey === '2026-12-21',
    );
    expect(w2.winners).toHaveLength(2);
    expect(w2.topScore).toBe(45);

    expect(lbDec28.body.weekly.every((r: { wins: number }) => r.wins === 1)).toBe(true);

    // Later edit to Dec 21 entry (45 -> 200 min) with peer approval recalculates Week 2 result
    const patchRes = await agent1.patch(`/entries/${e1.body.entry.id}`).send({
      amount: 200,
      commitMessage: 'Logged full session duration',
    });
    expect(patchRes.status).toBe(202);
    const voteRes = await agent2
      .post(`/commits/${patchRes.body.pendingCommit.id}/vote`)
      .send({ decision: 'APPROVE' });
    expect(voteRes.status).toBe(200);
    expect(voteRes.body.status).toBe('APPROVED');
    const lbAfterEdit = await agent1.get(`/leaderboards/${taskId}`);
    const w2After = lbAfterEdit.body.pastWinners.find(
      (p: { periodType: string; periodKey: string }) =>
        p.periodType === 'WEEKLY' && p.periodKey === '2026-12-21',
    );
    expect(w2After.topScore).toBe(200);
    expect(w2After.winners).toHaveLength(1);

    // Month change: Jan 1, 2027 -> Dec 2026 locks and Jan 2027 monthly board resets to 0
    fakeNow = new Date('2027-01-01T01:00:00.000Z');
    const lbJan = await agent1.get(`/leaderboards/${taskId}`);
    expect(lbJan.status).toBe(200);
    expect(lbJan.body.currentMonthKey).toBe('2027-01');
    expect(lbJan.body.monthly.every((r: { score: number }) => r.score === 0)).toBe(true);
    expect(typeof lbJan.body.weekly[0].dailyStreak).toBe('number');
    expect(typeof lbJan.body.weekly[0].todayScore).toBe('number');

    const allBoardsRes = await agent1.get('/leaderboards');
    expect(allBoardsRes.status).toBe(200);
    expect(Array.isArray(allBoardsRes.body.leaderboards)).toBe(true);
    expect(allBoardsRes.body.leaderboards.length).toBeGreaterThanOrEqual(1);

    const decMonth = lbJan.body.pastWinners.find(
      (p: { periodType: string; periodKey: string }) =>
        p.periodType === 'MONTHLY' && p.periodKey === '2026-12',
    );
    expect(decMonth).toBeDefined();
  });
});
