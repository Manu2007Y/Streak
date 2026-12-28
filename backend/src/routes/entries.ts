import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { getAppDate } from '../rules/clock.js';
import { calculateDsaPoints } from '../rules/points.js';
import { reconcileClosedDayAfterEdit } from '../services/dayCloser.js';

const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const createEntrySchema = z.object({
  taskId: z.string().min(1),
  appDate: dateStringSchema.optional(),
  questionNumber: z.number().int().positive().max(100000).optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
  status: z.enum(['OPTIMAL', 'SOLVED']).optional(),
  amount: z.number().positive().max(1440).optional(),
});

const updateEntrySchema = z.object({
  appDate: dateStringSchema.optional(),
  questionNumber: z.number().int().positive().max(100000).optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
  status: z.enum(['OPTIMAL', 'SOLVED']).optional(),
  amount: z.number().positive().max(1440).optional(),
});

async function recomputeQuestionPoints(
  tx: Prisma.TransactionClient,
  userId: string,
  taskId: string,
  questionNumber: number,
): Promise<void> {
  const entries = await tx.entry.findMany({
    where: {
      questionNumber,
      membership: { userId, taskId },
    },
    orderBy: [{ appDate: 'asc' }, { createdAt: 'asc' }],
  });

  let alreadyScored = false;
  for (const entry of entries) {
    if (!entry.difficulty || !entry.status) continue;
    const pts = calculateDsaPoints(entry.difficulty, entry.status, alreadyScored);
    if (pts > 0) {
      alreadyScored = true;
    }
    if (entry.pointsAwarded !== pts) {
      await tx.entry.update({
        where: { id: entry.id },
        data: { pointsAwarded: pts },
      });
    }
  }
}

