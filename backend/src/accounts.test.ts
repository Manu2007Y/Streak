import 'dotenv/config';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from './app.js';
import { hashPassword } from './auth/password.js';
import { prisma } from './db.js';

const app = createApp();

const TEST_PREFIX = `test_p1_${Date.now()}`;
const ADMIN_USERNAME = `${TEST_PREFIX}_admin`;
const ADMIN_PASSWORD = 'admin-secret-password';

describe('Phase 1: Accounts', () => {
  beforeAll(async () => {
    const passwordHash = await hashPassword(ADMIN_PASSWORD);
    await prisma.user.create({
      data: {
        username: ADMIN_USERNAME,
        usernameLower: ADMIN_USERNAME.toLowerCase(),
        passwordHash,
        role: 'ADMIN',
      },
    });
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({
      where: { admin: { usernameLower: { startsWith: TEST_PREFIX.toLowerCase() } } },
    });
    await prisma.user.deleteMany({
      where: { usernameLower: { startsWith: TEST_PREFIX.toLowerCase() } },
    });
    await prisma.$disconnect();
  });

  it('rejects unauthenticated access to /auth/me and /admin/users', async () => {
    const meRes = await request(app).get('/auth/me');
    expect(meRes.status).toBe(401);

    const adminRes = await request(app).get('/admin/users');
    expect(adminRes.status).toBe(401);
  });

  it('uses 2-step password verification for admin at /auth/login and removes /auth/admin/login & /auth/signup', async () => {
    const unknownRes = await request(app)
      .post('/auth/login')
      .send({ username: `${TEST_PREFIX}_missing` });
    expect(unknownRes.status).toBe(404);

    const step1 = await request(app)
      .post('/auth/login')
      .send({ username: ADMIN_USERNAME.toUpperCase() });
    expect(step1.status).toBe(200);
    expect(step1.body.requiresPassword).toBe(true);

    const wrongPw = await request(app)
      .post('/auth/login')
      .send({ username: ADMIN_USERNAME, password: 'wrong-password' });
    expect(wrongPw.status).toBe(401);

    const adminAgent = request.agent(app);
    const loginRes = await adminAgent
      .post('/auth/login')
      .send({ username: ADMIN_USERNAME.toUpperCase(), password: ADMIN_PASSWORD });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('ADMIN');

    const meRes = await adminAgent.get('/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.username).toBe(ADMIN_USERNAME);

    expect((await request(app).post('/auth/signup').send({ username: 'x', password: 'password123' })).status).toBe(404);
    expect((await request(app).post('/auth/admin/login').send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD })).status).toBe(404);
  });

  it('creates passwordless USERs, hashes ADMIN passwords with argon2, and refuses duplicate usernames', async () => {
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/auth/login')
      .send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });

    const newUsername = `${TEST_PREFIX}_Rohit`;
    const createRes = await adminAgent.post('/admin/users').send({
      username: newUsername,
    });

    expect(createRes.status).toBe(201);
    expect(createRes.body.user.username).toBe(newUsername);
    expect(createRes.body.user.passwordHash).toBeUndefined();

    const dupRes = await adminAgent.post('/admin/users').send({
      username: newUsername.toLowerCase(),
    });
    expect(dupRes.status).toBe(409);

    const secondAdmin = `${TEST_PREFIX}_Admin2`;
    const createAdminRes = await adminAgent.post('/admin/users').send({
      username: secondAdmin,
      role: 'ADMIN',
      password: 'admin2-password',
    });
    expect(createAdminRes.status).toBe(201);

    const dbAdmin = await prisma.user.findUnique({
      where: { usernameLower: secondAdmin.toLowerCase() },
    });
    expect(dbAdmin).not.toBeNull();
    expect(dbAdmin!.passwordHash.startsWith('$argon2id$')).toBe(true);
  });

  it('blocks normal users from all admin actions and supports passwordless user login + logout', async () => {
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/auth/login')
      .send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });

    const username = `${TEST_PREFIX}_arnav`;
    const created = await adminAgent.post('/admin/users').send({
      username,
    });
    const userId = created.body.user.id as string;

    // Normal user logs in at /auth/login with username only
    const userAgent = request.agent(app);
    const loginRes = await userAgent
      .post('/auth/login')
      .send({ username: username.toUpperCase() });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('USER');

    // Normal user cannot reach admin endpoints
    expect((await userAgent.get('/admin/users')).status).toBe(403);
    expect(
      (
        await userAgent
          .post('/admin/users')
          .send({ username: `${TEST_PREFIX}_blocked` })
      ).status,
    ).toBe(403);
    expect(
      (
        await userAgent
          .post(`/admin/users/${userId}/reset-password`)
          .send({ password: 'hacked123' })
      ).status,
    ).toBe(403);

    const logoutRes = await userAgent.post('/auth/logout');
    expect(logoutRes.status).toBe(200);
    expect((await userAgent.get('/auth/me')).status).toBe(401);
  });
});
