export interface LeaderboardScoreInput {
  userId: string;
  username: string;
  score: number;
}

export interface RankedLeaderboardRow extends LeaderboardScoreInput {
  rank: number;
  isTied: boolean;
}

/**
 * Rank members by descending score (ties share the same rank: 1, 1, 3, ...).
 */
export function rankLeaderboard(entries: LeaderboardScoreInput[]): RankedLeaderboardRow[] {
  const sorted = [...entries].sort(
    (a, b) => b.score - a.score || a.username.localeCompare(b.username),
  );

  return sorted.map((entry, idx) => {
    const firstIdx = sorted.findIndex((item) => item.score === entry.score);
    const rank = idx > 0 && sorted[idx - 1].score === entry.score ? firstIdx + 1 : idx + 1;
    const isTied = sorted.filter((item) => item.score === entry.score).length > 1;
    return { ...entry, rank, isTied };
  });
}

/**
 * Determine period winners:
 * - No winner if task has <= 1 member in the period or everyone scored 0.
 * - Ties share the win.
 */
export function determineWinners(entries: LeaderboardScoreInput[]): LeaderboardScoreInput[] {
  if (entries.length <= 1) return [];
  const maxScore = Math.max(...entries.map((e) => e.score));
  if (maxScore <= 0) return [];
  return entries.filter((e) => e.score === maxScore);
}
