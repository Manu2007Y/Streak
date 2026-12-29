import { addDays, getMondayOfWeek } from './clock.js';
import type { TaskType } from './points.js';
import type { CompensationRecord, DayStatus } from './streak.js';

export interface WeeklyEntryInput {
  appDate: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  status: 'OPTIMAL' | 'SOLVED' | null;
  minutes: number | null;
}

export function isWeeklyTargetMet(params: {
  taskType: TaskType;
  weeklyTarget: number | null;
  weekEntries: WeeklyEntryInput[];
}): boolean {
  if (params.taskType === 'DSA') {
    return params.weekEntries.some(
      (e) => e.difficulty === 'HARD' && e.status === 'OPTIMAL',
    );
  }

  if (params.weeklyTarget == null) {
    return true;
  }

  const dailyTotals = new Map<string, number>();
  for (const e of params.weekEntries) {
    dailyTotals.set(e.appDate, (dailyTotals.get(e.appDate) ?? 0) + (e.minutes ?? 0));
  }

  for (const total of dailyTotals.values()) {
    if (total >= params.weeklyTarget) {
      return true;
    }
  }
  return false;
}

export type WeekEvaluation = 'SUCCEEDED' | 'FAILED' | 'PENDING' | 'SKIPPED_MIDWEEK';

export function evaluateWeek(params: {
  weekMonday: string;
  joinDate: string;
  todayAppDate: string;
  dayResultsByDate: Map<string, DayStatus>;
  compensations: CompensationRecord[];
  weekEntries: WeeklyEntryInput[];
  taskType: TaskType;
  weeklyTarget: number | null;
}): WeekEvaluation {
  if (params.weekMonday < params.joinDate) {
    return 'SKIPPED_MIDWEEK';
  }

  const weekSunday = addDays(params.weekMonday, 6);
  if (params.todayAppDate <= weekSunday) {
    return 'PENDING';
  }

  for (let i = 0; i < 7; i++) {
    const d = addDays(params.weekMonday, i);
    const result = params.dayResultsByDate.get(d);

    if (result === 'COMPLETED' || result === 'LEAVE' || result === 'COMPENSATED') {
      continue;
    }

    if (result === 'MISSED') {
      if (d === weekSunday) {
        const comp = params.compensations.find((c) => c.missedDate === weekSunday);
        if (comp?.state === 'SUCCEEDED') {
          continue;
        }
        if (
          comp &&
          (comp.state === 'OFFERED' || comp.state === 'ACTIVE') &&
          params.todayAppDate === comp.targetDate
        ) {
          return 'PENDING';
        }
      }
      return 'FAILED';
    }

    return 'PENDING';
  }

  return isWeeklyTargetMet({
    taskType: params.taskType,
    weeklyTarget: params.weeklyTarget,
    weekEntries: params.weekEntries,
  })
    ? 'SUCCEEDED'
    : 'FAILED';
}

export function computeWeeklyStreak(params: {
  joinDate: string;
  todayAppDate: string;
  dayResults: { appDate: string; result: DayStatus }[];
  compensations: CompensationRecord[];
  entries: WeeklyEntryInput[];
  taskType: TaskType;
  weeklyTarget: number | null;
}): number {
  const joinMonday = getMondayOfWeek(params.joinDate);
  const firstMonday = joinMonday === params.joinDate ? joinMonday : addDays(joinMonday, 7);
  const currentMonday = getMondayOfWeek(params.todayAppDate);

  if (firstMonday > currentMonday) {
    return 0;
  }

  const dayResultsByDate = new Map(params.dayResults.map((r) => [r.appDate, r.result]));

  let streak = 0;
  let cursor = firstMonday;
  while (cursor <= currentMonday) {
    const weekSunday = addDays(cursor, 6);
    const weekEntries = params.entries.filter(
      (e) => e.appDate >= cursor && e.appDate <= weekSunday,
    );

    const status = evaluateWeek({
      weekMonday: cursor,
      joinDate: params.joinDate,
      todayAppDate: params.todayAppDate,
      dayResultsByDate,
      compensations: params.compensations,
      weekEntries,
      taskType: params.taskType,
      weeklyTarget: params.weeklyTarget,
    });

    if (status === 'SUCCEEDED') {
      streak += 1;
    } else if (status === 'FAILED') {
      streak = 0;
    }

    cursor = addDays(cursor, 7);
  }

  return streak;
}
