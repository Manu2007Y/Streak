import { prisma } from '../db.js';
import { addDays, getAppDate, getMondayOfWeek } from '../rules/clock.js';
import { determineWinners, type LeaderboardScoreInput } from '../rules/leaderboard.js';
import { getEntryValue, type TaskType } from '../rules/points.js';

export function getMonthRange(monthKey: string): { start: string; end: string } {
  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, '0');
  const dd = String(lastDay).padStart(2, '0');
  return {
    start: `${y}-${mm}-01`,
    end: `${y}-${mm}-${dd}`,
  };
}

export function addMonths(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  const yy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${yy}-${mm}`;
}

/**
 * Lock any completed weekly or monthly periods that do not have a PeriodResult row yet.
 * Locked results are never recalculated here (only admin can override).
 */
export async function lockCompletedPeriods(now: Date, taskIdFilter?: string): Promise<void> {
  const today = getAppDate(now);
  const currentMonday = getMondayOfWeek(today);
  const lastCompletedMonday = addDays(currentMonday, -7);

  const currentMonth = today.slice(0, 7);
  const lastCompletedMonth = addMonths(currentMonth, -1);

  const tasks = await prisma.task.findMany({
    where: taskIdFilter ? { id: taskIdFilter } : undefined,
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
        select: { periodType: true, periodKey: true },
      },
    },
  });

  for (const task of tasks) {
    if (task.memberships.length === 0) continue;

    const existingKeys = new Set(
      task.periodResults.map((pr) => `${pr.periodType}:${pr.periodKey}`),
    );

    const earliestJoin = task.memberships
      .map((m) => m.joinDate)
      .sort((a, b) => a.localeCompare(b))[0];

    const firstMonday = getMondayOfWeek(earliestJoin);

    // Lock completed weeks
    let weekCursor = firstMonday;
    while (weekCursor <= lastCompletedMonday) {
      const key = `WEEKLY:${weekCursor}`;
      if (!existingKeys.has(key)) {
        const weekEnd = addDays(weekCursor, 6);
        const totals = computeRangeTotals(task.type, task.memberships, weekCursor, weekEnd);
        const winners = determineWinners(totals);

        await prisma.periodResult.upsert({
          where: {
            taskId_periodType_periodKey: {
              taskId: task.id,
              periodType: 'WEEKLY',
              periodKey: weekCursor,
            },
          },
          update: {},
          create: {
            taskId: task.id,
            periodType: 'WEEKLY',
            periodKey: weekCursor,
            totals: totals as unknown as object,
            winnerIds: winners.map((w) => w.userId) as unknown as object,
          },
        });
      }
      weekCursor = addDays(weekCursor, 7);
    }

    // Lock completed months
    let monthCursor = earliestJoin.slice(0, 7);
    while (monthCursor <= lastCompletedMonth) {
      const key = `MONTHLY:${monthCursor}`;
      if (!existingKeys.has(key)) {
        const { start, end } = getMonthRange(monthCursor);
        const totals = computeRangeTotals(task.type, task.memberships, start, end);
        const winners = determineWinners(totals);

        await prisma.periodResult.upsert({
          where: {
            taskId_periodType_periodKey: {
              taskId: task.id,
              periodType: 'MONTHLY',
              periodKey: monthCursor,
            },
          },
          update: {},
          create: {
            taskId: task.id,
            periodType: 'MONTHLY',
            periodKey: monthCursor,
            totals: totals as unknown as object,
            winnerIds: winners.map((w) => w.userId) as unknown as object,
          },
        });
      }
      monthCursor = addMonths(monthCursor, 1);
    }
  }
}

export function computeRangeTotals(
  taskType: TaskType,
  memberships: {
    userId: string;
    joinDate: string;
    leaveDate: string | null;
    user: { id: string; username: string };
    entries: { appDate: string; pointsAwarded: number; minutes: number | null; count: number | null }[];
  }[],
  rangeStart: string,
  rangeEnd: string,
): LeaderboardScoreInput[] {
  const byUser = new Map<string, LeaderboardScoreInput>();

  for (const m of memberships) {
    const activeInRange =
      m.joinDate <= rangeEnd && (m.leaveDate === null || m.leaveDate >= rangeStart);
    if (!activeInRange) continue;

    let sum = 0;
    for (const e of m.entries) {
      if (e.appDate >= rangeStart && e.appDate <= rangeEnd) {
        sum += getEntryValue(taskType, e);
      }
    }

    const existing = byUser.get(m.userId);
    if (existing) {
      existing.score += sum;
    } else {
      byUser.set(m.userId, {
        userId: m.userId,
        username: m.user.username,
        score: sum,
      });
    }
  }

  return Array.from(byUser.values());
}
