import { motion, useReducedMotion } from 'framer-motion';
import { Award, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, apiFetch, getCached } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Card } from '../components/ui/Card';
import { formatAmount, type TaskSummary, type TaskType, type TaskUnit } from '../types/tasks';

type PeriodTab = 'weekly' | 'monthly';

interface RankedRow {
  userId: string;
  username: string;
  score: number;
  rank: number;
  isTied: boolean;
  wins: number;
}

interface PastWinnerRow {
  id: string;
  periodType: 'WEEKLY' | 'MONTHLY';
  periodKey: string;
  winners: string[];
  topScore: number;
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

  const cachedTasksRes = getCached<{ tasks: TaskSummary[] }>('/tasks');
  const initialTasks = cachedTasksRes
    ? (() => {
        const joined = cachedTasksRes.tasks.filter((t) => t.isMember);
        return joined.length > 0 ? joined : cachedTasksRes.tasks;
      })()
    : [];
  const initialTaskId = initialTasks[0]?.id ?? '';
  const initialBoard = initialTaskId
    ? getCached<LeaderboardResponse>(`/leaderboards/${initialTaskId}`) ?? null
    : null;

  const [tasks, setTasks] = useState<TaskSummary[]>(initialTasks);
  const [selectedTaskId, setSelectedTaskId] = useState<string>(initialTaskId);
  const [period, setPeriod] = useState<PeriodTab>('weekly');
  const [board, setBoard] = useState<LeaderboardResponse | null>(initialBoard);
  const [loading, setLoading] = useState(!initialBoard);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ tasks: TaskSummary[] }>('/tasks')
      .then((res) => {
        const joined = res.tasks.filter((t) => t.isMember);
        const list = joined.length > 0 ? joined : res.tasks;
        setTasks(list);
        if (list.length > 0) {
          setSelectedTaskId((prev) => prev || list[0].id);
        } else {
          setLoading(false);
        }
      })
      .catch((err) => {
        setError(err instanceof ApiError ? err.message : 'Failed to load tasks');
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!selectedTaskId) return;
    const cached = getCached<LeaderboardResponse>(`/leaderboards/${selectedTaskId}`);
    if (cached) {
      setBoard(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    apiFetch<LeaderboardResponse>(`/leaderboards/${selectedTaskId}`)
      .then((res) => setBoard(res))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Failed to load leaderboard'))
      .finally(() => setLoading(false));
  }, [selectedTaskId]);

  const rows = board ? (period === 'weekly' ? board.weekly : board.monthly) : [];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">Leaderboard</h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
          Per-task weekly and monthly standings. Ties share the win.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-4 py-3 text-xs text-[var(--accent-danger)]"
        >
          {error}
        </div>
      )}

      {tasks.length === 0 && !loading ? (
        <Card className="py-12 text-center text-xs text-[var(--text-secondary)]">
          No tasks available yet. Create or join a task to view leaderboards.
        </Card>
      ) : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Select task">
              {tasks.map((task) => {
                const active = task.id === selectedTaskId;
                return (
                  <button
                    key={task.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedTaskId(task.id)}
                    className={`min-h-[44px] px-4 rounded-[var(--radius-control)] text-xs sm:text-sm font-medium cursor-pointer border transition-colors ${
                      active
                        ? 'bg-[var(--accent-jade)] text-white border-transparent'
                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {task.name}
                  </button>
                );
              })}
            </div>

            <div
              className="inline-flex p-1 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] self-start sm:self-auto"
              role="tablist"
              aria-label="Leaderboard period"
            >
              {(['weekly', 'monthly'] as const).map((tab) => {
                const active = period === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPeriod(tab)}
                    className={`min-h-[38px] px-4 rounded-lg text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {tab === 'weekly' ? 'This Week' : 'This Month'}
                  </button>
                );
              })}
            </div>
          </div>

          {loading || !board ? (
            <Card className="py-10 text-center text-xs text-[var(--text-muted)]">
              Loading leaderboard...
            </Card>
          ) : (
            <>
              <Card className="space-y-3">
                <div className="flex items-center justify-between text-xs text-[var(--text-muted)] pb-2 border-b border-[var(--border-subtle)]">
                  <span className="font-mono-tabular">
                    {period === 'weekly'
                      ? `Week of ${board.currentWeekKey}`
                      : `Month ${board.currentMonthKey}`}
                  </span>
                  <span>Ties share rank</span>
                </div>

                {rows.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                    No active members in this task yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {rows.map((entry) => {
                      const isFirst = entry.rank === 1 && entry.score > 0;
                      const isMe = entry.userId === user?.id;
                      return (
                        <motion.div
                          key={entry.userId}
                          layout={!shouldReduceMotion}
                          transition={{ duration: 0.2, ease: 'easeOut' }}
                          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-[var(--radius-control)] border ${
                            isFirst
                              ? 'bg-[var(--bg-elevated)] border-[var(--border-strong)] border-l-[3px] border-l-[var(--accent-ochre)]'
                              : 'bg-[var(--bg-surface)] border-[var(--border-subtle)]'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-6 text-xs font-mono-tabular font-semibold text-[var(--text-muted)] shrink-0">
                              #{entry.rank}
                            </span>

                            <div className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] flex items-center justify-center text-xs font-semibold shrink-0">
                              {entry.username.slice(0, 2).toUpperCase()}
                            </div>

                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold truncate">
                                  {entry.username} {isMe ? '(You)' : ''}
                                </span>
                                {entry.isTied && (
                                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                                    Tied
                                  </span>
                                )}
                              </div>

                              <p className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] mt-0.5">
                                <Trophy
                                  className={`w-3 h-3 ${
                                    isFirst
                                      ? 'text-[var(--accent-ochre-text)]'
                                      : 'text-[var(--text-muted)]'
                                  }`}
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span className="font-mono-tabular">
                                  {entry.wins} {entry.wins === 1 ? 'win' : 'wins'}
                                </span>
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0 font-mono-tabular text-sm font-bold">
                            {formatAmount(entry.score, board.task.type, board.task.unit)}
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                )}
              </Card>

              <Card className="space-y-3">
                <div className="flex items-center gap-2">
                  <Award
                    className="w-4 h-4 text-[var(--accent-ochre-text)]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Locked Past Winners
                  </h2>
                </div>

                {board.pastWinners.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-3">
                    No completed periods locked yet.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {board.pastWinners.map((item) => (
                      <div
                        key={item.id}
                        className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs sm:text-sm"
                      >
                        <span className="text-[var(--text-secondary)] font-mono-tabular">
                          {item.periodType === 'WEEKLY'
                            ? `Week of ${item.periodKey}`
                            : `Month ${item.periodKey}`}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-[var(--text-primary)]">
                            {item.winners.length > 0 ? item.winners.join(' & ') : 'No winner'}
                          </span>
                          {item.winners.length > 0 && (
                            <span className="text-xs font-mono-tabular px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                              {formatAmount(item.topScore, board.task.type, board.task.unit)}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
