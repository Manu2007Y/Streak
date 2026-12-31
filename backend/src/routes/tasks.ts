import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { addDays, getAppDate } from '../rules/clock.js';
import { closePendingDays } from '../services/dayCloser.js';

const createTaskSchema = z.object({
  name: z.string().trim().min(2, 'Task name must be at least 2 characters').max(60),
  type: z.enum(['DSA', 'TIME', 'NUMBER']),
  unit: z.enum(['POINTS', 'MINUTES', 'HOURS', 'COUNT']).optional(),
  dailyMinimum: z.number().positive('Daily minimum must be greater than 0').max(100000).nullable().optional(),
  weeklyTarget: z.number().positive('Weekly target must be greater than 0').max(100000).nullable().optional(),
  weeklyTargetType: z.enum(['TOTAL', 'HARD_COUNT']).nullable().optional(),
  weeklyRequiresDaily: z.boolean().optional().default(true),
  leavesPerPeriod: z.number().int().min(0).max(14).optional().default(0),
  periodWeeks: z.number().int().min(1).max(12).optional().default(1),
});

const updateTaskSchema = z.object({
  name: z.string().trim().min(2, 'Task name must be at least 2 characters').max(60).optional(),
  unit: z.enum(['POINTS', 'MINUTES', 'HOURS', 'COUNT']).optional(),
  dailyMinimum: z.number().positive('Daily minimum must be greater than 0').max(100000).nullable().optional(),
  weeklyTarget: z.number().positive('Weekly target must be greater than 0').max(100000).nullable().optional(),
  weeklyTargetType: z.enum(['TOTAL', 'HARD_COUNT']).nullable().optional(),
  weeklyRequiresDaily: z.boolean().optional(),
  leavesPerPeriod: z.number().int().min(0).max(14).optional(),
  periodWeeks: z.number().int().min(1).max(12).optional(),
});

