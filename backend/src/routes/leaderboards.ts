import { Router } from 'express';
import { prisma } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import { addDays, getAppDate, getMondayOfWeek } from '../rules/clock.js';
import { rankLeaderboard, type LeaderboardScoreInput } from '../rules/leaderboard.js';
import {
  computeRangeTotals,
  getMonthRange,
  lockCompletedPeriods,
} from '../services/periodLocker.js';

export function createLeaderboardsRouter(now: () => Date = () => new Date()) {
  const router = Router();
  router.use(requireAuth);

  router.get('/:taskId', async (req, res, next) => {
    try {
      const taskId = String(req.params.taskId);
      const currentNow = now();
      await lockCompletedPeriods(currentNow, taskId);

      const task = await prisma.task.findUnique({
        where: { id: taskId },
        include: {
          memberships: {
            include: {
              user: { select: { id: true, username: true } },
              entries: {
                select: { appDate: true, pointsAwarded: true, minutes: true, count: true },
              },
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

      const attachWins = (rows: ReturnType<typeof rankLeaderboard>) =>
        rows.map((r) => ({
          ...r,
          wins: winCounts[r.userId] ?? 0,
        }));

      const pastWinners = task.periodResults.map((pr) => {
        const totals = Array.isArray(pr.totals) ? (pr.totals as unknown as LeaderboardScoreInput[]) : [];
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

      res.json({
        task: {
          id: task.id,
          name: task.name,
          type: task.type,
          unit: task.unit,
        },
        currentWeekKey: currentMonday,
        currentMonthKey,
        weekly: attachWins(rankLeaderboard(weeklyTotals)),
        monthly: attachWins(rankLeaderboard(monthlyTotals)),
        pastWinners,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
