import { motion, useReducedMotion } from 'framer-motion';
import { Award, ChevronDown, Flame, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, apiFetch, getCached } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Card } from '../components/ui/Card';
import { Skeleton } from '../components/ui/Skeleton';
import { formatAmount, type TaskType, type TaskUnit } from '../types/tasks';

type PeriodTab = 'weekly' | 'monthly';

interface RankedRow {
  userId: string;
  username: string;
  score: number;
  rank: number;
  wins: number;
  dailyStreak: number;
  bestDailyStreak?: number;
  todayScore: number;
  todayMet?: boolean;
}

interface PastWinnerRow {
  id: string;
  periodType: 'WEEKLY' | 'MONTHLY';
  periodKey: string;
  winners: string[];
  topScore: number;
  lockedAt: string;
}

interface LeaderboardResponse {
  task: { id: string; name: string; type: TaskType; unit: TaskUnit };
  currentWeekKey: string;
  currentMonthKey: string;
  weekly: RankedRow[];
  monthly: RankedRow[];
  pastWinners: PastWinnerRow[];
}

export function LeaderboardPage() {
  const shouldReduceMotion = useReducedMotion();
  const { user } = useAuth();

  const cachedBoards = getCached<{ leaderboards: LeaderboardResponse[] }>('/leaderboards');
  const [boards, setBoards] = useState<LeaderboardResponse[]>(cachedBoards?.leaderboards ?? []);
  const [period, setPeriod] = useState<PeriodTab>('weekly');
  const [expandedPast, setExpandedPast] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(!cachedBoards);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ leaderboards: LeaderboardResponse[] }>('/leaderboards')
      .then((res) => setBoards(res.leaderboards))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load leaderboards'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">Leaderboard</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Per-task weekly and monthly standings across your joined tasks. Ties share the win.
          </p>
        </div>

        {/* Period Toggle */}
        <div className="inline-flex p-1 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start sm:self-auto">
          {(['weekly', 'monthly'] as const).map((p) => {
            const active = period === p;
            return (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`min-h-[36px] px-3.5 rounded-[7px] text-xs font-medium cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                {p === 'weekly' ? 'This Week' : 'This Month'}
              </button>
            );
          })}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-4 py-3 text-xs text-[var(--accent-danger)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <Card key={n} className="space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </Card>
          ))}
        </div>
      ) : boards.length === 0 ? (
        <Card className="py-12 text-center text-xs text-[var(--text-secondary)]">
          No tasks available yet. Create or join a task to view leaderboards.
        </Card>
      ) : (
        <div className="space-y-6">
          {boards.map((board) => {
            const rows = period === 'weekly' ? board.weekly : board.monthly;
            const showPast = Boolean(expandedPast[board.task.id]);

            return (
              <Card key={board.task.id} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-base font-bold text-[var(--text-primary)]">
                      {board.task.name}
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      {board.task.type}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                    <span className="font-mono-tabular">
                      {period === 'weekly'
                        ? `Week of ${board.currentWeekKey}`
                        : `Month ${board.currentMonthKey}`}
                    </span>
                    <span className="hidden sm:inline">&bull; Ties share rank</span>
                  </div>
                </div>

                {rows.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)] py-4">
                    No active members in this task yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {rows.map((row) => {
                      const isWinnerSpot = row.rank === 1 && row.score > 0;
                      return (
                        <motion.div
                          key={row.userId}
                          layout={!shouldReduceMotion}
                          className={`rounded-[10px] px-4 py-3 flex items-center justify-between gap-3 border ${
                            isWinnerSpot
                              ? 'border-[var(--accent-ochre)]/45 border-l-2 border-l-[var(--accent-ochre)] bg-[var(--bg-elevated)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-6 text-xs font-mono-tabular font-semibold shrink-0 ${
                                isWinnerSpot
                                  ? 'text-[var(--accent-ochre-text)]'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              #{row.rank}
                            </span>

                            <div className="w-8 h-8 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] flex items-center justify-center text-xs font-semibold shrink-0">
                              {row.username.slice(0, 2).toUpperCase()}
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-semibold truncate">
                                  {row.username} {row.userId === user?.id ? '(You)' : ''}
                                </p>
                                <span
                                  title="Current daily streak"
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[11px] font-mono-tabular font-semibold text-[#F97316]"
                                >
                                  {row.dailyStreak}
                                  <Flame className="w-3 h-3 fill-[#F97316]" aria-hidden="true" />
                                </span>
                                {(row.bestDailyStreak ?? 0) > 0 && (
                                  <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                                    Best {row.bestDailyStreak}d
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[var(--text-muted)] flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5">
                                <span className="font-mono-tabular">
                                  Today:{' '}
                                  <span
                                    className={
                                      row.todayMet
                                        ? 'text-[var(--accent-jade-text)] font-semibold'
                                        : 'text-[var(--text-secondary)]'
                                    }
                                  >
                                    {formatAmount(
                                      row.todayScore,
                                      board.task.type,
                                      board.task.unit,
                                    )}
                                    {row.todayMet ? ' ✓' : ''}
                                  </span>
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Trophy className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                                  <span className="font-mono-tabular">
                                    {row.wins} {row.wins === 1 ? 'win' : 'wins'}
                                  </span>
                                </span>
                              </p>
                            </div>
                          </div>

                          <p className="text-sm font-semibold font-mono-tabular text-[var(--text-primary)] shrink-0">
                            {formatAmount(row.score, board.task.type, board.task.unit)}
                          </p>
                        </motion.div>
                      );
                    })}
                  </div>
                )}

                {board.pastWinners.length > 0 && (
                  <div className="pt-2 border-t border-[var(--border-subtle)]">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPast((prev) => ({
                          ...prev,
                          [board.task.id]: !prev[board.task.id],
                        }))
                      }
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Award
                        className="w-3.5 h-3.5 text-[var(--accent-ochre-text)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Locked Past Winners ({board.pastWinners.length})</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${
                          showPast ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    {showPast && (
                      <div className="mt-3 divide-y divide-[var(--border-subtle)]">
                        {board.pastWinners.map((pw) => (
                          <div
                            key={pw.id}
                            className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                                {pw.periodType === 'WEEKLY'
                                  ? `Week of ${pw.periodKey}`
                                  : `Month ${pw.periodKey}`}
                              </span>
                              <span className="text-[var(--text-muted)] ml-2">
                                {pw.winners.length > 0
                                  ? `Winner: ${pw.winners.join(', ')}`
                                  : 'No winner'}
                              </span>
                            </div>
                            <span className="font-mono-tabular text-[var(--text-secondary)]">
                              {pw.winners.length > 0
                                ? formatAmount(pw.topScore, board.task.type, board.task.unit)
                                : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
