import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { hashPassword } from '../auth/password.js';
import { deleteUserSessions } from '../auth/session.js';
import { requireAdmin } from '../middleware/auth.js';

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, 'Username must be at least 2 characters')
    .max(32, 'Username must be at most 32 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may only contain letters, numbers, _, ., -'),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  role: z.enum(['USER', 'ADMIN']).optional().default('USER'),
});

const resetPasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

export const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.get('/users', async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        role: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/users', async (req, res, next) => {
  try {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      return;
    }

    const { username, password, role } = parsed.data;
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
        role,
      },
      select: {
        id: true,
        username: true,
        role: true,
        createdAt: true,
      },
    });

    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/users/:id/reset-password', async (req, res, next) => {
  try {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid password' });
      return;
    }

    const userId = String(req.params.id);
    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const passwordHash = await hashPassword(parsed.data.password);
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    // Invalidate existing sessions so the user must sign in with the new password.
    await deleteUserSessions(userId);

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
