export type DsaDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type DsaStatus = 'OPTIMAL' | 'SOLVED';
export type TaskType = 'DSA' | 'TIME' | 'NUMBER';

const DIFFICULTY_POINTS: Record<DsaDifficulty, number> = {
  EASY: 1,
  MEDIUM: 2,
  HARD: 3,
};

/**
 * Calculate points for a DSA entry.
 * Easy=1, Medium=2, Hard=3 for Optimal; 0 for Solved or repeat question.
 */
export function calculateDsaPoints(
  difficulty: DsaDifficulty,
  status: DsaStatus,
  alreadyScored: boolean,
): number {
  if (status !== 'OPTIMAL' || alreadyScored) {
    return 0;
  }
  return DIFFICULTY_POINTS[difficulty];
}

/** Extract the numeric progress value of an entry for any task type. */
export function getEntryValue(
  taskType: TaskType,
  entry: { pointsAwarded: number; minutes: number | null; count: number | null },
): number {
  if (taskType === 'DSA') return entry.pointsAwarded;
  if (taskType === 'NUMBER') return entry.count ?? 0;
  return entry.minutes ?? 0;
}
