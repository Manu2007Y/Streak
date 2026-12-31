import { Router } from 'express';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { addDays, getAppDate, getMondayOfWeek, getNextResetAt } from '../rules/clock.js';
import { getEntryValue } from '../rules/points.js';
import {
  computeBestDailyStreak,
  computeDailyStreak,
  countLeavesUsedInPeriod,
  getCompensationRequiredAmount,
} from '../rules/streak.js';
import {
  computeWeeklyStreak,
  getWeeklyProgress,
  isWeeklyTargetMet,
} from '../rules/weekly.js';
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
            select: {
              id: true,
              appDate: true,
              questionNumber: true,
              difficulty: true,
              status: true,
              notes: true,
              minutes: true,
              count: true,
              pointsAwarded: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      });

      const taskCards = memberships.map((m) => {
        const task = m.task;
        const hasDailyTarget = task.dailyMinimum != null;
        const todayEntries = m.entries.filter((e) => e.appDate === todayAppDate);
        const todayProgress = todayEntries.reduce(
          (sum, e) => sum + getEntryValue(task.type, e),
          0,
        );
        const todayMet = hasDailyTarget ? todayProgress >= task.dailyMinimum! : false;

        const openComp = hasDailyTarget
          ? m.compensations.find(
              (c) =>
                c.targetDate === todayAppDate &&
                (c.state === 'OFFERED' || c.state === 'ACTIVE'),
            )
          : undefined;
        const missedDayDone = openComp
          ? m.entries
              .filter((e) => e.appDate === openComp.missedDate)
              .reduce((sum, e) => sum + getEntryValue(task.type, e), 0)
          : 0;
        const compTarget = hasDailyTarget
          ? getCompensationRequiredAmount(task.dailyMinimum!, missedDayDone)
          : 0;
        const met3x = openComp ? todayProgress >= compTarget : false;

        const dailyStreak = hasDailyTarget
          ? computeDailyStreak(
              m.dayResults,
              todayMet,
              m.compensations,
              openComp
                ? {
                    state: openComp.state as 'OFFERED' | 'ACTIVE',
                    streakBefore: openComp.streakBefore,
                    met3x,
                  }
                : null,
            )
          : 0;
        const bestDailyStreak = hasDailyTarget
          ? computeBestDailyStreak(
              m.dayResults,
              todayMet,
              m.compensations,
              openComp
                ? {
                    state: openComp.state as 'OFFERED' | 'ACTIVE',
                    streakBefore: openComp.streakBefore,
                    met3x,
                  }
                : null,
            )
          : 0;
        const leavesUsed = hasDailyTarget
          ? countLeavesUsedInPeriod(m.dayResults, todayAppDate, task.periodWeeks)
          : 0;
        const leavesLeft = hasDailyTarget
          ? Math.max(0, task.leavesPerPeriod - leavesUsed)
          : 0;

        const resultByDate = new Map(m.dayResults.map((dr) => [dr.appDate, dr.result]));
        const entryLoggedDates = new Set(
          m.entries
            .filter((e) => getEntryValue(task.type, e) > 0)
            .map((e) => e.appDate),
        );
        const weekDays = WEEK_LABELS.map((label, idx) => {
          const d = addDays(mondayDate, idx);
          if (d < m.joinDate || d > todayAppDate) {
            return { label, state: 'upcoming' as const };
          }
          if (!hasDailyTarget) {
            return {
              label,
              state: entryLoggedDates.has(d) ? ('done' as const) : ('upcoming' as const),
            };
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
        const weeklyProgress = getWeeklyProgress({
          taskType: task.type,
          weeklyTargetType: task.weeklyTargetType,
          weekEntries: currentWeekEntries,
        });
        const weeklyTargetMet = isWeeklyTargetMet({
          taskType: task.type,
          weeklyTarget: task.weeklyTarget,
          weeklyTargetType: task.weeklyTargetType,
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
          weeklyTargetType: task.weeklyTargetType,
          hasDailyTarget,
          weeklyRequiresDaily: task.weeklyRequiresDaily,
        });

        return {
          id: task.id,
          name: task.name,
          type: task.type,
          unit: task.unit,
          dailyMinimum: task.dailyMinimum,
          weeklyTarget: task.weeklyTarget,
          weeklyTargetType: task.weeklyTargetType,
          weeklyRequiresDaily: task.weeklyRequiresDaily,
          weeklyProgress,
          leavesPerPeriod: task.leavesPerPeriod,
          periodWeeks: task.periodWeeks,
          joinDate: m.joinDate,
          todayProgress,
          todayMet,
          dailyStreak,
          bestDailyStreak,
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
            imageData: null,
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
            if (m.task.dailyMinimum != null ? total >= m.task.dailyMinimum : total > 0) {
              doneCount += 1;
            }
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

      const joinedTaskIds = memberships.map((m) => m.taskId);

      const [scoredEntries, feedEntries] = await Promise.all([
        prisma.entry.findMany({
          where: {
            pointsAwarded: { gt: 0 },
            questionNumber: { not: null },
            membership: { userId },
          },
          select: {
            questionNumber: true,
            membership: { select: { taskId: true } },
          },
        }),
        joinedTaskIds.length > 0
          ? prisma.entry.findMany({
              where: {
                appDate: todayAppDate,
                membership: {
                  taskId: { in: joinedTaskIds },
                  leaveDate: null,
                },
              },
              orderBy: { createdAt: 'desc' },
              take: 12,
              select: {
                id: true,
                questionNumber: true,
                difficulty: true,
                status: true,
                pointsAwarded: true,
                minutes: true,
                count: true,
                notes: true,
                createdAt: true,
                membership: {
                  select: {
                    user: { select: { id: true, username: true } },
                    task: { select: { id: true, name: true, type: true, unit: true } },
                  },
                },
              },
            })
          : Promise.resolve([]),
      ]);

      const scoredQuestionsByTask: Record<string, number[]> = {};
      for (const se of scoredEntries) {
        if (se.questionNumber == null) continue;
        const tid = se.membership.taskId;
        if (!scoredQuestionsByTask[tid]) scoredQuestionsByTask[tid] = [];
        if (!scoredQuestionsByTask[tid].includes(se.questionNumber)) {
          scoredQuestionsByTask[tid].push(se.questionNumber);
        }
      }

      const friendsFeed = feedEntries.map((fe) => ({
        id: fe.id,
        userId: fe.membership.user.id,
        username: fe.membership.user.username,
        taskId: fe.membership.task.id,
        taskName: fe.membership.task.name,
        taskType: fe.membership.task.type,
        taskUnit: fe.membership.task.unit,
        questionNumber: fe.questionNumber,
        difficulty: fe.difficulty,
        status: fe.status,
        pointsAwarded: fe.pointsAwarded,
        minutes: fe.minutes,
        count: fe.count,
        hasNotes: Boolean(fe.notes),
        createdAt: fe.createdAt.toISOString(),
      }));

      res.json({
        todayAppDate,
        nextResetAt,
        tasks: taskCards,
        heatmap,
        scoredQuestionsByTask,
        friendsFeed,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
