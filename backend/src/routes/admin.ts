import { Router } from 'express';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../db.js';
import { hashPassword } from '../auth/password.js';
import { deleteUserSessions } from '../auth/session.js';
import { requireAdmin } from '../middleware/auth.js';
import { calculateDsaPoints, getEntryValue } from '../rules/points.js';
import { adminResolveCommit } from '../services/commitService.js';

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(2, 'Username must be at least 2 characters')
    .max(32, 'Username must be at most 32 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may only contain letters, numbers, _, ., -'),
  password: z.string().max(128).optional(),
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
  password: z.string().min(6).max(128).optional(),
});

const resetPasswordSchema = z.object({
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
});

const updateTaskSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  unit: z.enum(['POINTS', 'MINUTES', 'HOURS', 'COUNT']).optional(),
  dailyMinimum: z.number().int().positive().max(100000).optional(),
  weeklyTarget: z.number().int().positive().max(100000).nullable().optional(),
  leavesPerPeriod: z.number().int().min(0).max(14).optional(),
  periodWeeks: z.number().int().min(1).max(12).optional(),
});

const createEntrySchema = z.object({
  membershipId: z.string().min(1),
  appDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  questionNumber: z.number().int().positive().nullable().optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).nullable().optional(),
  status: z.enum(['OPTIMAL', 'SOLVED']).nullable().optional(),
  minutes: z.number().int().min(0).max(1440).nullable().optional(),
  count: z.number().int().min(0).max(100000).nullable().optional(),
  pointsAwarded: z.number().int().min(0).max(100).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  syncDayResult: z.boolean().optional().default(true),
});

const updateEntrySchema = z.object({
  appDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  questionNumber: z.number().int().positive().nullable().optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).nullable().optional(),
  status: z.enum(['OPTIMAL', 'SOLVED']).nullable().optional(),
  minutes: z.number().int().min(0).max(1440).nullable().optional(),
  count: z.number().int().min(0).max(100000).nullable().optional(),
  pointsAwarded: z.number().int().min(0).max(100).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  syncDayResult: z.boolean().optional(),
});

