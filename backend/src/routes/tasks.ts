import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { getAppDate } from '../rules/clock.js';
import { closePendingDays } from '../services/dayCloser.js';

const createTaskSchema = z.object({
  name: z.string().trim().min(2, 'Task name must be at least 2 characters').max(60),
  type: z.enum(['DSA', 'TIME']),
  unit: z.enum(['POINTS', 'MINUTES', 'HOURS']).optional(),
  dailyMinimum: z.number().positive('Daily minimum must be greater than 0').max(10000),
  weeklyTarget: z.number().positive('Weekly target must be greater than 0').max(10000).nullable().optional(),
  leavesPerPeriod: z.number().int().min(0).max(14),
  periodWeeks: z.number().int().min(1).max(12),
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
    const unit = isDsa ? 'POINTS' : data.unit === 'HOURS' ? 'HOURS' : 'MINUTES';

    const dailyMinimum = isDsa
      ? Math.round(data.dailyMinimum)
      : unit === 'HOURS'
        ? Math.round(data.dailyMinimum * 60)
        : Math.round(data.dailyMinimum);

    if (dailyMinimum < 1) {
      res.status(400).json({ error: 'Daily minimum must be at least 1' });
      return;
    }

    const weeklyTarget = isDsa
      ? 1 // DSA always has 1 Optimal Hard question weekly target
      : data.weeklyTarget != null
        ? unit === 'HOURS'
          ? Math.round(data.weeklyTarget * 60)
          : Math.round(data.weeklyTarget)
        : null;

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
          leavesPerPeriod: data.leavesPerPeriod,
          periodWeeks: data.periodWeeks,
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
    const membership = await prisma.membership.create({
      data: {
        userId,
        taskId,
        joinDate,
      },
    });

    res.status(201).json({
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

tasksRouter.patch('/:id', (_req, res) => {
  res.status(403).json({ error: 'Task rules are locked after creation. Only an admin can change them.' });
});

tasksRouter.put('/:id', (_req, res) => {
  res.status(403).json({ error: 'Task rules are locked after creation. Only an admin can change them.' });
});

  return tasksRouter;
}
