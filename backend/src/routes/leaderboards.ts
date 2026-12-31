import { Router } from 'express';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { addDays, getAppDate, getMondayOfWeek } from '../rules/clock.js';
import { rankLeaderboard, type LeaderboardScoreInput } from '../rules/leaderboard.js';
import { getEntryValue, type TaskType } from '../rules/points.js';
import { computeDailyStreak, getCompensationRequiredAmount } from '../rules/streak.js';
import { closePendingDays } from '../services/dayCloser.js';
import {
  computeRangeTotals,
  getMonthRange,
  lockCompletedPeriods,
} from '../services/periodLocker.js';

function buildTaskLeaderboard(
  task: {
    id: string;
    name: string;
    type: TaskType;
    unit: string;
    dailyMinimum: number | null;
    memberships: {
      userId: string;
      joinDate: string;
      leaveDate: string | null;
      user: { id: string; username: string };
      entries: {
        appDate: string;
        pointsAwarded: number;
        minutes: number | null;
        count: number | null;
      }[];
      dayResults: { appDate: string; result: 'COMPLETED' | 'LEAVE' | 'COMPENSATED' | 'MISSED' }[];
      compensations: {
        missedDate: string;
        targetDate: string;
        state: 'OFFERED' | 'ACTIVE' | 'SUCCEEDED' | 'FAILED';
        streakBefore: number;
      }[];
    }[];
    periodResults: {
      id: string;
      periodType: 'WEEKLY' | 'MONTHLY';
      periodKey: string;
      totals: unknown;
      winnerIds: unknown;
      lockedAt: Date;
    }[];
  },
  currentNow: Date,
) {
  const today = getAppDate(currentNow);
  const currentMonday = getMondayOfWeek(today);
  const currentSunday = addDays(currentMonday, 6);
  const currentMonthKey = today.slice(0, 7);
  const { start: monthStart, end: monthEnd } = getMonthRange(currentMonthKey);

  const winCounts: Record<string, number> = {};
  for (const pr of task.periodResults) {
    const winnerIds = Array.isArray(pr.winnerIds) ? (pr.winnerIds as string[]) : [];
    for (const uid of winnerIds) {
      winCounts[uid] = (winCounts[uid] ?? 0) + 1;
    }
  }

  const activeMemberships = task.memberships.filter((m) => m.leaveDate === null);

  const streakByUser = new Map<string, number>();
  const todayScoreByUser = new Map<string, number>();

  for (const m of activeMemberships) {
    let todayScore = 0;
    for (const e of m.entries) {
      if (e.appDate === today) {
        todayScore += getEntryValue(task.type, e);
      }
    }
    const dailyStreak =
      task.dailyMinimum == null
        ? 0
        : (() => {
            const todayMet = todayScore >= task.dailyMinimum;
            const openComp = m.compensations.find(
              (c) => c.targetDate === today && (c.state === 'OFFERED' || c.state === 'ACTIVE'),
            );
            let missedDayDone = 0;
            if (openComp) {
              for (const e of m.entries) {
                if (e.appDate === openComp.missedDate) {
                  missedDayDone += getEntryValue(task.type, e);
                }
              }
            }
            const compTarget = getCompensationRequiredAmount(task.dailyMinimum, missedDayDone);
            const metComp = openComp ? todayScore >= compTarget : false;
            return computeDailyStreak(
              m.dayResults,
              todayMet,
              m.compensations,
              openComp
                ? { state: openComp.state, streakBefore: openComp.streakBefore, met3x: metComp }
                : null,
            );
          })();

    streakByUser.set(m.userId, dailyStreak);
    todayScoreByUser.set(m.userId, todayScore);
  }

  const weeklyTotals = computeRangeTotals(
    task.type,
    activeMemberships,
    currentMonday,
    currentSunday,
  );
  const monthlyTotals = computeRangeTotals(
    task.type,
    activeMemberships,
    monthStart,
    monthEnd,
  );

  const attachMeta = (rows: ReturnType<typeof rankLeaderboard>) =>
    rows.map((r) => ({
      ...r,
      wins: winCounts[r.userId] ?? 0,
      dailyStreak: streakByUser.get(r.userId) ?? 0,
      todayScore: todayScoreByUser.get(r.userId) ?? 0,
    }));

  const pastWinners = task.periodResults.map((pr) => {
    const totals = Array.isArray(pr.totals)
      ? (pr.totals as unknown as LeaderboardScoreInput[])
      : [];
    const winnerIds = Array.isArray(pr.winnerIds) ? (pr.winnerIds as string[]) : [];
    const winnerNames = totals
      .filter((t) => winnerIds.includes(t.userId))
      .map((t) => t.username);
    const topScore =
      winnerIds.length > 0
        ? Math.max(...totals.filter((t) => winnerIds.includes(t.userId)).map((t) => t.score))
        : 0;

    return {
      id: pr.id,
      periodType: pr.periodType,
      periodKey: pr.periodKey,
      winners: winnerNames,
      topScore,
      lockedAt: pr.lockedAt,
    };
  });

  return {
    task: {
      id: task.id,
      name: task.name,
      type: task.type,
      unit: task.unit,
    },
    currentWeekKey: currentMonday,
    currentMonthKey,
    weekly: attachMeta(rankLeaderboard(weeklyTotals)),
    monthly: attachMeta(rankLeaderboard(monthlyTotals)),
    pastWinners,
  };
}