export function createTasksRouter(now: () => Date = () => new Date()) {
  const tasksRouter = Router();

  tasksRouter.use(requireAuth);

tasksRouter.get('/', async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const tasks = await prisma.task.findMany({
      orderBy: { createdAt: 'asc' },
      include: {
        creator: { select: { id: true, username: true } },
        memberships: {
          where: { leaveDate: null },
          select: { userId: true, joinDate: true },
        },
      },
    });

    res.json({
      tasks: tasks.map((t) => {
        const myMembership = t.memberships.find((m) => m.userId === userId);
        return {
          id: t.id,
          name: t.name,
          type: t.type,
          unit: t.unit,
          dailyMinimum: t.dailyMinimum,
          weeklyTarget: t.weeklyTarget,
          weeklyTargetType: t.weeklyTargetType,
          weeklyRequiresDaily: t.weeklyRequiresDaily,
          leavesPerPeriod: t.leavesPerPeriod,
          periodWeeks: t.periodWeeks,
          creator: t.creator,
          memberCount: t.memberships.length,
          isMember: Boolean(myMembership),
          joinDate: myMembership?.joinDate ?? null,
          createdAt: t.createdAt,
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

tasksRouter.get('/:id', async (req, res, next) => {
  try {
    const taskId = String(req.params.id);
    const userId = req.user!.id;

    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: {
        creator: { select: { id: true, username: true } },
        memberships: {
          where: { leaveDate: null },
          orderBy: { createdAt: 'asc' },
          include: {
            user: { select: { id: true, username: true } },
          },
        },
      },
    });

    if (!task) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const myMembership = task.memberships.find((m) => m.userId === userId);

    res.json({
      task: {
        id: task.id,
        name: task.name,
        type: task.type,
        unit: task.unit,
        dailyMinimum: task.dailyMinimum,
        weeklyTarget: task.weeklyTarget,
        weeklyTargetType: task.weeklyTargetType,
        weeklyRequiresDaily: task.weeklyRequiresDaily,
        leavesPerPeriod: task.leavesPerPeriod,
        periodWeeks: task.periodWeeks,
        creator: task.creator,
        isMember: Boolean(myMembership),
        joinDate: myMembership?.joinDate ?? null,
        createdAt: task.createdAt,
        members: task.memberships.map((m) => ({
          userId: m.user.id,
          username: m.user.username,
          joinDate: m.joinDate,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/', async (req, res, next) => {
  try {
    const parsed = createTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task input' });
      return;
    }

    const data = parsed.data;
    const isDsa = data.type === 'DSA';
    const unit = isDsa
      ? 'POINTS'
      : data.type === 'NUMBER'
        ? 'COUNT'
        : data.unit === 'HOURS'
          ? 'HOURS'
          : 'MINUTES';

    const dailyMinimum =
      data.dailyMinimum != null
        ? unit === 'HOURS'
          ? Math.round(data.dailyMinimum * 60)
          : Math.round(data.dailyMinimum)
        : null;

    if (dailyMinimum !== null && dailyMinimum < 1) {
      res.status(400).json({ error: 'Daily minimum must be at least 1' });
      return;
    }

    let weeklyTarget: number | null = null;
    let weeklyTargetType: 'TOTAL' | 'HARD_COUNT' | null = null;
    if (data.weeklyTarget != null) {
      weeklyTargetType = isDsa
        ? data.weeklyTargetType ?? 'HARD_COUNT'
        : 'TOTAL';
      weeklyTarget =
        !isDsa && unit === 'HOURS'
          ? Math.round(data.weeklyTarget * 60)
          : Math.round(data.weeklyTarget);
      if (weeklyTarget < 1) {
        res.status(400).json({ error: 'Weekly target must be at least 1' });
        return;
      }
    }

    if (dailyMinimum === null && weeklyTarget === null) {
      res.status(400).json({
        error: 'Set at least a daily target or a weekly target',
      });
      return;
    }

    const today = getAppDate(now());
    const userId = req.user!.id;

    const created = await prisma.$transaction(async (tx) => {
      const task = await tx.task.create({
        data: {
          creatorId: userId,
          name: data.name,
          type: data.type,
          unit,
          dailyMinimum,
          weeklyTarget,
          weeklyTargetType,
          weeklyRequiresDaily: data.weeklyRequiresDaily ?? true,
          leavesPerPeriod: dailyMinimum != null ? data.leavesPerPeriod : 0,
          periodWeeks: dailyMinimum != null ? data.periodWeeks : 1,
        },
        include: {
          creator: { select: { id: true, username: true } },
        },
      });

      await tx.membership.create({
        data: {
          userId,
          taskId: task.id,
          joinDate: today,
        },
      });

      return task;
    });

    res.status(201).json({
      task: {
        id: created.id,
        name: created.name,
        type: created.type,
        unit: created.unit,
        dailyMinimum: created.dailyMinimum,
        weeklyTarget: created.weeklyTarget,
        weeklyTargetType: created.weeklyTargetType,
        weeklyRequiresDaily: created.weeklyRequiresDaily,
        leavesPerPeriod: created.leavesPerPeriod,
        periodWeeks: created.periodWeeks,
        creator: created.creator,
        memberCount: 1,
        isMember: true,
        joinDate: today,
        createdAt: created.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/:id/join', async (req, res, next) => {
  try {
    const taskId = String(req.params.id);
    const userId = req.user!.id;

    const task = await prisma.task.findUnique({ where: { id: taskId } });
    if (!task) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const activeMembership = await prisma.membership.findFirst({
      where: { userId, taskId, leaveDate: null },
    });

    if (activeMembership) {
      res.status(409).json({ error: 'You are already a member of this task' });
      return;
    }

    const joinDate = getAppDate(now());

    // Check the most recent previous membership for this user & task
    const lastMembership = await prisma.membership.findFirst({
      where: { userId, taskId },
      orderBy: { createdAt: 'desc' },
    });

    // If re-joining on the same day or the very next day, continue the existing membership & streak
    if (
      lastMembership?.leaveDate &&
      joinDate <= addDays(lastMembership.leaveDate, 1)
    ) {
      const reactivated = await prisma.membership.update({
        where: { id: lastMembership.id },
        data: { leaveDate: null },
      });

      res.status(201).json({
        continued: true,
        membership: {
          id: reactivated.id,
          taskId: reactivated.taskId,
          joinDate: reactivated.joinDate,
        },
      });
      return;
    }

    const membership = await prisma.membership.create({
      data: {
        userId,
        taskId,
        joinDate,
      },
    });

    res.status(201).json({
      continued: false,
      membership: {
        id: membership.id,
        taskId: membership.taskId,
        joinDate: membership.joinDate,
      },
    });
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/:id/leave', async (req, res, next) => {
  try {
    const taskId = String(req.params.id);
    const userId = req.user!.id;

    const activeMembership = await prisma.membership.findFirst({
      where: { userId, taskId, leaveDate: null },
    });

    if (!activeMembership) {
      res.status(404).json({ error: 'Active membership not found' });
      return;
    }

    const leaveDate = getAppDate(now());
    await prisma.membership.update({
      where: { id: activeMembership.id },
      data: { leaveDate },
    });

    res.json({ ok: true, leaveDate });
  } catch (err) {
    next(err);
  }
});

tasksRouter.post('/:id/compensate', async (req, res, next) => {
  try {
    const taskId = String(req.params.id);
    const userId = req.user!.id;
    const currentNow = now();
    await closePendingDays(currentNow, userId);
    const today = getAppDate(currentNow);

    const membership = await prisma.membership.findFirst({
      where: { userId, taskId, leaveDate: null },
    });
    if (!membership) {
      res.status(404).json({ error: 'Active membership not found' });
      return;
    }

    const offered = await prisma.compensation.findFirst({
      where: {
        membershipId: membership.id,
        targetDate: today,
        state: 'OFFERED',
      },
    });

    if (!offered) {
      res.status(400).json({ error: 'No compensation offer available today' });
      return;
    }

    const updated = await prisma.compensation.update({
      where: { id: offered.id },
      data: { state: 'ACTIVE' },
    });

    res.json({ compensation: updated });
  } catch (err) {
    next(err);
  }
});

tasksRouter.patch('/:id', async (req, res, next) => {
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

    if (existing.creatorId !== req.user!.id && req.user!.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only the task creator or an admin can edit this task' });
      return;
    }

    const nextUnit =
      existing.type === 'TIME' && parsed.data.unit
        ? parsed.data.unit === 'HOURS'
          ? 'HOURS'
          : 'MINUTES'
        : existing.unit;

    const nextDailyMinimum =
      parsed.data.dailyMinimum === null
        ? null
        : parsed.data.dailyMinimum !== undefined
          ? nextUnit === 'HOURS'
            ? Math.round(parsed.data.dailyMinimum * 60)
            : Math.round(parsed.data.dailyMinimum)
          : existing.dailyMinimum;

    if (nextDailyMinimum !== null && nextDailyMinimum < 1) {
      res.status(400).json({ error: 'Daily minimum must be at least 1' });
      return;
    }

    let nextWeeklyTarget = existing.weeklyTarget;
    let nextWeeklyTargetType = existing.weeklyTargetType;

    if (parsed.data.weeklyTarget === null) {
      nextWeeklyTarget = null;
      nextWeeklyTargetType = null;
    } else if (parsed.data.weeklyTarget !== undefined) {
      nextWeeklyTargetType =
        existing.type === 'DSA'
          ? parsed.data.weeklyTargetType ?? existing.weeklyTargetType ?? 'HARD_COUNT'
          : 'TOTAL';
      nextWeeklyTarget =
        existing.type !== 'DSA' && nextUnit === 'HOURS'
          ? Math.round(parsed.data.weeklyTarget * 60)
          : Math.round(parsed.data.weeklyTarget);
      if (nextWeeklyTarget < 1) {
        res.status(400).json({ error: 'Weekly target must be at least 1' });
        return;
      }
    } else if (parsed.data.weeklyTargetType !== undefined && nextWeeklyTarget != null) {
      nextWeeklyTargetType =
        existing.type === 'DSA' ? parsed.data.weeklyTargetType : 'TOTAL';
    }

    if (nextDailyMinimum === null && nextWeeklyTarget === null) {
      res.status(400).json({ error: 'Set at least a daily target or a weekly target' });
      return;
    }

    const updated = await prisma.task.update({
      where: { id: taskId },
      data: {
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(existing.type === 'TIME' ? { unit: nextUnit } : {}),
        dailyMinimum: nextDailyMinimum,
        weeklyTarget: nextWeeklyTarget,
        weeklyTargetType: nextWeeklyTargetType,
        ...(parsed.data.weeklyRequiresDaily !== undefined
          ? { weeklyRequiresDaily: parsed.data.weeklyRequiresDaily }
          : {}),
        ...(parsed.data.leavesPerPeriod !== undefined
          ? { leavesPerPeriod: parsed.data.leavesPerPeriod }
          : {}),
        ...(parsed.data.periodWeeks !== undefined
          ? { periodWeeks: parsed.data.periodWeeks }
          : {}),
      },
    });

    res.json({ task: updated });
  } catch (err) {
    next(err);
  }
});

tasksRouter.delete('/:id', async (req, res, next) => {
  try {
    const taskId = String(req.params.id);
    const existing = await prisma.task.findUnique({ where: { id: taskId } });
    if (!existing) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    if (existing.creatorId !== req.user!.id && req.user!.role !== 'ADMIN') {
      res.status(403).json({ error: 'Only the task creator or an admin can delete this task' });
      return;
    }

    await prisma.task.delete({ where: { id: taskId } });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

  return tasksRouter;
}
