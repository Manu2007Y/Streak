import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { getAppDate } from '../rules/clock.js';
import { calculateDsaPoints } from '../rules/points.js';
import { reconcileClosedDayAfterEdit } from '../services/dayCloser.js';
import { recalculateCompletedPeriodsForDate } from '../services/periodLocker.js';

async function syncAfterPastEdit(
  membershipId: string,
  taskId: string,
  dates: string[],
  currentNow: Date,
): Promise<void> {
  const uniqueDates = Array.from(new Set(dates)).sort();
  if (uniqueDates.length > 0) {
    await reconcileClosedDayAfterEdit(membershipId, uniqueDates[0], currentNow);
  }
  for (const d of uniqueDates) {
    await recalculateCompletedPeriodsForDate(currentNow, taskId, d);
  }
}

const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const imageDataSchema = z
  .string()
  .max(2_500_000, 'Image is too large (max ~1.8 MB)')
  .refine((v) => v.startsWith('data:image/'), 'Invalid image format')
  .nullable()
  .optional();

const notesSchema = z.string().trim().max(2000, 'Notes must be at most 2000 characters').nullable().optional();

const createEntrySchema = z.object({
  taskId: z.string().min(1),
  appDate: dateStringSchema.optional(),
  questionNumber: z.number().int().positive().max(100000).optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
  status: z.enum(['OPTIMAL', 'SOLVED']).optional(),
  notes: notesSchema,
  imageData: imageDataSchema,
  amount: z.number().positive().max(100000).optional(),
  hours: z.number().int().min(0).max(24).optional(),
  minutes: z.number().int().min(0).max(1440).optional(),
});

const updateEntrySchema = z.object({
  appDate: dateStringSchema.optional(),
  questionNumber: z.number().int().positive().max(100000).optional(),
  difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
  status: z.enum(['OPTIMAL', 'SOLVED']).optional(),
  notes: notesSchema,
  imageData: imageDataSchema,
  amount: z.number().positive().max(100000).optional(),
  hours: z.number().int().min(0).max(24).optional(),
  minutes: z.number().int().min(0).max(1440).optional(),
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
          notes: e.notes,
          imageData: e.imageData,
          minutes: e.minutes,
          count: e.count,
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

      if (targetDate < today) {
        res.status(400).json({ error: 'You can only log new entries for today' });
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
              notes: data.notes ?? null,
              imageData: data.imageData ?? null,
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
            notes: created.notes,
            imageData: created.imageData,
            minutes: created.minutes,
            count: created.count,
            pointsAwarded: created.pointsAwarded,
          },
        });
        return;
      }

      if (task.type === 'NUMBER') {
        if (data.amount == null || data.amount <= 0) {
          res.status(400).json({ error: 'Number amount is required' });
          return;
        }
        const count = Math.round(data.amount);
        if (count < 1) {
          res.status(400).json({ error: 'Amount must be at least 1' });
          return;
        }

        const created = await prisma.entry.create({
          data: {
            membershipId: membership.id,
            appDate: targetDate,
            count,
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
            notes: null,
            imageData: null,
            minutes: null,
            count: created.count,
            pointsAwarded: 0,
          },
        });
        return;
      }

      // TIME task
      let minutes: number;
      if (data.hours != null || data.minutes != null) {
        minutes = (data.hours ?? 0) * 60 + (data.minutes ?? 0);
      } else if (data.amount != null && data.amount > 0) {
        minutes = task.unit === 'HOURS' ? Math.round(data.amount * 60) : Math.round(data.amount);
      } else {
        res.status(400).json({ error: 'Time amount is required' });
        return;
      }

      if (minutes < 1 || minutes > 1440) {
        res.status(400).json({ error: 'Time must be between 1 minute and 24 hours' });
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
          notes: null,
          imageData: null,
          minutes: created.minutes,
          count: null,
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
              ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
              ...(parsed.data.imageData !== undefined ? { imageData: parsed.data.imageData } : {}),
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

        await syncAfterPastEdit(
          existing.membershipId,
          task.id,
          [existing.appDate, nextDate],
          now(),
        );

        res.json({
          entry: {
            id: updated.id,
            taskId: task.id,
            appDate: updated.appDate,
            questionNumber: updated.questionNumber,
            difficulty: updated.difficulty,
            status: updated.status,
            notes: updated.notes,
            imageData: updated.imageData,
            minutes: updated.minutes,
            count: updated.count,
            pointsAwarded: updated.pointsAwarded,
          },
        });
        return;
      }

      if (task.type === 'NUMBER') {
        const nextCount =
          parsed.data.amount != null ? Math.round(parsed.data.amount) : existing.count;

        if (!nextCount || nextCount < 1) {
          res.status(400).json({ error: 'Amount must be at least 1' });
          return;
        }

        const updated = await prisma.entry.update({
          where: { id: entryId },
          data: {
            appDate: nextDate,
            count: nextCount,
          },
        });

        await syncAfterPastEdit(
          existing.membershipId,
          task.id,
          [existing.appDate, nextDate],
          now(),
        );

        res.json({
          entry: {
            id: updated.id,
            taskId: task.id,
            appDate: updated.appDate,
            questionNumber: null,
            difficulty: null,
            status: null,
            notes: null,
            imageData: null,
            minutes: null,
            count: updated.count,
            pointsAwarded: 0,
          },
        });
        return;
      }

      // TIME task
      let nextMinutes = existing.minutes;
      if (parsed.data.hours != null || parsed.data.minutes != null) {
        nextMinutes = (parsed.data.hours ?? 0) * 60 + (parsed.data.minutes ?? 0);
      } else if (parsed.data.amount != null) {
        nextMinutes =
          task.unit === 'HOURS'
            ? Math.round(parsed.data.amount * 60)
            : Math.round(parsed.data.amount);
      }

      if (!nextMinutes || nextMinutes < 1 || nextMinutes > 1440) {
        res.status(400).json({ error: 'Time must be between 1 minute and 24 hours' });
        return;
      }

      const updated = await prisma.entry.update({
        where: { id: entryId },
        data: {
          appDate: nextDate,
          minutes: nextMinutes,
        },
      });

      await syncAfterPastEdit(
        existing.membershipId,
        task.id,
        [existing.appDate, nextDate],
        now(),
      );

      res.json({
        entry: {
          id: updated.id,
          taskId: task.id,
          appDate: updated.appDate,
          questionNumber: null,
          difficulty: null,
          status: null,
          notes: null,
          imageData: null,
          minutes: updated.minutes,
          count: null,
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

      await syncAfterPastEdit(
        existing.membershipId,
        existing.membership.taskId,
        [existing.appDate],
        now(),
      );

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
