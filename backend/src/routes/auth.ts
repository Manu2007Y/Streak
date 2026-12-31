import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { verifyPassword } from '../auth/password.js';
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
  password: z.string().optional(),
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  skip: () => process.env.NODE_ENV === 'test',
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please try again later.' },
});

export const authRouter = Router();

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Username is required' });
      return;
    }

    const usernameLower = parsed.data.username.toLowerCase();
    const user = await prisma.user.findUnique({ where: { usernameLower } });

    if (!user) {
      res.status(404).json({
        error: 'Account not found. Ask your admin to create your username.',
      });
      return;
    }

    if (user.role === 'ADMIN') {
      if (!parsed.data.password) {
        res.json({ requiresPassword: true, username: user.username });
        return;
      }

      const valid = await verifyPassword(user.passwordHash, parsed.data.password);
      if (!valid) {
        res.status(401).json({ error: 'Invalid password' });
        return;
      }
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
