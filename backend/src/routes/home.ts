import { Router } from 'express';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { addDays, getAppDate, getMondayOfWeek, getNextResetAt } from '../rules/clock.js';
import { getEntryValue } from '../rules/points.js';
import {
  computeDailyStreak,
  countLeavesUsedInPeriod,
  getCompensationRequiredAmount,
} from '../rules/streak.js';
import { computeWeeklyStreak, isWeeklyTargetMet } from '../rules/weekly.js';
import { closePendingDays } from '../services/dayCloser.js';

const WEEK_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

export function createHomeRouter(now: () => Date = () => new Date()) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const currentNow = now();
      const userId = req.user!.id;
      await closePendingDays(currentNow, userId);
      const todayAppDate = getAppDate(currentNow);
      const nextResetAt = getNextResetAt(currentNow).toISOString();
      const mondayDate = getMondayOfWeek(todayAppDate);

      const memberships = await prisma.membership.findMany({
        where: { userId, leaveDate: null },
        include: {
          task: true,
          dayResults: { orderBy: { appDate: 'asc' } },
          compensations: { orderBy: { missedDate: 'asc' } },
          entries: {
            orderBy: { createdAt: 'desc' },
          },
        },
        orderBy: { createdAt: 'asc' },
      });

      const taskCards = memberships.map((m) => {
        const task = m.task;
        const todayEntries = m.entries.filter((e) => e.appDate === todayAppDate);
        const todayProgress = todayEntries.reduce(
          (sum, e) => sum + getEntryValue(task.type, e),
          0,
        );
        const todayMet = todayProgress >= task.dailyMinimum;

        const openComp = m.compensations.find(
          (c) =>
            c.targetDate === todayAppDate &&
            (c.state === 'OFFERED' || c.state === 'ACTIVE'),
        );
        const missedDayDone = openComp
          ? m.entries
              .filter((e) => e.appDate === openComp.missedDate)
              .reduce((sum, e) => sum + getEntryValue(task.type, e), 0)
          : 0;
        const compTarget = getCompensationRequiredAmount(task.dailyMinimum, missedDayDone);
        const met3x = openComp ? todayProgress >= compTarget : false;

        const dailyStreak = computeDailyStreak(
          m.dayResults,
          todayMet,
          m.compensations,
          openComp
            ? {
                state: openComp.state,
                streakBefore: openComp.streakBefore,
                met3x,
              }
            : null,
        );
        const leavesUsed = countLeavesUsedInPeriod(
          m.dayResults,
          todayAppDate,
          task.periodWeeks,
        );
        const leavesLeft = Math.max(0, task.leavesPerPeriod - leavesUsed);

        const resultByDate = new Map(m.dayResults.map((dr) => [dr.appDate, dr.result]));
        const weekDays = WEEK_LABELS.map((label, idx) => {
          const d = addDays(mondayDate, idx);
          if (d < m.joinDate || d > todayAppDate) {
            return { label, state: 'upcoming' as const };
          }
          if (d === todayAppDate) {
            return { label, state: todayMet ? ('done' as const) : ('upcoming' as const) };
          }
          const r = resultByDate.get(d);
          if (r === 'COMPLETED') return { label, state: 'done' as const };
          if (r === 'COMPENSATED') return { label, state: 'compensated' as const };
          if (r === 'LEAVE') return { label, state: 'leave' as const };
          if (r === 'MISSED') return { label, state: 'missed' as const };
          return { label, state: 'upcoming' as const };
        });

        const weekSunday = addDays(mondayDate, 6);
        const currentWeekEntries = m.entries.filter(
          (e) => e.appDate >= mondayDate && e.appDate <= weekSunday,
        );
        const weeklyTargetMet = isWeeklyTargetMet({
          taskType: task.type,
          weeklyTarget: task.weeklyTarget,
          weekEntries: currentWeekEntries,
        });
        const weeklyStreak = computeWeeklyStreak({
          joinDate: m.joinDate,
          todayAppDate,
          dayResults: m.dayResults,
          compensations: m.compensations,
          entries: m.entries,
          taskType: task.type,
          weeklyTarget: task.weeklyTarget,
        });

        return {
          id: task.id,
          name: task.name,
          type: task.type,
          unit: task.unit,
          dailyMinimum: task.dailyMinimum,
          weeklyTarget: task.weeklyTarget,
          leavesPerPeriod: task.leavesPerPeriod,
          periodWeeks: task.periodWeeks,
          joinDate: m.joinDate,
          todayProgress,
          todayMet,
          dailyStreak,
          weeklyStreak,
          weeklyTargetMet,
          leavesLeft,
          compensation: openComp
            ? {
                state: openComp.state,
                streakBefore: openComp.streakBefore,
                targetAmount: compTarget,
                missedDate: openComp.missedDate,
              }
            : null,
          weekDays,
          todayEntries: todayEntries.map((e) => ({
            id: e.id,
            taskId: task.id,
            appDate: e.appDate,
            questionNumber: e.questionNumber,
            difficulty: e.difficulty,
            status: e.status,
            notes: e.notes,
            imageData: e.imageData,
            minutes: e.minutes,
            count: e.count,
            pointsAwarded: e.pointsAwarded,
          })),
        };
      });

      // Build combined 30-day heatmap across active memberships
      const heatmapStart = addDays(todayAppDate, -29);
      const heatmap = Array.from({ length: 30 }, (_, idx) => {
        const d = addDays(heatmapStart, idx);
        let doneCount = 0;
        let leaveCount = 0;
        let missedCount = 0;

        for (const m of memberships) {
          if (d < m.joinDate) continue;
          if (d === todayAppDate) {
            const total = m.entries
              .filter((e) => e.appDate === todayAppDate)
              .reduce((s, e) => s + getEntryValue(m.task.type, e), 0);
            if (total >= m.task.dailyMinimum) doneCount += 1;
          } else {
            const dr = m.dayResults.find((r) => r.appDate === d);
            if (dr?.result === 'COMPLETED' || dr?.result === 'COMPENSATED') doneCount += 1;
            else if (dr?.result === 'LEAVE') leaveCount += 1;
            else if (dr?.result === 'MISSED') missedCount += 1;
          }
        }

        let status: 'level1' | 'level2' | 'level3' | 'leave' | 'missed' | 'empty' = 'empty';
        if (doneCount >= 3) status = 'level3';
        else if (doneCount === 2) status = 'level2';
        else if (doneCount === 1) status = 'level1';
        else if (missedCount > 0) status = 'missed';
        else if (leaveCount > 0) status = 'leave';

        return { date: d, status };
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
        todayAppDate,
        nextResetAt,
        tasks: taskCards,
        heatmap,
        scoredQuestionsByTask,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
