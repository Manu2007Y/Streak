import 'dotenv/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { hashPassword } from './auth/password.js';
import { prisma } from './db.js';

const TEST_PREFIX = `test_p9_${Date.now()}`;

describe('Phase 9: Admin tools & audit log', () => {
  const app = createApp();
  const adminAgent = request.agent(app);
  const userAgent = request.agent(app);

  let adminId = '';

  beforeAll(async () => {
    const adminUsername = `${TEST_PREFIX}_admin`;
    const adminPassword = 'admin-p9-password';
    const admin = await prisma.user.create({
      data: {
        username: adminUsername,
        usernameLower: adminUsername.toLowerCase(),
        passwordHash: await hashPassword(adminPassword),
        role: 'ADMIN',
      },
    });
    adminId = admin.id;

    await adminAgent
      .post('/auth/admin/login')
      .send({ username: adminUsername, password: adminPassword });
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { adminId } });
    await prisma.task.deleteMany({ where: { name: { startsWith: TEST_PREFIX } } });
    await prisma.user.deleteMany({
      where: { usernameLower: { startsWith: TEST_PREFIX.toLowerCase() } },
    });
    await prisma.$disconnect();
  });

  it('records every admin change in audit_log and blocks normal users', async () => {
    // 1. Create user
    const createUser = await adminAgent.post('/admin/users').send({
      username: `${TEST_PREFIX}_u1`,
      password: 'password123',
    });
    expect(createUser.status).toBe(201);
    const userId = createUser.body.user.id as string;

    // 2. Edit user
    const editUser = await adminAgent.patch(`/admin/users/${userId}`).send({
      username: `${TEST_PREFIX}_u1_renamed`,
    });
    expect(editUser.status).toBe(200);

    // 3. Reset password
    const resetPw = await adminAgent
      .post(`/admin/users/${userId}/reset-password`)
      .send({ password: 'newpassword123' });
    expect(resetPw.status).toBe(200);

    // Login as normal user and verify 403 on new admin endpoints
    await userAgent
      .post('/auth/login')
      .send({ username: `${TEST_PREFIX}_u1_renamed`, password: 'newpassword123' });

    expect((await userAgent.get('/admin/tasks')).status).toBe(403);
    expect((await userAgent.get('/admin/entries')).status).toBe(403);
    expect((await userAgent.get('/admin/results')).status).toBe(403);
    expect((await userAgent.get('/admin/audit-log')).status).toBe(403);

    // User creates a task and logs an entry
    const taskRes = await userAgent.post('/tasks').send({
      name: `${TEST_PREFIX} Task`,
      type: 'TIME',
      unit: 'MINUTES',
      dailyMinimum: 30,
      leavesPerPeriod: 1,
      periodWeeks: 1,
    });
    const taskId = taskRes.body.task.id as string;

    const entryRes = await userAgent.post('/entries').send({
      taskId,
      amount: 30,
    });
    const entryId = entryRes.body.entry.id as string;

    // 4. Admin edits task rules
    const editTask = await adminAgent.patch(`/admin/tasks/${taskId}`).send({
      dailyMinimum: 45,
    });
    expect(editTask.status).toBe(200);
    expect(editTask.body.task.dailyMinimum).toBe(45);

    // 5. Admin edits entry
    const editEntry = await adminAgent.patch(`/admin/entries/${entryId}`).send({
      minutes: 60,
    });
    expect(editEntry.status).toBe(200);
    expect(editEntry.body.entry.minutes).toBe(60);

    // 6. Admin overrides day result
    const membership = await prisma.membership.findFirstOrThrow({
      where: { taskId, userId },
    });
    const dayOverride = await adminAgent.post('/admin/day-results').send({
      membershipId: membership.id,
      appDate: '2026-12-20',
      result: 'COMPLETED',
    });
    expect(dayOverride.status).toBe(200);

    // 7. Admin overrides locked period result
    const pr = await prisma.periodResult.create({
      data: {
        taskId,
        periodType: 'WEEKLY',
        periodKey: '2026-12-14',
        totals: [],
        winnerIds: [],
      },
    });
    const periodOverride = await adminAgent
      .patch(`/admin/period-results/${pr.id}`)
      .send({ winnerIds: [userId] });
    expect(periodOverride.status).toBe(200);

    // 8. Admin deletes entry
    const delEntry = await adminAgent.delete(`/admin/entries/${entryId}`);
    expect(delEntry.status).toBe(200);

    // 9. Admin creates an entry for user on a past date & syncs DayResult
    const createEntry = await adminAgent.post('/admin/entries').send({
      membershipId: membership.id,
      appDate: '2026-12-19',
      minutes: 50,
      notes: 'Admin backfilled',
      syncDayResult: true,
    });
    expect(createEntry.status).toBe(201);
    const syncedDay = await prisma.dayResult.findUniqueOrThrow({
      where: { membershipId_appDate: { membershipId: membership.id, appDate: '2026-12-19' } },
    });
    expect(syncedDay.result).toBe('COMPLETED');

    // 10. Admin clears day result, deletes task, deletes user
    const delDay = await adminAgent.delete(`/admin/day-results/${syncedDay.id}`);
    expect(delDay.status).toBe(200);

    const delTask = await adminAgent.delete(`/admin/tasks/${taskId}`);
    expect(delTask.status).toBe(200);

    const delUser = await adminAgent.delete(`/admin/users/${userId}`);
    expect(delUser.status).toBe(200);

    // Check audit log has all actions
    const auditRes = await adminAgent.get('/admin/audit-log');
    expect(auditRes.status).toBe(200);
    const actions = (auditRes.body.logs as { action: string }[]).map((l) => l.action);

    expect(actions).toEqual(
      expect.arrayContaining([
        'USER_CREATE',
        'USER_UPDATE',
        'USER_PASSWORD_RESET',
        'TASK_UPDATE',
        'ENTRY_UPDATE',
        'DAY_RESULT_OVERRIDE',
        'PERIOD_RESULT_OVERRIDE',
        'ENTRY_DELETE',
        'ENTRY_CREATE',
        'DAY_RESULT_DELETE',
        'TASK_DELETE',
        'USER_DELETE',
      ]),
    );
  });
});
