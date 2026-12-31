import 'dotenv/config';
import { describe, expect, it } from 'vitest';
import { addDays } from './rules/clock.js';
import { computeWeeklyStreak, isWeeklyTargetMet } from './rules/weekly.js';
import type { CompensationRecord, DayStatus } from './rules/streak.js';

function makeWeekDays(monday: string, statuses: DayStatus[]): { appDate: string; result: DayStatus }[] {
  return statuses.map((result, idx) => ({
    appDate: addDays(monday, idx),
    result,
  }));
}

describe('Phase 6: Weekly streak', () => {
  it('fails a DSA week with a missing Hard question or only a Solved Hard question', () => {
    const monday = '2026-12-14';
    const dayResults = makeWeekDays(monday, [
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
    ]);

    // Missing Hard question
    expect(
      computeWeeklyStreak({
        joinDate: monday,
        todayAppDate: '2026-12-21',
        dayResults,
        compensations: [],
        entries: [{ appDate: monday, difficulty: 'MEDIUM', status: 'OPTIMAL', minutes: null }],
        taskType: 'DSA',
        weeklyTarget: 1,
      }),
    ).toBe(0);

    // Solved Hard does NOT count
    expect(
      computeWeeklyStreak({
        joinDate: monday,
        todayAppDate: '2026-12-21',
        dayResults,
        compensations: [],
        entries: [{ appDate: monday, difficulty: 'HARD', status: 'SOLVED', minutes: null }],
        taskType: 'DSA',
        weeklyTarget: 1,
      }),
    ).toBe(0);

    // Optimal Hard counts -> weekly streak = 1
    expect(
      computeWeeklyStreak({
        joinDate: monday,
        todayAppDate: '2026-12-21',
        dayResults,
        compensations: [],
        entries: [{ appDate: monday, difficulty: 'HARD', status: 'OPTIMAL', minutes: null }],
        taskType: 'DSA',
        weeklyTarget: 1,
      }),
    ).toBe(1);
  });

  it('checks time-based weekly target as total weekly time across the week', () => {
    expect(
      isWeeklyTargetMet({
        taskType: 'TIME',
        weeklyTarget: 90,
        weeklyTargetType: 'TOTAL',
        weekEntries: [
          { appDate: '2026-12-14', difficulty: null, status: null, minutes: 40 },
          { appDate: '2026-12-15', difficulty: null, status: null, minutes: 40 },
        ],
      }),
    ).toBe(false);

    expect(
      isWeeklyTargetMet({
        taskType: 'TIME',
        weeklyTarget: 90,
        weeklyTargetType: 'TOTAL',
        weekEntries: [
          { appDate: '2026-12-14', difficulty: null, status: null, minutes: 45 },
          { appDate: '2026-12-15', difficulty: null, status: null, minutes: 45 },
        ],
      }),
    ).toBe(true);

    // Weekly-only task succeeds based on weekly target alone (no daily results required)
    expect(
      computeWeeklyStreak({
        joinDate: '2026-12-14',
        todayAppDate: '2026-12-21',
        dayResults: [],
        compensations: [],
        entries: [{ appDate: '2026-12-19', difficulty: null, status: null, minutes: 100 }],
        taskType: 'TIME',
        weeklyTarget: 90,
        weeklyTargetType: 'TOTAL',
        hasDailyTarget: false,
        weeklyRequiresDaily: false,
      }),
    ).toBe(1);
  });

  it('counts the joining week for a mid-week joiner when remaining days and weekly target are met', () => {
    // Joined Wednesday 2026-12-16; next Monday is 2026-12-21
    const joinDate = '2026-12-16';
    const dayResults = [
      ...makeWeekDays('2026-12-16', ['COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED', 'COMPLETED']),
      ...makeWeekDays('2026-12-21', [
        'COMPLETED',
        'LEAVE',
        'COMPLETED',
        'COMPLETED',
        'COMPLETED',
        'COMPLETED',
        'COMPLETED',
      ]),
    ];

    // On Mon Dec 21, partial first week (Dec 16..20) with Optimal Hard counts -> streak = 1
    expect(
      computeWeeklyStreak({
        joinDate,
        todayAppDate: '2026-12-21',
        dayResults: dayResults.slice(0, 5),
        compensations: [],
        entries: [{ appDate: '2026-12-17', difficulty: 'HARD', status: 'OPTIMAL', minutes: null }],
        taskType: 'DSA',
        weeklyTarget: 1,
      }),
    ).toBe(1);

    // Partial first week WITHOUT Optimal Hard fails (streak = 0)
    expect(
      computeWeeklyStreak({
        joinDate,
        todayAppDate: '2026-12-21',
        dayResults: dayResults.slice(0, 5),
        compensations: [],
        entries: [{ appDate: '2026-12-17', difficulty: 'MEDIUM', status: 'OPTIMAL', minutes: null }],
        taskType: 'DSA',
        weeklyTarget: 1,
      }),
    ).toBe(0);

    // On Mon Dec 28, both partial week 1 and full week 2 succeeded -> streak = 2
    expect(
      computeWeeklyStreak({
        joinDate,
        todayAppDate: '2026-12-28',
        dayResults,
        compensations: [],
        entries: [
          { appDate: '2026-12-17', difficulty: 'HARD', status: 'OPTIMAL', minutes: null },
          { appDate: '2026-12-23', difficulty: 'HARD', status: 'OPTIMAL', minutes: null },
        ],
        taskType: 'DSA',
        weeklyTarget: 1,
      }),
    ).toBe(2);
  });

  it('decides a missed Sunday after Monday compensation closes', () => {
    const monday = '2026-12-14';
    const sunday = '2026-12-20';
    const nextMonday = '2026-12-21';

    const dayResults = makeWeekDays(monday, [
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'MISSED',
    ]);

    const entries = [{ appDate: monday, difficulty: 'HARD' as const, status: 'OPTIMAL' as const, minutes: null }];

    // On Monday Dec 21 while compensation is ACTIVE, week is still pending (0)
    const activeComp: CompensationRecord[] = [
      { missedDate: sunday, targetDate: nextMonday, state: 'ACTIVE', streakBefore: 6 },
    ];
    expect(
      computeWeeklyStreak({
        joinDate: monday,
        todayAppDate: nextMonday,
        dayResults,
        compensations: activeComp,
        entries,
        taskType: 'DSA',
        weeklyTarget: 1,
      }),
    ).toBe(0);

    // On Tuesday Dec 22 after Monday compensation SUCCEEDED -> week succeeds (1)
    const succeededComp: CompensationRecord[] = [
      { missedDate: sunday, targetDate: nextMonday, state: 'SUCCEEDED', streakBefore: 6 },
    ];
    expect(
      computeWeeklyStreak({
        joinDate: monday,
        todayAppDate: '2026-12-22',
        dayResults: [...dayResults, { appDate: nextMonday, result: 'COMPENSATED' }],
        compensations: succeededComp,
        entries,
        taskType: 'DSA',
        weeklyTarget: 1,
      }),
    ).toBe(1);

    // If Monday compensation FAILED -> week fails (0)
    const failedComp: CompensationRecord[] = [
      { missedDate: sunday, targetDate: nextMonday, state: 'FAILED', streakBefore: 6 },
    ];
    expect(
      computeWeeklyStreak({
        joinDate: monday,
        todayAppDate: '2026-12-22',
        dayResults: [...dayResults, { appDate: nextMonday, result: 'MISSED' }],
        compensations: failedComp,
        entries,
        taskType: 'DSA',
        weeklyTarget: 1,
      }),
    ).toBe(0);
  });
});
