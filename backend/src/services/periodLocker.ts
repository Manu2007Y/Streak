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
    select: {
      id: true,
      type: true,
      memberships: { select: { joinDate: true } },
      periodResults: { select: { periodType: true, periodKey: true } },
    },
  });

  for (const taskMeta of tasks) {
    if (taskMeta.memberships.length === 0) continue;

    const existingKeys = new Set(
      taskMeta.periodResults.map((pr) => `${pr.periodType}:${pr.periodKey}`),
    );

    const earliestJoin = taskMeta.memberships
      .map((m) => m.joinDate)
      .sort((a, b) => a.localeCompare(b))[0];

    const firstMonday = getMondayOfWeek(earliestJoin);

    const missingWeeks: string[] = [];
    let weekCursor = firstMonday;
    while (weekCursor <= lastCompletedMonday) {
      if (!existingKeys.has(`WEEKLY:${weekCursor}`)) {
        missingWeeks.push(weekCursor);
      }
      weekCursor = addDays(weekCursor, 7);
    }

    const missingMonths: string[] = [];
    let monthCursor = earliestJoin.slice(0, 7);
    while (monthCursor <= lastCompletedMonth) {
      if (!existingKeys.has(`MONTHLY:${monthCursor}`)) {
        missingMonths.push(monthCursor);
      }
      monthCursor = addMonths(monthCursor, 1);
    }

    if (missingWeeks.length === 0 && missingMonths.length === 0) {
      continue;
    }

    const memberships = await prisma.membership.findMany({
      where: { taskId: taskMeta.id },
      include: {
        user: { select: { id: true, username: true } },
        entries: {
          select: { appDate: true, pointsAwarded: true, minutes: true, count: true },
        },
      },
    });

    // Lock completed weeks
    for (const wk of missingWeeks) {
      const weekEnd = addDays(wk, 6);
      const totals = computeRangeTotals(taskMeta.type, memberships, wk, weekEnd);
      const winners = determineWinners(totals);

      await prisma.periodResult.upsert({
        where: {
          taskId_periodType_periodKey: {
            taskId: taskMeta.id,
            periodType: 'WEEKLY',
            periodKey: wk,
          },
        },
        update: {},
        create: {
          taskId: taskMeta.id,
          periodType: 'WEEKLY',
          periodKey: wk,
          totals: totals as unknown as object,
          winnerIds: winners.map((w) => w.userId) as unknown as object,
        },
      });
    }

    // Lock completed months
    for (const mo of missingMonths) {
      const { start, end } = getMonthRange(mo);
      const totals = computeRangeTotals(taskMeta.type, memberships, start, end);
      const winners = determineWinners(totals);

      await prisma.periodResult.upsert({
        where: {
          taskId_periodType_periodKey: {
            taskId: taskMeta.id,
            periodType: 'MONTHLY',
            periodKey: mo,
          },
        },
        update: {},
        create: {
          taskId: taskMeta.id,
          periodType: 'MONTHLY',
          periodKey: mo,
          totals: totals as unknown as object,
          winnerIds: winners.map((w) => w.userId) as unknown as object,
        },
      });
    }
  }
}

/**
 * Recalculate completed weekly/monthly PeriodResult rows that cover `appDate`
 * after a past entry is edited, created, or deleted.
 */
export async function recalculateCompletedPeriodsForDate(
  now: Date,
  taskId: string,
  appDate: string,
): Promise<void> {
  const today = getAppDate(now);
  const lastCompletedMonday = addDays(getMondayOfWeek(today), -7);
  const lastCompletedMonth = addMonths(today.slice(0, 7), -1);

  const weekKey = getMondayOfWeek(appDate);
  const monthKey = appDate.slice(0, 7);

  const needWeekly = weekKey <= lastCompletedMonday;
  const needMonthly = monthKey <= lastCompletedMonth;
  if (!needWeekly && !needMonthly) return;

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
    },
  });
  if (!task || task.memberships.length === 0) return;

  if (needWeekly) {
    const totals = computeRangeTotals(
      task.type,
      task.memberships,
      weekKey,
      addDays(weekKey, 6),
    );
    const winners = determineWinners(totals);
    await prisma.periodResult.upsert({
      where: {
        taskId_periodType_periodKey: {
          taskId,
          periodType: 'WEEKLY',
          periodKey: weekKey,
        },
      },
      update: {
        totals: totals as unknown as object,
        winnerIds: winners.map((w) => w.userId) as unknown as object,
      },
      create: {
        taskId,
        periodType: 'WEEKLY',
        periodKey: weekKey,
        totals: totals as unknown as object,
        winnerIds: winners.map((w) => w.userId) as unknown as object,
      },
    });
  }

  if (needMonthly) {
    const { start, end } = getMonthRange(monthKey);
    const totals = computeRangeTotals(task.type, task.memberships, start, end);
    const winners = determineWinners(totals);
    await prisma.periodResult.upsert({
      where: {
        taskId_periodType_periodKey: {
          taskId,
          periodType: 'MONTHLY',
          periodKey: monthKey,
        },
      },
      update: {
        totals: totals as unknown as object,
        winnerIds: winners.map((w) => w.userId) as unknown as object,
      },
      create: {
        taskId,
        periodType: 'MONTHLY',
        periodKey: monthKey,
        totals: totals as unknown as object,
        winnerIds: winners.map((w) => w.userId) as unknown as object,
      },
    });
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
