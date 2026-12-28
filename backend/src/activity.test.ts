import 'dotenv/config';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { hashPassword } from './auth/password.js';
import { prisma } from './db.js';

const TEST_PREFIX = `test_p8_${Date.now()}`;

describe('Phase 8: My Activity and Excel', () => {
  const fakeNow = new Date('2026-12-29T01:00:00.000Z');
  const app = createApp({ now: () => fakeNow });

  const adminAgent = request.agent(app);
  const user1Agent = request.agent(app);
  const user2Agent = request.agent(app);

  let user1Id = '';
  let dsaTaskId = '';
  let timeTaskId = '';

  beforeAll(async () => {
    const adminPassword = 'admin-p8-password';
    const adminUsername = `${TEST_PREFIX}_admin`;
    await prisma.user.create({
      data: {
        username: adminUsername,
        usernameLower: adminUsername.toLowerCase(),
        passwordHash: await hashPassword(adminPassword),
        role: 'ADMIN',
      },
    });
    await adminAgent
      .post('/auth/admin/login')
      .send({ username: adminUsername, password: adminPassword });

    const u1 = await user1Agent
      .post('/auth/signup')
      .send({ username: `${TEST_PREFIX}_u1`, password: 'password123' });
    user1Id = u1.body.user.id;

    await user2Agent
      .post('/auth/signup')
      .send({ username: `${TEST_PREFIX}_u2`, password: 'password123' });

    const r1 = await user1Agent.post('/tasks').send({
      name: `${TEST_PREFIX} DSA`,
      type: 'DSA',
      dailyMinimum: 2,
      leavesPerPeriod: 1,
      periodWeeks: 1,
    });
    dsaTaskId = r1.body.task.id;

    const r2 = await user1Agent.post('/tasks').send({
      name: `${TEST_PREFIX} Reading`,
      type: 'TIME',
      unit: 'MINUTES',
      dailyMinimum: 30,
      leavesPerPeriod: 1,
      periodWeeks: 1,
    });
    timeTaskId = r2.body.task.id;

    await user1Agent.post('/entries').send({
      taskId: dsaTaskId,
      questionNumber: 189,
      difficulty: 'MEDIUM',
      status: 'OPTIMAL',
    });

    await user1Agent.post('/entries').send({
      taskId: timeTaskId,
      amount: 45,
    });

    // Leave time task: history must remain available
    await user1Agent.post(`/tasks/${timeTaskId}/leave`);
  });

  afterAll(async () => {
    await prisma.task.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
    await prisma.user.deleteMany({
      where: { usernameLower: { startsWith: TEST_PREFIX.toLowerCase() } },
    });
    await prisma.$disconnect();
  });

  it('exports a valid .xlsx with one sheet per task matching the screen data', async () => {
    const activityRes = await user1Agent.get('/activity');
    expect(activityRes.status).toBe(200);
    expect(activityRes.body.tasks).toHaveLength(2);

    const exportRes = await user1Agent
      .get('/activity/export')
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      });

    expect(exportRes.status).toBe(200);
    expect(exportRes.headers['content-type']).toContain('spreadsheetml.sheet');

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(exportRes.body as unknown as ArrayBuffer);

    expect(wb.worksheets).toHaveLength(2);

    const dsaSheet = wb.getWorksheet(`${TEST_PREFIX} DSA`);
    expect(dsaSheet).toBeDefined();
    expect(dsaSheet!.getRow(1).values).toEqual([
      undefined,
      'Date',
      'Question Number',
      'Difficulty',
      'Status',
      'Points',
      'Day Status',
    ]);
    expect(dsaSheet!.getRow(2).values).toEqual([
      undefined,
      '2026-12-29',
      189,
      'MEDIUM',
      'OPTIMAL',
      2,
      'completed',
    ]);

    const timeSheet = wb.getWorksheet(`${TEST_PREFIX} Reading`);
    expect(timeSheet).toBeDefined();
    expect(timeSheet!.getRow(1).values).toEqual([
      undefined,
      'Date',
      'Time Spent',
      'Daily Minimum',
      'Day Status',
    ]);
    expect(timeSheet!.getRow(2).values).toEqual([
      undefined,
      '2026-12-29',
      '45 min',
      '30 min',
      'in progress',
    ]);
  });

  it('prevents a user from viewing or downloading another user data, while allowing admin', async () => {
    const forbiddenView = await user2Agent.get(`/activity?userId=${user1Id}`);
    expect(forbiddenView.status).toBe(403);

    const forbiddenExport = await user2Agent.get(`/activity/export?userId=${user1Id}`);
    expect(forbiddenExport.status).toBe(403);

    const adminView = await adminAgent.get(`/activity?userId=${user1Id}`);
    expect(adminView.status).toBe(200);
    expect(adminView.body.tasks).toHaveLength(2);

    const adminExport = await adminAgent.get(`/activity/export?userId=${user1Id}`);
    expect(adminExport.status).toBe(200);
  });
});
