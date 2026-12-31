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
export async function closePendingDays(
  now: Date,
  userId?: string,
  taskId?: string,
): Promise<void> {
  const today = getAppDate(now);
  const yesterday = addDays(today, -1);

  const memberships = await prisma.membership.findMany({
    where: {
      ...(userId ? { userId } : {}),
      ...(taskId ? { taskId } : {}),
      OR: [{ leaveDate: null }, { leaveDate: { gte: yesterday } }],
    },
    include: {
      task: true,
      dayResults: { orderBy: { appDate: 'asc' } },
      compensations: { orderBy: { missedDate: 'asc' } },
    },
  });

  for (const m of memberships) {
    if (m.task.dailyMinimum == null) continue;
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
        const missedDayDone = totalsByDate.get(openComp.missedDate) ?? 0;
        const requiredComp = getCompensationRequiredAmount(m.task.dailyMinimum!, missedDayDone);
        if (openComp.state === 'ACTIVE' && total >= requiredComp) {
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
            dailyMinimum: m.task.dailyMinimum!,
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
 * Re-evaluate closed days and compensations from `appDate` forward up to yesterday
 * after an entry edit or deletion, following the standard daily rules.
 */
export async function reconcileClosedDayAfterEdit(
  membershipId: string,
  appDate: string,
  now: Date,
): Promise<void> {
  const today = getAppDate(now);
  if (appDate >= today) return;

  const membership = await prisma.membership.findUnique({
    where: { id: membershipId },
    select: { id: true, userId: true },
  });
  if (!membership) return;

  const affectedComps = await prisma.compensation.findMany({
    where: {
      membershipId,
      OR: [{ missedDate: { gte: appDate } }, { targetDate: { gte: appDate } }],
    },
    select: { missedDate: true },
  });

  let earliestDate = appDate;
  for (const c of affectedComps) {
    if (c.missedDate < earliestDate) {
      earliestDate = c.missedDate;
    }
  }

  await prisma.$transaction([
    prisma.compensation.deleteMany({
      where: {
        membershipId,
        missedDate: { gte: earliestDate },
      },
    }),
    prisma.dayResult.deleteMany({
      where: {
        membershipId,
        appDate: { gte: earliestDate, lt: today },
      },
    }),
  ]);

  await closePendingDays(now, membership.userId);
}
