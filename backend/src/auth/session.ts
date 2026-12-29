import crypto from 'node:crypto';
import type { Response } from 'express';
import type { UserRole } from '@prisma/client';
import { prisma } from '../db.js';

export const SESSION_COOKIE_NAME = 'streak_session';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function createSession(userId: string): Promise<string> {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: {
      tokenHash,
      userId,
      expiresAt,
    },
  });

  return token;
}

export async function getSessionUser(token: string): Promise<AuthUser | null> {
  if (!token) return null;
  const tokenHash = hashToken(token);

  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          role: true,
        },
      },
    },
  });

  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }

  return session.user;
}

export async function deleteSessionByToken(token: string): Promise<void> {
  if (!token) return;
  const tokenHash = hashToken(token);
  await prisma.session.deleteMany({ where: { tokenHash } });
}

export async function deleteUserSessions(userId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { userId } });
}

function getCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  const sameSite: 'lax' | 'none' =
    process.env.COOKIE_SAME_SITE === 'none' ? 'none' : 'lax';
  return {
    httpOnly: true,
    sameSite,
    secure: isProd || sameSite === 'none',
    path: '/',
  };
}

export function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    ...getCookieOptions(),
    maxAge: SESSION_TTL_MS,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, getCookieOptions());
}