const addMembershipSchema = z.object({
  userId: z.string().min(1),
  taskId: z.string().min(1),
  joinDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const updateMembershipSchema = z.object({
  joinDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  leaveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

const overrideCompensationSchema = z.object({
  state: z.enum(['OFFERED', 'ACTIVE', 'SUCCEEDED', 'FAILED']).optional(),
  streakBefore: z.number().int().min(0).optional(),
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

async function syncDayResultForDate(
  tx: Prisma.TransactionClient,
  membershipId: string,
  appDate: string,
) {
  const membership = await tx.membership.findUnique({
    where: { id: membershipId },
    include: { task: true },
  });
  if (!membership || membership.task.dailyMinimum == null) return;

  const entries = await tx.entry.findMany({
    where: { membershipId, appDate },
    select: { pointsAwarded: true, minutes: true, count: true },
  });
  const total = entries.reduce(
    (sum, e) => sum + getEntryValue(membership.task.type, e),
    0,
  );
  const status = total >= membership.task.dailyMinimum ? 'COMPLETED' : 'MISSED';
  await tx.dayResult.upsert({
    where: { membershipId_appDate: { membershipId, appDate } },
    update: { result: status },
    create: { membershipId, appDate, result: status },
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
    if (role === 'ADMIN' && (!password || password.length < 6)) {
      res.status(400).json({ error: 'Password (min 6 characters) is required for ADMIN accounts' });
      return;
    }

    const usernameLower = username.toLowerCase();

    const existing = await prisma.user.findUnique({ where: { usernameLower } });
    if (existing) {
      res.status(409).json({ error: 'Username is already taken' });
      return;
    }

    const passwordHash =
      role === 'ADMIN' && password ? await hashPassword(password) : '';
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

    if (
      parsed.data.role === 'ADMIN' &&
      !existing.passwordHash &&
      !parsed.data.password
    ) {
      res.status(400).json({
        error: 'A password (min 6 characters) is required when promoting a user to ADMIN',
      });
      return;
    }

    const nextPasswordHash = parsed.data.password
      ? await hashPassword(parsed.data.password)
      : undefined;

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
          ...(nextPasswordHash !== undefined ? { passwordHash: nextPasswordHash } : {}),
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

adminRouter.delete('/users/:id', async (req, res, next) => {
  try {
    const userId = String(req.params.id);
    if (userId === req.user!.id) {
      res.status(400).json({ error: 'You cannot delete your own admin account' });
      return;
    }

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.task.updateMany({
        where: { creatorId: userId },
        data: { creatorId: req.user!.id },
      });
      await tx.auditLog.deleteMany({ where: { adminId: userId } });
      await tx.user.delete({ where: { id: userId } });
      await recordAudit(tx, req.user!.id, 'USER_DELETE', 'USER', userId, {
        username: existing.username,
        role: existing.role,
      });
    });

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

adminRouter.delete('/tasks/:id', async (req, res, next) => {
  try {
    const taskId = String(req.params.id);
    const existing = await prisma.task.findUnique({ where: { id: taskId } });
    if (!existing) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.task.delete({ where: { id: taskId } });
      await recordAudit(tx, req.user!.id, 'TASK_DELETE', 'TASK', taskId, {
        name: existing.name,
        type: existing.type,
      });
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// --- Memberships ---

adminRouter.get('/memberships', async (_req, res, next) => {
  try {
    const memberships = await prisma.membership.findMany({
      orderBy: [{ createdAt: 'desc' }],
      include: {
        user: { select: { id: true, username: true } },
        task: { select: { id: true, name: true, type: true, unit: true } },
      },
    });
    res.json({ memberships });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/memberships', async (req, res, next) => {
  try {
    const parsed = addMembershipSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid membership input' });
      return;
    }

    const { userId, taskId } = parsed.data;
    const joinDate = parsed.data.joinDate ?? new Date().toISOString().slice(0, 10);

    const existing = await prisma.membership.findFirst({
      where: { userId, taskId },
      orderBy: { createdAt: 'desc' },
    });

    const membership = await prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.membership.update({
            where: { id: existing.id },
            data: { leaveDate: null, ...(parsed.data.joinDate ? { joinDate } : {}) },
          })
        : await tx.membership.create({
            data: { userId, taskId, joinDate },
          });

      await recordAudit(tx, req.user!.id, 'MEMBERSHIP_ADD', 'MEMBERSHIP', saved.id, {
        userId,
        taskId,
        joinDate: saved.joinDate,
      });
      return saved;
    });

    res.status(201).json({ membership });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/memberships/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const parsed = updateMembershipSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid membership update' });
      return;
    }

    const existing = await prisma.membership.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Membership not found' });
      return;
    }

    const membership = await prisma.$transaction(async (tx) => {
      const updated = await tx.membership.update({
        where: { id },
        data: parsed.data,
      });
      await recordAudit(tx, req.user!.id, 'MEMBERSHIP_UPDATE', 'MEMBERSHIP', id, {
        before: { joinDate: existing.joinDate, leaveDate: existing.leaveDate },
        after: { joinDate: updated.joinDate, leaveDate: updated.leaveDate },
      });
      return updated;
    });

    res.json({ membership });
  } catch (err) {
    next(err);
  }
});

// --- Entries ---

adminRouter.get('/entries', async (req, res, next) => {
  try {
    const userId = typeof req.query.userId === 'string' && req.query.userId ? req.query.userId : undefined;
    const taskId = typeof req.query.taskId === 'string' && req.query.taskId ? req.query.taskId : undefined;
    const appDate = typeof req.query.appDate === 'string' && req.query.appDate ? req.query.appDate : undefined;

    const entries = await prisma.entry.findMany({
      where: {
        ...(appDate ? { appDate } : {}),
        ...(userId || taskId
          ? {
              membership: {
                ...(userId ? { userId } : {}),
                ...(taskId ? { taskId } : {}),
              },
            }
          : {}),
      },
      take: 150,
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

adminRouter.post('/entries', async (req, res, next) => {
  try {
    const parsed = createEntrySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid entry input' });
      return;
    }

    const {
      membershipId,
      appDate,
      questionNumber,
      difficulty,
      status,
      minutes,
      count,
      notes,
      syncDayResult,
    } = parsed.data;

    const membership = await prisma.membership.findUnique({
      where: { id: membershipId },
      include: { task: true },
    });
    if (!membership) {
      res.status(404).json({ error: 'Membership not found' });
      return;
    }

    let pointsAwarded = parsed.data.pointsAwarded ?? 0;
    if (membership.task.type === 'DSA' && parsed.data.pointsAwarded === undefined) {
      if (difficulty && status) {
        pointsAwarded = calculateDsaPoints(difficulty, status, false);
      }
    }

    const entry = await prisma.$transaction(async (tx) => {
      const created = await tx.entry.create({
        data: {
          membershipId,
          appDate,
          questionNumber: questionNumber ?? null,
          difficulty: difficulty ?? null,
          status: status ?? null,
          minutes: minutes ?? null,
          count: count ?? null,
          pointsAwarded,
          notes: notes ?? null,
        },
      });

      if (syncDayResult) {
        await syncDayResultForDate(tx, membershipId, appDate);
      }

      await recordAudit(tx, req.user!.id, 'ENTRY_CREATE', 'ENTRY', created.id, {
        membershipId,
        appDate,
        pointsAwarded: created.pointsAwarded,
        minutes: created.minutes,
        count: created.count,
        syncDayResult,
      });
      return created;
    });

    res.status(201).json({ entry });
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

    const { syncDayResult, ...entryUpdates } = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const entry = await tx.entry.update({
        where: { id: entryId },
        data: entryUpdates,
      });

      if (syncDayResult) {
        await syncDayResultForDate(tx, entry.membershipId, entry.appDate);
        if (existing.appDate !== entry.appDate) {
          await syncDayResultForDate(tx, entry.membershipId, existing.appDate);
        }
      }

      await recordAudit(tx, req.user!.id, 'ENTRY_UPDATE', 'ENTRY', entryId, {
        before: {
          appDate: existing.appDate,
          pointsAwarded: existing.pointsAwarded,
          minutes: existing.minutes,
          count: existing.count,
          notes: existing.notes,
        },
        after: {
          appDate: entry.appDate,
          pointsAwarded: entry.pointsAwarded,
          minutes: entry.minutes,
          count: entry.count,
          notes: entry.notes,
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
    const [dayResults, periodResults, memberships, compensations, users] = await Promise.all([
      prisma.dayResult.findMany({
        take: 150,
        orderBy: { appDate: 'desc' },
        include: {
          membership: {
            include: {
              user: { select: { id: true, username: true } },
              task: { select: { id: true, name: true } },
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
          task: { select: { id: true, name: true, type: true, unit: true } },
        },
      }),
      prisma.compensation.findMany({
        take: 100,
        orderBy: { missedDate: 'desc' },
        include: {
          membership: {
            include: {
              user: { select: { id: true, username: true } },
              task: { select: { id: true, name: true } },
            },
          },
        },
      }),
      prisma.user.findMany({
        select: { id: true, username: true },
        orderBy: { username: 'asc' },
      }),
    ]);

    res.json({ dayResults, periodResults, memberships, compensations, users });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/day-results/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.dayResult.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Day result not found' });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.dayResult.delete({ where: { id } });
      await recordAudit(tx, req.user!.id, 'DAY_RESULT_DELETE', 'DAY_RESULT', id, {
        membershipId: existing.membershipId,
        appDate: existing.appDate,
        result: existing.result,
      });
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/compensations/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const parsed = overrideCompensationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid compensation override' });
      return;
    }

    const existing = await prisma.compensation.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Compensation not found' });
      return;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const comp = await tx.compensation.update({
        where: { id },
        data: parsed.data,
      });
      await recordAudit(tx, req.user!.id, 'COMPENSATION_OVERRIDE', 'COMPENSATION', id, {
        before: { state: existing.state, streakBefore: existing.streakBefore },
        after: { state: comp.state, streakBefore: comp.streakBefore },
      });
      return comp;
    });

    res.json({ compensation: updated });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/compensations/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.compensation.findUnique({ where: { id } });
    if (!existing) {
      res.status(404).json({ error: 'Compensation not found' });
      return;
    }

    await prisma.$transaction(async (tx) => {
      await tx.compensation.delete({ where: { id } });
      await recordAudit(tx, req.user!.id, 'COMPENSATION_DELETE', 'COMPENSATION', id, {
        membershipId: existing.membershipId,
        missedDate: existing.missedDate,
      });
    });

    res.json({ ok: true });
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

// --- Commit Requests (Force Approve / Force Deny) ---

adminRouter.get('/commits', async (_req, res, next) => {
  try {
    const commits = await prisma.entryCommit.findMany({
      take: 100,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: {
        requester: { select: { id: true, username: true } },
        membership: {
          include: {
            task: { select: { id: true, name: true, type: true, unit: true } },
          },
        },
        votes: {
          include: { voter: { select: { id: true, username: true } } },
        },
      },
    });
    res.json({ commits });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/commits/:id/resolve', async (req, res, next) => {
  try {
    const decision = req.body?.decision;
    if (decision !== 'APPROVE' && decision !== 'DENY') {
      res.status(400).json({ error: 'Decision must be APPROVE or DENY' });
      return;
    }

    const result = await adminResolveCommit(
      String(req.params.id),
      req.user!.id,
      decision,
      new Date(),
    );
    res.json(result);
    } catch (err: unknown) {
      if (err instanceof Error && 'status' in err && typeof err.status === 'number') {
        res.status(err.status).json({ error: err.message });
        return;
      }
      next(err);
    }
});
