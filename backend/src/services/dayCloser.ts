import { prisma } from '../db.js';
import { addDays, getAppDate, listDatesInclusive } from '../rules/clock.js';
import {
  computeDailyStreak,
  countLeavesUsedInPeriod,
  downgradeClosedDay,
  evaluateClosedDay,
  type DayStatus,
} from '../rules/streak.js';

/** Sum points (DSA) or minutes (TIME) per appDate for a membership. */
async function getMembershipTotalsByDate(
  membershipId: string,
  taskType: 'DSA' | 'TIME',
): Promise<Map<string, number>> {
  const entries = await prisma.entry.findMany({
    where: { membershipId },
    select: { appDate: true, pointsAwarded: true, minutes: true },
  });

  const totals = new Map<string, number>();
  for (const e of entries) {
    const val = taskType === 'DSA' ? e.pointsAwarded : (e.minutes ?? 0);
    totals.set(e.appDate, (totals.get(e.appDate) ?? 0) + val);
  }
  return totals;
}

/**
 * Idempotently close all unclosed days up to yesterday (`todayAppDate - 1`)
 * for all active memberships. Running this twice changes nothing.
 */
export async function closePendingDays(now: Date): Promise<void> {
  const today = getAppDate(now);
  const yesterday = addDays(today, -1);

  const memberships = await prisma.membership.findMany({
    where: {
      OR: [{ leaveDate: null }, { leaveDate: { gte: yesterday } }],
    },
    include: {
      task: true,
      dayResults: { orderBy: { appDate: 'asc' } },
    },
  });

  for (const m of memberships) {
    const lastDateToClose =
      m.leaveDate && m.leaveDate < yesterday ? m.leaveDate : yesterday;

    if (m.joinDate > lastDateToClose) continue;

    const existingByDate = new Map<string, DayStatus>();
    const resultsList: { appDate: string; result: DayStatus }[] = [];
    for (const dr of m.dayResults) {
      existingByDate.set(dr.appDate, dr.result);
      resultsList.push({ appDate: dr.appDate, result: dr.result });
    }

    const dates = listDatesInclusive(m.joinDate, lastDateToClose);
    const missingDates = dates.filter((d) => !existingByDate.has(d));
    if (missingDates.length === 0) continue;

    const totalsByDate = await getMembershipTotalsByDate(m.id, m.task.type);

    for (const date of dates) {
      if (existingByDate.has(date)) continue;

      const priorResults = resultsList
        .filter((r) => r.appDate < date)
        .sort((a, b) => a.appDate.localeCompare(b.appDate));

      const currentStreak = computeDailyStreak(priorResults, false);
      const leavesUsedInPeriod = countLeavesUsedInPeriod(
        priorResults,
        date,
        m.task.periodWeeks,
      );
      const total = totalsByDate.get(date) ?? 0;

      const result = evaluateClosedDay({
        total,
        dailyMinimum: m.task.dailyMinimum,
        currentStreak,
        leavesUsedInPeriod,
        leavesPerPeriod: m.task.leavesPerPeriod,
      });

      await prisma.dayResult.upsert({
        where: {
          membershipId_appDate: {
            membershipId: m.id,
            appDate: date,
          },
        },
        update: {},
        create: {
          membershipId: m.id,
          appDate: date,
          result,
        },
      });

      existingByDate.set(date, result);
      resultsList.push({ appDate: date, result });
    }
  }
}

/**
 * Reconcile an already-closed day after an entry edit or deletion.
 * If a COMPLETED day drops below dailyMinimum, downgrade to LEAVE (if available) or MISSED.
 */
export async function reconcileClosedDayAfterEdit(
  membershipId: string,
  appDate: string,
  now: Date,
): Promise<void> {
  const today = getAppDate(now);
  if (appDate >= today) return;

  const existing = await prisma.dayResult.findUnique({
    where: { membershipId_appDate: { membershipId, appDate } },
    include: {
      membership: {
        include: {
          task: true,
          dayResults: { orderBy: { appDate: 'asc' } },
        },
      },
    },
  });

  if (!existing || existing.result !== 'COMPLETED') return;

  const m = existing.membership;
  const totalsByDate = await getMembershipTotalsByDate(m.id, m.task.type);
  const newTotal = totalsByDate.get(appDate) ?? 0;

  if (newTotal >= m.task.dailyMinimum) return;

  const leavesUsedInPeriod = countLeavesUsedInPeriod(
    m.dayResults,
    appDate,
    m.task.periodWeeks,
    appDate,
  );

  const downgraded = downgradeClosedDay({
    currentResult: existing.result,
    newTotal,
    dailyMinimum: m.task.dailyMinimum,
    leavesUsedInPeriod,
    leavesPerPeriod: m.task.leavesPerPeriod,
  });

  if (downgraded !== existing.result) {
    await prisma.dayResult.update({
      where: { id: existing.id },
      data: { result: downgraded },
    });
  }
}
