export type DayStatus = 'COMPLETED' | 'LEAVE' | 'COMPENSATED' | 'MISSED';
export type CompensationState = 'OFFERED' | 'ACTIVE' | 'SUCCEEDED' | 'FAILED';

export interface CompensationRecord {
  missedDate: string;
  targetDate: string;
  state: CompensationState;
  streakBefore: number;
}

const MONDAY_EPOCH_MS = Date.parse('1970-01-05T00:00:00.000Z');
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Return the 0-based leave period index for `appDate`, where periods are `periodWeeks` long
 * and always start on Monday. Unused leaves do not carry over across periods.
 */
export function getLeavePeriodIndex(appDate: string, periodWeeks: number): number {
  const daysSinceMondayEpoch = Math.floor(
    (Date.parse(`${appDate}T00:00:00.000Z`) - MONDAY_EPOCH_MS) / MS_PER_DAY,
  );
  const periodDays = Math.max(1, periodWeeks) * 7;
  return Math.floor(daysSinceMondayEpoch / periodDays);
}

/** Compensation requires 2x the remaining uncompleted work from the missed day + 1x for today. */
export function getCompensationRequiredAmount(
  dailyMinimum: number,
  missedDayDone = 0,
): number {
  const remaining = Math.max(0, dailyMinimum - Math.max(0, missedDayDone));
  return remaining * 2 + dailyMinimum;
}

export interface EvaluateDayInput {
  total: number;
  dailyMinimum: number;
  currentStreak: number;
  leavesUsedInPeriod: number;
  leavesPerPeriod: number;
}

/**
 * Evaluate a newly closed day:
 * - Meeting dailyMinimum -> COMPLETED
 * - Otherwise, if streak > 0 and leaves remain in this period -> LEAVE
 * - Otherwise -> MISSED
 */
export function evaluateClosedDay(input: EvaluateDayInput): 'COMPLETED' | 'LEAVE' | 'MISSED' {
  if (input.total >= input.dailyMinimum) {
    return 'COMPLETED';
  }
  if (input.currentStreak > 0 && input.leavesUsedInPeriod < input.leavesPerPeriod) {
    return 'LEAVE';
  }
  return 'MISSED';
}

export interface DowngradeDayInput {
  currentResult: DayStatus;
  newTotal: number;
  dailyMinimum: number;
  leavesUsedInPeriod: number;
  leavesPerPeriod: number;
}

/**
 * Re-evaluate an already-closed day after an entry edit or delete.
 * Late entries never repair a missed/leave day.
 * Only a COMPLETED day that drops below dailyMinimum is downgraded (to LEAVE if available, else MISSED).
 */
export function downgradeClosedDay(input: DowngradeDayInput): DayStatus {
  if (input.currentResult !== 'COMPLETED') {
    return input.currentResult;
  }
  if (input.newTotal >= input.dailyMinimum) {
    return 'COMPLETED';
  }
  if (input.leavesUsedInPeriod < input.leavesPerPeriod) {
    return 'LEAVE';
  }
  return 'MISSED';
}

/**
 * Compute current daily streak from chronologically ordered closed day results
 * plus whether today's open day has already met the daily minimum (or active 3x compensation).
 */
export function computeDailyStreak(
  orderedResults: { appDate: string; result: DayStatus }[],
  todayCompleted: boolean,
  compensations: CompensationRecord[] = [],
  todayOpenComp?: { state: CompensationState; streakBefore: number; met3x: boolean } | null,
): number {
  const succeededByTarget = new Map<string, CompensationRecord>();
  for (const c of compensations) {
    if (c.state === 'SUCCEEDED') {
      succeededByTarget.set(c.targetDate, c);
    }
  }

  let streak = 0;
  for (const row of orderedResults) {
    if (row.result === 'COMPLETED') {
      streak += 1;
    } else if (row.result === 'COMPENSATED') {
      const comp = succeededByTarget.get(row.appDate);
      streak = comp ? comp.streakBefore + 2 : streak + 2;
    } else if (row.result === 'LEAVE') {
      // Leave keeps the streak without adding to it
    } else {
      streak = 0;
    }
  }

  if (todayOpenComp) {
    if (todayOpenComp.state === 'ACTIVE' && todayOpenComp.met3x) {
      return todayOpenComp.streakBefore + 2;
    }
    return 0;
  }

  return todayCompleted ? streak + 1 : streak;
}

/** Count how many LEAVE days were used in the same Monday-aligned period as `targetDate`. */
export function countLeavesUsedInPeriod(
  results: { appDate: string; result: DayStatus }[],
  targetDate: string,
  periodWeeks: number,
  excludeDate?: string,
): number {
  const targetPeriod = getLeavePeriodIndex(targetDate, periodWeeks);
  let count = 0;
  for (const row of results) {
    if (excludeDate && row.appDate === excludeDate) continue;
    if (row.result === 'LEAVE' && getLeavePeriodIndex(row.appDate, periodWeeks) === targetPeriod) {
      count += 1;
    }
  }
  return count;
}

/**
 * Compute the all-time best daily streak across closed DayResults and today's progress.
 */
export function computeBestDailyStreak(
  closedResults: { appDate: string; result: DayStatus }[],
  todayMet: boolean,
  compensations: CompensationRecord[],
  todayCompensation?: { state: 'OFFERED' | 'ACTIVE'; streakBefore: number; met3x: boolean } | null,
): number {
  const sorted = [...closedResults].sort((a, b) => a.appDate.localeCompare(b.appDate));
  const compByTarget = new Map<string, CompensationRecord>();
  for (const c of compensations) {
    compByTarget.set(c.targetDate, c);
  }

  let streak = 0;
  let best = 0;
  for (const row of sorted) {
    if (row.result === 'COMPLETED') {
      streak += 1;
    } else if (row.result === 'COMPENSATED') {
      const comp = compByTarget.get(row.appDate);
      streak = comp ? comp.streakBefore + 2 : streak + 2;
    } else if (row.result === 'MISSED') {
      streak = 0;
    }
    if (streak > best) best = streak;
  }

  const current = computeDailyStreak(closedResults, todayMet, compensations, todayCompensation);
  return Math.max(best, current);
}
