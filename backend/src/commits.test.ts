import 'dotenv/config';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { hashPassword } from './auth/password.js';
import { prisma } from './db.js';

const PREFIX = `test_commits_${Date.now()}`;

describe('Past-day commits and unanimous peer approval', () => {
  let fakeNow = new Date('2026-12-21T01:00:00.000Z');
  const app = createApp({ now: () => fakeNow });
  const createdUserIds: string[] = [];

  afterAll(async () => {
    await prisma.task.deleteMany({ where: { creatorId: { in: createdUserIds } } });
    await prisma.auditLog.deleteMany({ where: { adminId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  });

  it('requires unanimous approval from other active members, blocks duplicate pending edits, and supports admin force-resolve', async () => {
    const pw = await hashPassword('pass1234');
    const adminUser = await prisma.user.create({
      data: { username: `${PREFIX}_admin`, usernameLower: `${PREFIX}_admin`, passwordHash: pw, role: 'ADMIN' },
    });
    const aliceUser = await prisma.user.create({
      data: { username: `${PREFIX}_alice`, usernameLower: `${PREFIX}_alice`, passwordHash: pw, role: 'USER' },
    });
    const bobUser = await prisma.user.create({
      data: { username: `${PREFIX}_bob`, usernameLower: `${PREFIX}_bob`, passwordHash: pw, role: 'USER' },
    });
    const charlieUser = await prisma.user.create({
      data: { username: `${PREFIX}_charlie`, usernameLower: `${PREFIX}_charlie`, passwordHash: pw, role: 'USER' },
    });
    createdUserIds.push(adminUser.id, aliceUser.id, bobUser.id, charlieUser.id);

    const alice = request.agent(app);
    const bob = request.agent(app);
    const charlie = request.agent(app);
    const admin = request.agent(app);

    await alice.post('/auth/login').send({ username: `${PREFIX}_alice`, password: 'pass1234' });
    await bob.post('/auth/login').send({ username: `${PREFIX}_bob`, password: 'pass1234' });
    await charlie.post('/auth/login').send({ username: `${PREFIX}_charlie`, password: 'pass1234' });
    await admin.post('/auth/admin/login').send({ username: `${PREFIX}_admin`, password: 'pass1234' });

    const taskRes = await alice.post('/tasks').send({
      name: 'Reading',
      type: 'TIME',
      unit: 'MINUTES',
      dailyMinimum: 30,
      leavesPerPeriod: 0,
      periodWeeks: 1,
    });
    const taskId = taskRes.body.task.id as string;
    await bob.post(`/tasks/${taskId}/join`).send();
    await charlie.post(`/tasks/${taskId}/join`).send();

    // Dec 21: alice logs 15 min (below 30 min minimum)
    const dec21Entry = await alice.post('/entries').send({ taskId, amount: 15 });
    expect(dec21Entry.status).toBe(201);
    const entryId = dec21Entry.body.entry.id as string;

    // Advance to Dec 22 (Dec 21 closes as MISSED)
    fakeNow = new Date('2026-12-22T01:00:00.000Z');
    const homeBefore = await alice.get('/home');
    expect(homeBefore.body.tasks[0].dailyStreak).toBe(0);

    // Alice tries to edit Dec 21 without commitMessage -> 400
    const noMsg = await alice.patch(`/entries/${entryId}`).send({ amount: 45 });
    expect(noMsg.status).toBe(400);

    // Alice submits edit commit -> 202 PENDING
    const editCommitRes = await alice.patch(`/entries/${entryId}`).send({
      amount: 45,
      commitMessage: 'Read 45 mins total, mistyped 15',
    });
    expect(editCommitRes.status).toBe(202);
    const commitId1 = editCommitRes.body.pendingCommit.id as string;

    // Second edit on same entry while PENDING -> 409
    const dupEdit = await alice.patch(`/entries/${entryId}`).send({
      amount: 60,
      commitMessage: 'Another edit',
    });
    expect(dupEdit.status).toBe(409);

    // Bob sees it in /commits/pending and approves -> still PENDING (needs Charlie too)
    const bobPending = await bob.get('/commits/pending');
    expect(bobPending.body.needsMyApproval).toHaveLength(1);
    const bobVote = await bob.post(`/commits/${commitId1}/vote`).send({ decision: 'APPROVE' });
    expect(bobVote.status).toBe(200);
    expect(bobVote.body.status).toBe('PENDING');

    // Charlie denies -> immediately REJECTED, entry stays 15 min
    const charlieDeny = await charlie
      .post(`/commits/${commitId1}/vote`)
      .send({ decision: 'DENY' });
    expect(charlieDeny.status).toBe(200);
    expect(charlieDeny.body.status).toBe('REJECTED');

    // Alice submits a new past-day ADD commit for Dec 21 -> Bob & Charlie both approve -> APPROVED + streak repaired!
    const addCommitRes = await alice.post('/entries').send({
      taskId,
      appDate: '2026-12-21',
      amount: 20,
      commitMessage: 'Evening reading session',
    });
    expect(addCommitRes.status).toBe(202);
    const commitId2 = addCommitRes.body.pendingCommit.id as string;

    await bob.post(`/commits/${commitId2}/vote`).send({ decision: 'APPROVE' });
    const charlieApprove = await charlie
      .post(`/commits/${commitId2}/vote`)
      .send({ decision: 'APPROVE' });
    expect(charlieApprove.body.status).toBe('APPROVED');

    const homeAfter = await alice.get('/home');
    expect(homeAfter.body.tasks[0].dailyStreak).toBe(1);

    // Alice submits a delete commit on Dec 21 entry -> Admin force-denies it
    const delCommitRes = await alice
      .delete(`/entries/${entryId}`)
      .send({ commitMessage: 'Remove duplicate' });
    expect(delCommitRes.status).toBe(202);
    const commitId3 = delCommitRes.body.pendingCommit.id as string;

    const forceDeny = await admin
      .post(`/admin/commits/${commitId3}/resolve`)
      .send({ decision: 'DENY' });
    expect(forceDeny.status).toBe(200);
    expect(forceDeny.body.status).toBe('REJECTED');
  });
});
