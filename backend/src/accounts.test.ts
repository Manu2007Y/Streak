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

  it('allows admin login at /auth/admin/login, refuses at /auth/login', async () => {
    const wrongEndpoint = await request(app)
      .post('/auth/login')
      .send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });
    expect(wrongEndpoint.status).toBe(401);

    const adminAgent = request.agent(app);
    const loginRes = await adminAgent
      .post('/auth/admin/login')
      .send({ username: ADMIN_USERNAME.toUpperCase(), password: ADMIN_PASSWORD });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('ADMIN');

    const meRes = await adminAgent.get('/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.username).toBe(ADMIN_USERNAME);
  });

  it('hashes passwords with argon2 and refuses case-insensitive duplicate usernames', async () => {
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/auth/admin/login')
      .send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });

    const newUsername = `${TEST_PREFIX}_Rohit`;
    const createRes = await adminAgent.post('/admin/users').send({
      username: newUsername,
      password: 'rohit-password-1',
    });

    expect(createRes.status).toBe(201);
    expect(createRes.body.user.username).toBe(newUsername);
    expect(createRes.body.user.passwordHash).toBeUndefined();

    const dbUser = await prisma.user.findUnique({
      where: { usernameLower: newUsername.toLowerCase() },
    });
    expect(dbUser).not.toBeNull();
    expect(dbUser!.passwordHash.startsWith('$argon2id$')).toBe(true);

    const dupRes = await adminAgent.post('/admin/users').send({
      username: newUsername.toLowerCase(),
      password: 'another-password',
    });
    expect(dupRes.status).toBe(409);
  });

  it('blocks normal users from all admin actions and supports password reset + logout', async () => {
    const adminAgent = request.agent(app);
    await adminAgent
      .post('/auth/admin/login')
      .send({ username: ADMIN_USERNAME, password: ADMIN_PASSWORD });

    const username = `${TEST_PREFIX}_arnav`;
    const initialPassword = 'initial-password-1';
    const created = await adminAgent.post('/admin/users').send({
      username,
      password: initialPassword,
    });
    const userId = created.body.user.id as string;

    // Normal user cannot log in at /auth/admin/login
    const badAdminLogin = await request(app)
      .post('/auth/admin/login')
      .send({ username, password: initialPassword });
    expect(badAdminLogin.status).toBe(401);

    // Normal user logs in at /auth/login
    const userAgent = request.agent(app);
    const loginRes = await userAgent
      .post('/auth/login')
      .send({ username, password: initialPassword });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.role).toBe('USER');

    // Normal user cannot reach admin endpoints
    expect((await userAgent.get('/admin/users')).status).toBe(403);
    expect(
      (
        await userAgent
          .post('/admin/users')
          .send({ username: `${TEST_PREFIX}_blocked`, password: 'password123' })
      ).status,
    ).toBe(403);
    expect(
      (
        await userAgent
          .post(`/admin/users/${userId}/reset-password`)
          .send({ password: 'hacked123' })
      ).status,
    ).toBe(403);

    // Admin resets password -> invalidates existing user session
    const resetRes = await adminAgent
      .post(`/admin/users/${userId}/reset-password`)
      .send({ password: 'new-password-2' });
    expect(resetRes.status).toBe(200);

    const staleMe = await userAgent.get('/auth/me');
    expect(staleMe.status).toBe(401);

    // Old password fails, new password succeeds, then logout clears session
    const oldLogin = await userAgent
      .post('/auth/login')
      .send({ username, password: initialPassword });
    expect(oldLogin.status).toBe(401);

    const newLogin = await userAgent
      .post('/auth/login')
      .send({ username, password: 'new-password-2' });
    expect(newLogin.status).toBe(200);

    const logoutRes = await userAgent.post('/auth/logout');
    expect(logoutRes.status).toBe(200);
    expect((await userAgent.get('/auth/me')).status).toBe(401);
  });

  it('allows public signup as USER, hashes password, and refuses case-insensitive duplicates', async () => {
    const signupAgent = request.agent(app);
    const username = `${TEST_PREFIX}_PublicUser`;

    const res = await signupAgent.post('/auth/signup').send({
      username,
      password: 'public-password-1',
      role: 'ADMIN', // must be ignored
    });

    expect(res.status).toBe(201);
    expect(res.body.user.username).toBe(username);
    expect(res.body.user.role).toBe('USER');

    const dbUser = await prisma.user.findUnique({
      where: { usernameLower: username.toLowerCase() },
    });
    expect(dbUser).not.toBeNull();
    expect(dbUser!.role).toBe('USER');
    expect(dbUser!.passwordHash.startsWith('$argon2id$')).toBe(true);

    const meRes = await signupAgent.get('/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.role).toBe('USER');

    const dupRes = await request(app).post('/auth/signup').send({
      username: username.toLowerCase(),
      password: 'another-password-1',
    });
    expect(dupRes.status).toBe(409);
  });
});
