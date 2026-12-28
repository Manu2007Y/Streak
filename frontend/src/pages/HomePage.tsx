import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Flame, Plus, RotateCcw, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { ActivityHeatmap } from '../components/streak/ActivityHeatmap';
import { WeekDots } from '../components/streak/WeekDots';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { StatusPill } from '../components/ui/StatusPill';
import {
  INITIAL_LEADERBOARDS,
  INITIAL_MOCK_TASKS,
  PAST_30_DAYS_HEATMAP,
  type MockTaskCard,
} from '../data/mockData';

type SidebarPeriod = 'weekly' | 'monthly';

export function HomePage() {
  const shouldReduceMotion = useReducedMotion();
  const [tasks, setTasks] = useState<MockTaskCard[]>(INITIAL_MOCK_TASKS);
  const [sidebarPeriod, setSidebarPeriod] = useState<SidebarPeriod>('weekly');

  const leaderboardBoard = INITIAL_LEADERBOARDS[0];
  const leaderboardRows =
    sidebarPeriod === 'weekly' ? leaderboardBoard.weekly : leaderboardBoard.monthly;

  const handleLogEntry = (taskId: string) => {
    setTasks((prev) =>
      prev.map((task) => {
        if (task.id !== taskId) return task;

        if (task.isCompensationActive && task.compensationTarget) {
          const nextProgress = Math.min(task.compensationTarget, task.todayProgress + 45);
          const restored = nextProgress >= task.compensationTarget;
          return {
            ...task,
            todayProgress: nextProgress,
            isCompensationActive: !restored,
            dailyStreak: restored ? (task.previousStreak ?? 31) + 2 : 0,
            footerMeta: restored
              ? 'Compensation complete • Streak restored 31 → 33 days'
              : task.footerMeta,
          };
        }

        const increment = task.type === 'DSA' ? 1 : 15;
        const nextProgress = task.todayProgress + increment;
        return {
          ...task,
          todayProgress: nextProgress,
        };
      }),
    );
  };

  const handleReset = () => {
    setTasks(INITIAL_MOCK_TASKS);
  };

  return (
    <div className="space-y-6">
      {/* Greeting & Summary Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">Good morning, Rohit</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Monday, December 28 &bull; 94% on track today
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)] pt-0.5">
            <span>
              Active tasks:{' '}
              <strong className="font-mono-tabular text-[var(--text-primary)]">3</strong>
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">
              &bull;
            </span>
            <span>
              Personal streak:{' '}
              <strong className="font-mono-tabular text-[var(--text-primary)]">22 days</strong>
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">
              &bull;
            </span>
            <span>
              Next reset:{' '}
              <strong className="font-mono-tabular text-[var(--text-primary)]">5h 32m</strong>
            </span>
          </div>
        </div>

        <Button variant="outline" onClick={handleReset} className="self-start sm:self-auto">
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Reset Demo</span>
        </Button>
      </div>

      {/* 2-Column Desktop Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(320px,0.95fr)] gap-6 items-start">
        {/* Left Column: Joined Tasks */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-secondary)]">Joined Tasks</h2>

          <div className="space-y-4">
            {tasks.map((task) => {
              const target = task.isCompensationActive
                ? (task.compensationTarget ?? task.dailyMinimum * 3)
                : task.dailyMinimum;
              const pct = Math.min(100, Math.round((task.todayProgress / target) * 100));
              const metDaily = !task.isCompensationActive && task.todayProgress >= task.dailyMinimum;

              if (task.isCompensationActive) {
                return (
                  <section
                    key={task.id}
                    className="rounded-[var(--radius-card)] border border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-soft)] p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-[var(--text-primary)]">
                          {task.name}
                        </h3>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {task.type} &bull; {task.dailyMinimum} {task.unitLabel} minimum
                        </p>
                      </div>

                      <StatusPill status="compensating" label="Compensation Active" />
                    </div>

                    {/* Subtle Ochre Warning Box */}
                    <div className="rounded-[10px] border border-[var(--accent-ochre-border)] bg-[var(--bg-surface)]/60 px-3.5 py-2.5 flex items-center gap-2 text-xs text-[var(--accent-ochre-text)]">
                      <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span className="font-medium">
                        Missed Yesterday &bull; Streak:{' '}
                        <span className="font-mono-tabular font-semibold">
                          0 (Was {task.previousStreak})
                        </span>
                      </span>
                    </div>

                    <p className="text-xs text-[var(--text-secondary)]">
                      Target: Compensate 3x (
                      <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                        {target} {task.unitLabel}
                      </span>{' '}
                      required to restore{' '}
                      <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                        {(task.previousStreak ?? 31) + 2}-day
                      </span>{' '}
                      streak)
                    </p>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1 space-y-2">
                        <div className="flex items-center justify-between text-xs font-mono-tabular">
                          <span className="font-semibold text-[var(--text-primary)]">
                            {task.todayProgress} / {target} {task.unitLabel} logged
                          </span>
                          <span className="text-[var(--text-muted)]">{pct}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                          <motion.div
                            className="h-full bg-[var(--accent-ochre)] rounded-full"
                            initial={false}
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: shouldReduceMotion ? 0 : 0.25, ease: 'easeOut' }}
                          />
                        </div>
                      </div>

                      <Button
                        variant="ochre"
                        onClick={() => handleLogEntry(task.id)}
                        className="w-full sm:w-auto shrink-0"
                      >
                        Compensate (3x)
                      </Button>
                    </div>

                    <p className="text-xs text-[var(--text-secondary)]">{task.footerMeta}</p>
                  </section>
                );
              }

              return (
                <Card key={task.id} className="space-y-4">
                  {/* Top Row: Title + Mobile Streak / Desktop Log Button */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-[var(--text-primary)]">
                        {task.name}
                      </h3>
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        {task.type} &bull; {task.dailyMinimum} {task.unitLabel} minimum
                      </p>
                    </div>

                    {/* Desktop + Log Entry button */}
                    <div className="hidden sm:block shrink-0">
                      <Button variant="outline" onClick={() => handleLogEntry(task.id)}>
                        <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Log Entry</span>
                      </Button>
                    </div>

                    {/* Mobile Streak Badge */}
                    <div className="sm:hidden text-right shrink-0">
                      <div className="inline-flex items-center gap-1 font-mono-tabular text-base font-bold text-[var(--accent-ochre-text)]">
                        <span>{task.dailyStreak}</span>
                        <Flame
                          className="w-4 h-4 text-[var(--accent-ochre)] fill-[var(--accent-ochre)]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {task.dailyStreak}-day streak
                      </p>
                    </div>
                  </div>

                  {/* Middle Row: Progress + 7-Day Row + Desktop Streak */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    {/* Progress Bar */}
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <p className="text-xs font-semibold font-mono-tabular text-[var(--text-primary)]">
                        {task.todayProgress} / {task.dailyMinimum} {task.unitLabel}{' '}
                        {task.type === 'DSA' ? 'completed' : 'logged'}
                      </p>

                      <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                        <motion.div
                          className="h-full bg-[var(--accent-jade)] rounded-full"
                          initial={false}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: shouldReduceMotion ? 0 : 0.25, ease: 'easeOut' }}
                        />
                      </div>

                      {metDaily && (
                        <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-jade-text)]">
                          <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                          <span>Daily minimum met</span>
                        </p>
                      )}
                    </div>

                    {/* 7-Day Status Dots */}
                    <div className="shrink-0">
                      <WeekDots days={task.weekDays} />
                    </div>

                    {/* Desktop Streak Badge */}
                    <div className="hidden sm:block text-right shrink-0 pl-2">
                      <div className="inline-flex items-center gap-1 font-mono-tabular text-base font-bold text-[var(--accent-ochre-text)]">
                        <span>{task.dailyStreak}</span>
                        <Flame
                          className="w-4 h-4 text-[var(--accent-ochre)] fill-[var(--accent-ochre)]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {task.dailyStreak}-day streak
                      </p>
                    </div>
                  </div>

                  {/* Mobile Full-Width Log Entry Button */}
                  <div className="sm:hidden">
                    <Button variant="outline" fullWidth onClick={() => handleLogEntry(task.id)}>
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Log Entry</span>
                    </Button>
                  </div>

                  {/* Footer Metadata */}
                  <p className="text-xs text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]">
                    {task.footerMeta}
                  </p>
                </Card>
              );
            })}
          </div>
        </div>

        {/* Right Column: Community & Insights */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-secondary)]">
            Community &amp; Insights
          </h2>

          {/* Weekly Leaderboard Widget */}
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Weekly Leaderboard
              </h3>

              <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                {(['weekly', 'monthly'] as const).map((p) => {
                  const active = sidebarPeriod === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setSidebarPeriod(p)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {p === 'weekly' ? 'This Week' : 'This Month'}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              {leaderboardRows.map((row, idx) => (
                <div
                  key={row.userId}
                  className="flex items-center justify-between gap-3 py-1.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-4 text-xs font-mono-tabular text-[var(--text-muted)] shrink-0">
                      {idx + 1}
                    </span>

                    <div className="w-7 h-7 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] flex items-center justify-center text-[11px] font-semibold shrink-0">
                      {row.initials}
                    </div>

                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {row.username} {row.isCurrentUser ? '(You)' : ''}
                      </p>
                      {row.wins > 0 && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                          <TrendingUp
                            className="w-3 h-3 text-[var(--accent-jade-text)]"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>
                            {row.wins} {row.wins === 1 ? 'win' : 'wins'}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-xs font-semibold font-mono-tabular text-[var(--text-primary)]">
                      {row.score} {leaderboardBoard.unitLabel}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Past 30 Days Activity Heatmap */}
          <Card className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Past 30 Days Activity
            </h3>
            <ActivityHeatmap cells={PAST_30_DAYS_HEATMAP} />
          </Card>
        </div>
      </div>
    </div>
  );
}
