import { Router } from 'express';
import type { Prisma } from '@prisma/client';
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

const updateUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[a-zA-Z0-9_.-]+$/)
    .optional(),
  role: z.enum(['USER', 'ADMIN']).optional(),
});

const resetPasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const updateTaskSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  dailyMinimum: z.number().int().positive().max(10000).optional(),
  weeklyTarget: z.number().int().positive().max(10000).nullable().optional(),
  leavesPerPeriod: z.number().int().min(0).max(14).optional(),
  periodWeeks: z.number().int().min(1).max(12).optional(),
});

const updateEntrySchema = z.object({
  appDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  questionNumber: z.number().int().positive().nullable().optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).nullable().optional(),
  status: z.enum(['OPTIMAL', 'SOLVED']).nullable().optional(),
  minutes: z.number().int().min(0).max(1440).nullable().optional(),
  count: z.number().int().min(0).max(100000).nullable().optional(),
  pointsAwarded: z.number().int().min(0).max(100).optional(),
});

const overrideDayResultSchema = z.object({
  membershipId: z.string().min(1),
  appDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  result: z.enum(['COMPLETED', 'LEAVE', 'COMPENSATED', 'MISSED']),
});

const overridePeriodResultSchema = z.object({
  winnerIds: z.array(z.string()),
});

async function recordAudit(
  tx: Prisma.TransactionClient,
  adminId: string,
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown>,
) {
  await tx.auditLog.create({
    data: {
      adminId,
      action,
      targetType,
      targetId,
      details: details as Prisma.InputJsonValue,
    },
  });
}

export const adminRouter = Router();

adminRouter.use(requireAdmin);

// --- Users ---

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
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: { username, usernameLower, passwordHash, role },
        select: { id: true, username: true, role: true, createdAt: true },
      });
      await recordAudit(tx, req.user!.id, 'USER_CREATE', 'USER', created.id, {
        username: created.username,
        role: created.role,
      });
      return created;
    });

    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/users/:id', async (req, res, next) => {
  try {
    const userId = String(req.params.id);
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid user update' });
      return;
    }

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    if (parsed.data.username) {
      const nextLower = parsed.data.username.toLowerCase();
      const conflict = await prisma.user.findFirst({
        where: { usernameLower: nextLower, id: { not: userId } },
      });
      if (conflict) {
        res.status(409).json({ error: 'Username is already taken' });
        return;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          ...(parsed.data.username
            ? {
                username: parsed.data.username,
                usernameLower: parsed.data.username.toLowerCase(),
              }
            : {}),
          ...(parsed.data.role ? { role: parsed.data.role } : {}),
        },
        select: { id: true, username: true, role: true, createdAt: true },
      });

      await recordAudit(tx, req.user!.id, 'USER_UPDATE', 'USER', userId, {
        before: { username: existing.username, role: existing.role },
        after: { username: user.username, role: user.role },
      });
      return user;
    });

    res.json({ user: updated });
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
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });
      await recordAudit(tx, req.user!.id, 'USER_PASSWORD_RESET', 'USER', userId, {
        username: target.username,
      });
    });

    await deleteUserSessions(userId);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Tasks ---

adminRouter.get('/tasks', async (_req, res, next) => {
  try {
    const tasks = await prisma.task.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        creator: { select: { username: true } },
        _count: { select: { memberships: true } },
      },
    });
    res.json({ tasks });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/tasks/:id', async (req, res, next) => {
  try {
    const taskId = String(req.params.id);
    const parsed = updateTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task update' });
      return;
    }

    const existing = await prisma.task.findUnique({ where: { id: taskId } });
    if (!existing) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const task = await tx.task.update({
        where: { id: taskId },
        data: parsed.data,
      });

      await recordAudit(tx, req.user!.id, 'TASK_UPDATE', 'TASK', taskId, {
        before: {
          name: existing.name,
          dailyMinimum: existing.dailyMinimum,
          weeklyTarget: existing.weeklyTarget,
          leavesPerPeriod: existing.leavesPerPeriod,
          periodWeeks: existing.periodWeeks,
        },
        after: {
          name: task.name,
          dailyMinimum: task.dailyMinimum,
          weeklyTarget: task.weeklyTarget,
          leavesPerPeriod: task.leavesPerPeriod,
          periodWeeks: task.periodWeeks,
        },
      });
      return task;
    });

    res.json({ task: updated });
  } catch (err) {
    next(err);
  }
});

// --- Entries ---

