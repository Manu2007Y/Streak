import 'dotenv/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { hashPassword } from './auth/password.js';
import { prisma } from './db.js';

const TEST_PREFIX = `test_p8_${Date.now()}`;

describe('Phase 8: My Activity and HTML Report', () => {
  const fakeNow = new Date('2026-12-29T01:00:00.000Z');
  const app = createApp({ now: () => fakeNow });

  const adminAgent = request.agent(app);
  const user1Agent = request.agent(app);
  const user2Agent = request.agent(app);

  let user1Id = '';
  let dsaTaskId = '';
  let timeTaskId = '';
  let numberTaskId = '';

  const sampleImg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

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
      .post('/auth/login')
      .send({ username: adminUsername, password: adminPassword });

    await adminAgent.post('/admin/users').send({ username: `${TEST_PREFIX}_u1` });
    await adminAgent.post('/admin/users').send({ username: `${TEST_PREFIX}_u2` });

    const u1 = await user1Agent
      .post('/auth/login')
      .send({ username: `${TEST_PREFIX}_u1` });
    user1Id = u1.body.user.id;

    await user2Agent
      .post('/auth/login')
      .send({ username: `${TEST_PREFIX}_u2` });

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

    const r3 = await user1Agent.post('/tasks').send({
      name: `${TEST_PREFIX} Pushups`,
      type: 'NUMBER',
      dailyMinimum: 20,
      leavesPerPeriod: 1,
      periodWeeks: 1,
    });
    numberTaskId = r3.body.task.id;

    await user1Agent.post('/entries').send({
      taskId: dsaTaskId,
      questionNumber: 189,
      difficulty: 'MEDIUM',
      status: 'OPTIMAL',
      notes: 'Used cyclic reversal',
      imageData: sampleImg,
    });

    await user1Agent.post('/entries').send({
      taskId: timeTaskId,
      amount: 45,
    });

    await user1Agent.post('/entries').send({
      taskId: numberTaskId,
      amount: 25,
    });

    // Leave time task: history must remain available
    await user1Agent.post(`/tasks/${timeTaskId}/leave`);
  });

  afterAll(async () => {
    await prisma.task.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
    await prisma.auditLog.deleteMany({
      where: { admin: { usernameLower: { startsWith: TEST_PREFIX.toLowerCase() } } },
    });
    await prisma.user.deleteMany({
      where: { usernameLower: { startsWith: TEST_PREFIX.toLowerCase() } },
    });
    await prisma.$disconnect();
  });

  it('exports a standalone HTML report with all tasks, notes, and image attachments', async () => {
    const activityRes = await user1Agent.get('/activity');
    expect(activityRes.status).toBe(200);
    expect(activityRes.body.tasks).toHaveLength(3);

    const exportRes = await user1Agent.get('/activity/export');
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers['content-type']).toContain('text/html');
    expect(exportRes.headers['content-disposition']).toContain('.html');

    const html = exportRes.text;
    expect(html).toContain('<!doctype html>');
    expect(html).toContain(`${TEST_PREFIX} DSA`);
    expect(html).toContain(`${TEST_PREFIX} Reading`);
    expect(html).toContain(`${TEST_PREFIX} Pushups`);
    expect(html).toContain('#189');
    expect(html).toContain('Used cyclic reversal');
    expect(html).toContain(sampleImg);
    expect(html).toContain('45 min');
    expect(html).toContain('25');
  });

  it('prevents a user from viewing or downloading another user data, while allowing admin', async () => {
    const forbiddenView = await user2Agent.get(`/activity?userId=${user1Id}`);
    expect(forbiddenView.status).toBe(403);

    const forbiddenExport = await user2Agent.get(`/activity/export?userId=${user1Id}`);
    expect(forbiddenExport.status).toBe(403);

    const adminView = await adminAgent.get(`/activity?userId=${user1Id}`);
    expect(adminView.status).toBe(200);
    expect(adminView.body.tasks).toHaveLength(3);

    const adminExport = await adminAgent.get(`/activity/export?userId=${user1Id}`);
    expect(adminExport.status).toBe(200);
  });
});
