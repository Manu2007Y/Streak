import { prisma } from '../db.js';
import { addDays, getAppDate, listDatesInclusive } from '../rules/clock.js';
import { getEntryValue, type TaskType } from '../rules/points.js';
import {
  computeDailyStreak,
  countLeavesUsedInPeriod,
  downgradeClosedDay,
  evaluateClosedDay,
  getCompensationRequiredAmount,
  type CompensationRecord,
  type DayStatus,
} from '../rules/streak.js';

/** Sum points (DSA), minutes (TIME), or count (NUMBER) per appDate for a membership. */
async function getMembershipTotalsByDate(
  membershipId: string,
  taskType: TaskType,
): Promise<Map<string, number>> {
  const entries = await prisma.entry.findMany({
    where: { membershipId },
    select: { appDate: true, pointsAwarded: true, minutes: true, count: true },
  });

  const totals = new Map<string, number>();
  for (const e of entries) {
    const val = getEntryValue(taskType, e);
    totals.set(e.appDate, (totals.get(e.appDate) ?? 0) + val);
  }
  return totals;
}

/**
 * Idempotently close all unclosed days up to yesterday (`todayAppDate - 1`)
 * for all active memberships, including compensation offers and resolution.
 */
export async function closePendingDays(now: Date, userId?: string): Promise<void> {
  const today = getAppDate(now);
  const yesterday = addDays(today, -1);

  const memberships = await prisma.membership.findMany({
    where: {
      ...(userId ? { userId } : {}),
      OR: [{ leaveDate: null }, { leaveDate: { gte: yesterday } }],
    },
    include: {
      task: true,
      dayResults: { orderBy: { appDate: 'asc' } },
      compensations: { orderBy: { missedDate: 'asc' } },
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

    const compRecords: CompensationRecord[] = m.compensations.map((c) => ({
      missedDate: c.missedDate,
      targetDate: c.targetDate,
      state: c.state,
      streakBefore: c.streakBefore,
    }));

    const dates = listDatesInclusive(m.joinDate, lastDateToClose);
    const hasMissingDay = dates.some((d) => !existingByDate.has(d));
    if (!hasMissingDay) continue;

    const totalsByDate = await getMembershipTotalsByDate(m.id, m.task.type);

    for (const date of dates) {
      if (existingByDate.has(date)) continue;

      const priorResults = resultsList
        .filter((r) => r.appDate < date)
        .sort((a, b) => a.appDate.localeCompare(b.appDate));

      const currentStreak = computeDailyStreak(priorResults, false, compRecords);
      const total = totalsByDate.get(date) ?? 0;

      // Check if an open compensation targeted this closing date
      const openComp = m.compensations.find(
        (c) => c.targetDate === date && (c.state === 'OFFERED' || c.state === 'ACTIVE'),
      );

      let result: DayStatus;

      if (openComp) {
        const required3x = getCompensationRequiredAmount(m.task.dailyMinimum);
        if (openComp.state === 'ACTIVE' && total >= required3x) {
          await prisma.compensation.update({
            where: { id: openComp.id },
            data: { state: 'SUCCEEDED' },
          });
          openComp.state = 'SUCCEEDED';
          const rec = compRecords.find((r) => r.missedDate === openComp.missedDate);
          if (rec) rec.state = 'SUCCEEDED';
          result = 'COMPENSATED';
        } else {
          await prisma.compensation.update({
            where: { id: openComp.id },
            data: { state: 'FAILED' },
          });
          openComp.state = 'FAILED';
          const rec = compRecords.find((r) => r.missedDate === openComp.missedDate);
          if (rec) rec.state = 'FAILED';

          const leavesUsedInPeriod = countLeavesUsedInPeriod(
            priorResults,
            date,
            m.task.periodWeeks,
          );
          result = evaluateClosedDay({
            total,
            dailyMinimum: m.task.dailyMinimum,
            currentStreak: 0, // previous day was missed
            leavesUsedInPeriod,
            leavesPerPeriod: m.task.leavesPerPeriod,
          });
        }
      } else {
        const leavesUsedInPeriod = countLeavesUsedInPeriod(
          priorResults,
          date,
          m.task.periodWeeks,
        );
        result = evaluateClosedDay({
          total,
          dailyMinimum: m.task.dailyMinimum,
          currentStreak,
          leavesUsedInPeriod,
          leavesPerPeriod: m.task.leavesPerPeriod,
        });

        // Offer compensation when a day is MISSED, no leave was left, and streakBefore > 0
        if (result === 'MISSED' && currentStreak > 0) {
          const targetDate = addDays(date, 1);
          const createdComp = await prisma.compensation.upsert({
            where: {
              membershipId_missedDate: {
                membershipId: m.id,
                missedDate: date,
              },
            },
            update: {},
            create: {
              membershipId: m.id,
              missedDate: date,
              targetDate,
              state: 'OFFERED',
              streakBefore: currentStreak,
            },
          });
          m.compensations.push(createdComp);
          compRecords.push({
            missedDate: createdComp.missedDate,
            targetDate: createdComp.targetDate,
            state: createdComp.state,
            streakBefore: createdComp.streakBefore,
          });
        }
      }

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