export function createLeaderboardsRouter(now: () => Date = () => new Date()) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const currentNow = now();
      const userId = req.user!.id;

      let targetTasks = await prisma.task.findMany({
        where: {
          memberships: { some: { userId, leaveDate: null } },
        },
        select: { id: true },
        orderBy: { createdAt: 'asc' },
      });

      if (targetTasks.length === 0) {
        targetTasks = await prisma.task.findMany({
          select: { id: true },
          orderBy: { createdAt: 'asc' },
        });
      }

      for (const t of targetTasks) {
        await lockCompletedPeriods(currentNow, t.id);
        await closePendingDays(currentNow, undefined, t.id);
      }

      const taskIds = targetTasks.map((t) => t.id);
      const tasksToReturn =
        taskIds.length > 0
          ? await prisma.task.findMany({
              where: { id: { in: taskIds } },
              orderBy: { createdAt: 'asc' },
              include: {
                memberships: {
                  include: {
                    user: { select: { id: true, username: true } },
                    entries: {
                      select: { appDate: true, pointsAwarded: true, minutes: true, count: true },
                    },
                    dayResults: { orderBy: { appDate: 'asc' } },
                    compensations: { orderBy: { missedDate: 'asc' } },
                  },
                },
                periodResults: {
                  orderBy: [{ periodKey: 'desc' }, { periodType: 'asc' }],
                },
              },
            })
          : [];

      res.json({
        leaderboards: tasksToReturn.map((t) => buildTaskLeaderboard(t, currentNow)),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:taskId', async (req, res, next) => {
    try {
      const taskId = String(req.params.taskId);
      const currentNow = now();
      await Promise.all([
        lockCompletedPeriods(currentNow, taskId),
        closePendingDays(currentNow, undefined, taskId),
      ]);

      const task = await prisma.task.findUnique({
        where: { id: taskId },
        include: {
          memberships: {
            include: {
              user: { select: { id: true, username: true } },
              entries: {
                select: { appDate: true, pointsAwarded: true, minutes: true, count: true },
              },
              dayResults: { orderBy: { appDate: 'asc' } },
              compensations: { orderBy: { missedDate: 'asc' } },
            },
          },
          periodResults: {
            orderBy: [{ periodKey: 'desc' }, { periodType: 'asc' }],
          },
        },
      });

      if (!task) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }

      res.json(buildTaskLeaderboard(task, currentNow));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