adminRouter.get('/entries', async (_req, res, next) => {
  try {
    const entries = await prisma.entry.findMany({
      take: 100,
      orderBy: [{ appDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        membership: {
          include: {
            user: { select: { id: true, username: true } },
            task: { select: { id: true, name: true, type: true, unit: true } },
          },
        },
      },
    });
    res.json({ entries });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/entries/:id', async (req, res, next) => {
  try {
    const entryId = String(req.params.id);
    const parsed = updateEntrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid entry update' });
      return;
    }

    const existing = await prisma.entry.findUnique({ where: { id: entryId } });
    if (!existing) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const entry = await tx.entry.update({
        where: { id: entryId },
        data: parsed.data,
      });
      await recordAudit(tx, req.user!.id, 'ENTRY_UPDATE', 'ENTRY', entryId, {
        before: {
          appDate: existing.appDate,
          pointsAwarded: existing.pointsAwarded,
          minutes: existing.minutes,
        },
        after: {
          appDate: entry.appDate,
          pointsAwarded: entry.pointsAwarded,
          minutes: entry.minutes,
        },
      });
      return entry;
    });

    res.json({ entry: updated });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/entries/:id', async (req, res, next) => {
  try {
    const entryId = String(req.params.id);
    const existing = await prisma.entry.findUnique({ where: { id: entryId } });
    if (!existing) {
      res.status(404).json({ error: 'Entry not found' });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.entry.delete({ where: { id: entryId } });
      await recordAudit(tx, req.user!.id, 'ENTRY_DELETE', 'ENTRY', entryId, {
        membershipId: existing.membershipId,
        appDate: existing.appDate,
      });
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Results (Day & Period overrides) ---

adminRouter.get('/results', async (_req, res, next) => {
  try {
    const [dayResults, periodResults, memberships] = await Promise.all([
      prisma.dayResult.findMany({
        take: 100,
        orderBy: { appDate: 'desc' },
        include: {
          membership: {
            include: {
              user: { select: { username: true } },
              task: { select: { name: true } },
            },
          },
        },
      }),
      prisma.periodResult.findMany({
        take: 50,
        orderBy: { periodKey: 'desc' },
        include: {
          task: { select: { name: true } },
        },
      }),
      prisma.membership.findMany({
        where: { leaveDate: null },
        include: {
          user: { select: { id: true, username: true } },
          task: { select: { id: true, name: true } },
        },
      }),
    ]);

    res.json({ dayResults, periodResults, memberships });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/day-results', async (req, res, next) => {
  try {
    const parsed = overrideDayResultSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid day result' });
      return;
    }

    const { membershipId, appDate, result } = parsed.data;
    const membership = await prisma.membership.findUnique({ where: { id: membershipId } });
    if (!membership) {
      res.status(404).json({ error: 'Membership not found' });
      return;
    }

    const existing = await prisma.dayResult.findUnique({
      where: { membershipId_appDate: { membershipId, appDate } },
    });

    const dayResult = await prisma.$transaction(async (tx) => {
      const saved = await tx.dayResult.upsert({
        where: { membershipId_appDate: { membershipId, appDate } },
        update: { result },
        create: { membershipId, appDate, result },
      });

      await recordAudit(tx, req.user!.id, 'DAY_RESULT_OVERRIDE', 'DAY_RESULT', saved.id, {
        membershipId,
        appDate,
        before: existing?.result ?? null,
        after: result,
      });
      return saved;
    });

    res.json({ dayResult });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/period-results/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const parsed = overridePeriodResultSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid winnerIds array' });
      return;
    }

    const existing = await prisma.periodResult.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Period result not found' });
      return;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const pr = await tx.periodResult.update({
        where: { id },
        data: { winnerIds: parsed.data.winnerIds as unknown as Prisma.InputJsonValue },
      });

      await recordAudit(tx, req.user!.id, 'PERIOD_RESULT_OVERRIDE', 'PERIOD_RESULT', id, {
        periodType: existing.periodType,
        periodKey: existing.periodKey,
        beforeWinnerIds: existing.winnerIds,
        afterWinnerIds: parsed.data.winnerIds,
      });
      return pr;
    });

    res.json({ periodResult: updated });
  } catch (err) {
    next(err);
  }
});

// --- Audit Log ---

adminRouter.get('/audit-log', async (_req, res, next) => {
  try {
    const logs = await prisma.auditLog.findMany({
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: {
        admin: { select: { username: true } },
      },
    });
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});
