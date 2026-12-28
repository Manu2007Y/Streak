export type DsaDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type DsaStatus = 'OPTIMAL' | 'SOLVED';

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
