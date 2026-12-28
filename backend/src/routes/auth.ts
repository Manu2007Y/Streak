import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { UserRole } from '@prisma/client';
import { prisma } from '../db.js';
import { verifyPassword, hashPassword } from '../auth/password.js';
import {
  clearSessionCookie,
  createSession,
  deleteSessionByToken,
  SESSION_COOKIE_NAME,
  setSessionCookie,
} from '../auth/session.js';
import { requireAuth } from '../middleware/auth.js';

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

const signupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, 'Username must be at least 2 characters')
    .max(32, 'Username must be at most 32 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may only contain letters, numbers, _, ., -'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skip: () => process.env.NODE_ENV === 'test',
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' },
});

async function handleLogin(req: Request, res: Response, requiredRole: UserRole): Promise<void> {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid credentials' });
    return;
  }

  const usernameLower = parsed.data.username.toLowerCase();
  const user = await prisma.user.findUnique({ where: { usernameLower } });

  if (!user || user.role !== requiredRole) {
    res.status(401).json({ error: 'Invalid username or password' });
    return;
  }

  const valid = await verifyPassword(user.passwordHash, parsed.data.password);
  if (!valid) {
    res.status(401).json({ error: 'Invalid username or password' });
    return;
  }

  const token = await createSession(user.id);
  setSessionCookie(res, token);

  res.json({
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
    },
  });
}

export const authRouter = Router();

authRouter.post('/signup', loginLimiter, async (req, res, next) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      return;
    }

    const { username, password } = parsed.data;
    const usernameLower = username.toLowerCase();

    const existing = await prisma.user.findUnique({ where: { usernameLower } });
    if (existing) {
      res.status(409).json({ error: 'Username is already taken' });
      return;
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        username,
        usernameLower,
        passwordHash,
        role: 'USER',
      },
      select: {
        id: true,
        username: true,
        role: true,
      },
    });

    const token = await createSession(user.id);
    setSessionCookie(res, token);

    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    await handleLogin(req, res, 'USER');
  } catch (err) {
    next(err);
  }
});

authRouter.post('/admin/login', loginLimiter, async (req, res, next) => {
  try {
    await handleLogin(req, res, 'ADMIN');
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    if (typeof token === 'string' && token.length > 0) {
      await deleteSessionByToken(token);
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});