export function createEntriesRouter(now: () => Date = () => new Date()) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const userId = req.user!.id;
      const taskId = typeof req.query.taskId === 'string' ? req.query.taskId : undefined;
      const appDate = typeof req.query.appDate === 'string' ? req.query.appDate : undefined;

      const entries = await prisma.entry.findMany({
        where: {
          ...(appDate ? { appDate } : {}),
          membership: {
            userId,
            ...(taskId ? { taskId } : {}),
          },
        },
        include: {
          membership: {
            select: {
              taskId: true,
              task: { select: { name: true, type: true, unit: true } },
            },
          },
        },
        orderBy: [{ appDate: 'desc' }, { createdAt: 'desc' }],
      });

      const scoredEntries = await prisma.entry.findMany({
        where: {
          pointsAwarded: { gt: 0 },
          questionNumber: { not: null },
          membership: { userId },
        },
        select: {
          questionNumber: true,
          membership: { select: { taskId: true } },
        },
      });

      const scoredQuestionsByTask: Record<string, number[]> = {};
      for (const se of scoredEntries) {
        if (se.questionNumber == null) continue;
        const tid = se.membership.taskId;
        if (!scoredQuestionsByTask[tid]) scoredQuestionsByTask[tid] = [];
        if (!scoredQuestionsByTask[tid].includes(se.questionNumber)) {
          scoredQuestionsByTask[tid].push(se.questionNumber);
        }
      }

      res.json({
        todayAppDate: getAppDate(now()),
        entries: entries.map((e) => ({
          id: e.id,
          taskId: e.membership.taskId,
          taskName: e.membership.task.name,
          taskType: e.membership.task.type,
          taskUnit: e.membership.task.unit,
          appDate: e.appDate,
          questionNumber: e.questionNumber,
          difficulty: e.difficulty,
          status: e.status,
          minutes: e.minutes,
          pointsAwarded: e.pointsAwarded,
          createdAt: e.createdAt,
        })),
        scoredQuestionsByTask,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const parsed = createEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid entry' });
        return;
      }

      const data = parsed.data;
      const userId = req.user!.id;
      const today = getAppDate(now());
      const targetDate = data.appDate ?? today;

      if (targetDate > today) {
        res.status(400).json({ error: 'Cannot log entries for future dates' });
        return;
      }

      const membership = await prisma.membership.findFirst({
        where: { userId, taskId: data.taskId, leaveDate: null },
        include: { task: true },
      });

      if (!membership) {
        res.status(403).json({ error: 'You must join this task before logging entries' });
        return;
      }

      if (targetDate < membership.joinDate) {
        res.status(400).json({ error: 'Cannot log entries for dates before your join date' });
        return;
      }

      const task = membership.task;

      if (task.type === 'DSA') {
        if (!data.questionNumber || !data.difficulty || !data.status) {
          res.status(400).json({
            error: 'Question number, difficulty, and status are required for DSA entries',
          });
          return;
        }

        const qNum = data.questionNumber;
        const diff = data.difficulty;
        const stat = data.status;

        const created = await prisma.$transaction(async (tx) => {
          const entry = await tx.entry.create({
            data: {
              membershipId: membership.id,
              appDate: targetDate,
              questionNumber: qNum,
              difficulty: diff,
              status: stat,
              pointsAwarded: 0,
            },
          });

          await recomputeQuestionPoints(tx, userId, task.id, qNum);
          return tx.entry.findUniqueOrThrow({ where: { id: entry.id } });
        });

        res.status(201).json({
          entry: {
            id: created.id,
            taskId: task.id,
            appDate: created.appDate,
            questionNumber: created.questionNumber,
            difficulty: created.difficulty,
            status: created.status,
            minutes: created.minutes,
            pointsAwarded: created.pointsAwarded,
          },
        });
        return;
      }

      // TIME task
      if (data.amount == null || data.amount <= 0) {
        res.status(400).json({ error: 'Time amount is required' });
        return;
      }

      const minutes =
        task.unit === 'HOURS' ? Math.round(data.amount * 60) : Math.round(data.amount);
      if (minutes < 1) {
        res.status(400).json({ error: 'Time must be at least 1 minute' });
        return;
      }

      const created = await prisma.entry.create({
        data: {
          membershipId: membership.id,
          appDate: targetDate,
          minutes,
          pointsAwarded: 0,
        },
      });

      res.status(201).json({
        entry: {
          id: created.id,
          taskId: task.id,
          appDate: created.appDate,
          questionNumber: null,
          difficulty: null,
          status: null,
          minutes: created.minutes,
          pointsAwarded: 0,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const entryId = String(req.params.id);
      const parsed = updateEntrySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid entry update' });
        return;
      }

      const existing = await prisma.entry.findUnique({
        where: { id: entryId },
        include: {
          membership: { include: { task: true } },
        },
      });

      if (!existing) {
        res.status(404).json({ error: 'Entry not found' });
        return;
      }

      if (existing.membership.userId !== req.user!.id) {
        res.status(403).json({ error: 'You can only edit your own entries' });
        return;
      }

      const today = getAppDate(now());
      const nextDate = parsed.data.appDate ?? existing.appDate;
      if (nextDate > today) {
        res.status(400).json({ error: 'Cannot set entry date in the future' });
        return;
      }
      if (nextDate < existing.membership.joinDate) {
        res.status(400).json({ error: 'Cannot set entry date before your join date' });
        return;
      }

      const task = existing.membership.task;

      if (task.type === 'DSA') {
        const nextQ = parsed.data.questionNumber ?? existing.questionNumber;
        const nextDiff = parsed.data.difficulty ?? existing.difficulty;
        const nextStatus = parsed.data.status ?? existing.status;

        if (!nextQ || !nextDiff || !nextStatus) {
          res.status(400).json({ error: 'Invalid DSA entry fields' });
          return;
        }

        const updated = await prisma.$transaction(async (tx) => {
          await tx.entry.update({
            where: { id: entryId },
            data: {
              appDate: nextDate,
              questionNumber: nextQ,
              difficulty: nextDiff,
              status: nextStatus,
            },
          });

          if (existing.questionNumber && existing.questionNumber !== nextQ) {
            await recomputeQuestionPoints(
              tx,
              existing.membership.userId,
              task.id,
              existing.questionNumber,
            );
          }
          await recomputeQuestionPoints(tx, existing.membership.userId, task.id, nextQ);
          return tx.entry.findUniqueOrThrow({ where: { id: entryId } });
        });

        await reconcileClosedDayAfterEdit(existing.membershipId, existing.appDate, now());
        if (nextDate !== existing.appDate) {
          await reconcileClosedDayAfterEdit(existing.membershipId, nextDate, now());
        }

        res.json({
          entry: {
            id: updated.id,
            taskId: task.id,
            appDate: updated.appDate,
            questionNumber: updated.questionNumber,
            difficulty: updated.difficulty,
            status: updated.status,
            minutes: updated.minutes,
            pointsAwarded: updated.pointsAwarded,
          },
        });
        return;
      }

      // TIME task
      const nextMinutes =
        parsed.data.amount != null
          ? task.unit === 'HOURS'
            ? Math.round(parsed.data.amount * 60)
            : Math.round(parsed.data.amount)
          : existing.minutes;

      if (!nextMinutes || nextMinutes < 1) {
        res.status(400).json({ error: 'Time must be at least 1 minute' });
        return;
      }

      const updated = await prisma.entry.update({
        where: { id: entryId },
        data: {
          appDate: nextDate,
          minutes: nextMinutes,
        },
      });

      await reconcileClosedDayAfterEdit(existing.membershipId, existing.appDate, now());
      if (nextDate !== existing.appDate) {
        await reconcileClosedDayAfterEdit(existing.membershipId, nextDate, now());
      }

      res.json({
        entry: {
          id: updated.id,
          taskId: task.id,
          appDate: updated.appDate,
          questionNumber: null,
          difficulty: null,
          status: null,
          minutes: updated.minutes,
          pointsAwarded: 0,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const entryId = String(req.params.id);
      const existing = await prisma.entry.findUnique({
        where: { id: entryId },
        include: { membership: true },
      });

      if (!existing) {
        res.status(404).json({ error: 'Entry not found' });
        return;
      }

      if (existing.membership.userId !== req.user!.id) {
        res.status(403).json({ error: 'You can only delete your own entries' });
        return;
      }

      await prisma.$transaction(async (tx) => {
        await tx.entry.delete({ where: { id: entryId } });
        if (existing.questionNumber != null) {
          await recomputeQuestionPoints(
            tx,
            existing.membership.userId,
            existing.membership.taskId,
            existing.questionNumber,
          );
        }
      });

      await reconcileClosedDayAfterEdit(existing.membershipId, existing.appDate, now());

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
