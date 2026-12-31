import { addDays, getMondayOfWeek } from './clock.js';
import { getEntryValue, type TaskType } from './points.js';
import type { CompensationRecord, DayStatus } from './streak.js';

export type WeeklyTargetType = 'TOTAL' | 'HARD_COUNT';

export interface WeeklyEntryInput {
  appDate: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  status: 'OPTIMAL' | 'SOLVED' | null;
  minutes: number | null;
  count?: number | null;
  pointsAwarded?: number;
}

export function getWeeklyProgress(params: {
  taskType: TaskType;
  weeklyTargetType?: WeeklyTargetType | null;
  weekEntries: WeeklyEntryInput[];
}): number {
  if (params.taskType === 'DSA' && params.weeklyTargetType !== 'TOTAL') {
    return params.weekEntries.filter(
      (e) => e.difficulty === 'HARD' && e.status === 'OPTIMAL',
    ).length;
  }

  return params.weekEntries.reduce(
    (sum, e) =>
      sum +
      getEntryValue(params.taskType, {
        pointsAwarded: e.pointsAwarded ?? 0,
        minutes: e.minutes,
        count: e.count ?? null,
      }),
    0,
  );
}

export function isWeeklyTargetMet(params: {
  taskType: TaskType;
  weeklyTarget: number | null;
  weeklyTargetType?: WeeklyTargetType | null;
  weekEntries: WeeklyEntryInput[];
}): boolean {
  if (params.weeklyTarget == null) {
    return true;
  }

  return (
    getWeeklyProgress({
      taskType: params.taskType,
      weeklyTargetType: params.weeklyTargetType,
      weekEntries: params.weekEntries,
    }) >= params.weeklyTarget
  );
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
  weeklyTargetType?: WeeklyTargetType | null;
  hasDailyTarget?: boolean;
  weeklyRequiresDaily?: boolean;
}): WeekEvaluation {
  const weekSunday = addDays(params.weekMonday, 6);
  if (weekSunday < params.joinDate) {
    return 'SKIPPED_MIDWEEK';
  }

  if (params.todayAppDate <= weekSunday) {
    return 'PENDING';
  }

  const checkDaily =
    (params.hasDailyTarget ?? true) && (params.weeklyRequiresDaily ?? true);

  if (checkDaily) {
    for (let i = 0; i < 7; i++) {
      const d = addDays(params.weekMonday, i);
      if (d < params.joinDate) {
        continue;
      }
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
  }

  return isWeeklyTargetMet({
    taskType: params.taskType,
    weeklyTarget: params.weeklyTarget,
    weeklyTargetType: params.weeklyTargetType,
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
  weeklyTargetType?: WeeklyTargetType | null;
  hasDailyTarget?: boolean;
  weeklyRequiresDaily?: boolean;
}): number {
  const firstMonday = getMondayOfWeek(params.joinDate);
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
      weeklyTargetType: params.weeklyTargetType,
      hasDailyTarget: params.hasDailyTarget,
      weeklyRequiresDaily: params.weeklyRequiresDaily,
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
