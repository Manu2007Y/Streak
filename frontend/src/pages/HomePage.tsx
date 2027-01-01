import { motion, useReducedMotion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Flame, Pencil, Plus, Trash2, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError, apiFetch, getCached } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { PendingCommitsCard } from '../components/commits/PendingCommitsCard';
import { EntryDetailModal, type EntryDetailData } from '../components/entries/EntryDetailModal';
import { LogEntryModal } from '../components/entries/LogEntryModal';
import { ActivityHeatmap, type HeatmapCellStatus } from '../components/streak/ActivityHeatmap';
import { WeekDots, type WeekDayDot } from '../components/streak/WeekDots';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusPill } from '../components/ui/StatusPill';
import { type EntryItem } from '../types/entries';
import {
  formatAmount,
  formatWeeklyTarget,
  getTaskCadenceLabel,
  type TaskSummary,
} from '../types/tasks';
import { useResetCountdown } from '../utils/countdown';

type SidebarPeriod = 'weekly' | 'monthly';

interface HomeCompensation {
  state: 'OFFERED' | 'ACTIVE';
  streakBefore: number;
  targetAmount: number;
  missedDate: string;
}

interface HomeTaskCard extends TaskSummary {
  todayProgress: number;
  todayMet: boolean;
  dailyStreak: number;
  bestDailyStreak?: number;
  weeklyStreak: number;
  weeklyProgress?: number;
  weeklyTargetMet: boolean;
  leavesLeft: number;
  compensation: HomeCompensation | null;
  weekDays: WeekDayDot[];
  todayEntries: EntryItem[];
}

interface FriendsFeedItem {
  id: string;
  userId: string;
  username: string;
  taskId: string;
  taskName: string;
  taskType: 'DSA' | 'TIME' | 'NUMBER';
  taskUnit: 'POINTS' | 'MINUTES' | 'HOURS' | 'COUNT';
  questionNumber: number | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  status: 'OPTIMAL' | 'SOLVED' | null;
  pointsAwarded: number;
  minutes: number | null;
  count: number | null;
  hasNotes: boolean;
  createdAt: string;
}

interface HomeResponse {
  todayAppDate: string;
  nextResetAt: string;
  tasks: HomeTaskCard[];
  heatmap: { date: string; status: HeatmapCellStatus }[];
  scoredQuestionsByTask: Record<string, number[]>;
  friendsFeed?: FriendsFeedItem[];
}

interface SidebarLeaderboardRow {
  userId: string;
  username: string;
  score: number;
  wins: number;
  dailyStreak: number;
  bestDailyStreak?: number;
  todayScore: number;
  todayMet?: boolean;
}

interface SidebarLeaderboardData {
  taskName: string;
  taskType: 'DSA' | 'TIME' | 'NUMBER';
  taskUnit: 'POINTS' | 'MINUTES' | 'HOURS' | 'COUNT';
  weekly: SidebarLeaderboardRow[];
  monthly: SidebarLeaderboardRow[];
}

function pickSidebarTask<T extends { id: string; type: string }>(list: T[]): T | undefined {
  return list.find((t) => t.type === 'DSA') ?? list[0];
}

export function HomePage() {
  const shouldReduceMotion = useReducedMotion();
  const { user } = useAuth();
  const countdown = useResetCountdown();
  const [searchParams, setSearchParams] = useSearchParams();

  const cachedHome = getCached<HomeResponse>('/home');
  const cachedSidebarTaskId = cachedHome ? pickSidebarTask(cachedHome.tasks)?.id : undefined;
  const cachedLb = cachedSidebarTaskId
    ? getCached<{
        task: {
          name: string;
          type: 'DSA' | 'TIME' | 'NUMBER';
          unit: 'POINTS' | 'MINUTES' | 'HOURS' | 'COUNT';
        };
        weekly: SidebarLeaderboardRow[];
        monthly: SidebarLeaderboardRow[];
      }>(`/leaderboards/${cachedSidebarTaskId}`)
    : undefined;

  const [tasks, setTasks] = useState<HomeTaskCard[]>(cachedHome?.tasks ?? []);
  const [heatmap, setHeatmap] = useState<{ date: string; status: HeatmapCellStatus }[]>(
    cachedHome?.heatmap ?? [],
  );
  const [todayAppDate, setTodayAppDate] = useState(cachedHome?.todayAppDate ?? '');
  const [scoredByTask, setScoredByTask] = useState<Record<string, number[]>>(
    cachedHome?.scoredQuestionsByTask ?? {},
  );
  const [friendsFeed, setFriendsFeed] = useState<FriendsFeedItem[]>(
    cachedHome?.friendsFeed ?? [],
  );
  const [sidebarBoard, setSidebarBoard] = useState<SidebarLeaderboardData | null>(
    cachedLb
      ? {
          taskName: cachedLb.task.name,
          taskType: cachedLb.task.type,
          taskUnit: cachedLb.task.unit,
          weekly: cachedLb.weekly,
          monthly: cachedLb.monthly,
        }
      : null,
  );
  const [loading, setLoading] = useState(!cachedHome);
  const [error, setError] = useState<string | null>(null);
  const [commitNotice, setCommitNotice] = useState<string | null>(null);

  const [modalTask, setModalTask] = useState<HomeTaskCard | null>(null);
  const [showQuickPick, setShowQuickPick] = useState(false);
  const [editingEntry, setEditingEntry] = useState<EntryItem | null>(null);
  const [viewingEntry, setViewingEntry] = useState<{
    detail: EntryDetailData;
    entry: EntryItem;
    task: HomeTaskCard;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [sidebarPeriod, setSidebarPeriod] = useState<SidebarPeriod>('weekly');

  const loadData = async () => {
    try {
      const knownSidebarId = pickSidebarTask(tasks)?.id;
      const homePromise = apiFetch<HomeResponse>('/home');
      const lbPromise = knownSidebarId
        ? apiFetch<{
            task: {
              name: string;
              type: 'DSA' | 'TIME' | 'NUMBER';
              unit: 'POINTS' | 'MINUTES' | 'HOURS' | 'COUNT';
            };
            weekly: SidebarLeaderboardRow[];
            monthly: SidebarLeaderboardRow[];
          }>(`/leaderboards/${knownSidebarId}`)
        : null;

      const res = await homePromise;
      setTasks(res.tasks);
      setHeatmap(res.heatmap);
      setTodayAppDate(res.todayAppDate);
      setScoredByTask(res.scoredQuestionsByTask);
      setFriendsFeed(res.friendsFeed ?? []);

      const targetTask = pickSidebarTask(res.tasks);
      if (targetTask) {
        const lb =
          lbPromise && targetTask.id === knownSidebarId
            ? await lbPromise
            : await apiFetch<{
                task: {
                  name: string;
                  type: 'DSA' | 'TIME' | 'NUMBER';
                  unit: 'POINTS' | 'MINUTES' | 'HOURS' | 'COUNT';
                };
                weekly: SidebarLeaderboardRow[];
                monthly: SidebarLeaderboardRow[];
              }>(`/leaderboards/${targetTask.id}`);
        setSidebarBoard({
          taskName: lb.task.name,
          taskType: lb.task.type,
          taskUnit: lb.task.unit,
          weekly: lb.weekly,
          monthly: lb.monthly,
        });
      } else {
        setSidebarBoard(null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load home data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  useEffect(() => {
    if (searchParams.get('log') === '1' && tasks.length > 0 && !modalTask) {
      setEditingEntry(null);
      if (tasks.length === 1) {
        setModalTask(tasks[0]);
      } else {
        setShowQuickPick(true);
      }
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, tasks, modalTask, setSearchParams]);

  const handleDeleteEntry = async (entryId: string) => {
    try {
      await apiFetch(`/entries/${entryId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete entry');
    }
  };

  const handleActivateCompensation = async (taskId: string) => {
    try {
      await apiFetch(`/tasks/${taskId}/compensate`, { method: 'POST' });
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to activate compensation');
    }
  };

  const bestStreak = tasks.reduce((max, t) => Math.max(max, t.dailyStreak), 0);
  const leaderboardRows = sidebarBoard
    ? sidebarPeriod === 'weekly'
      ? sidebarBoard.weekly
      : sidebarBoard.monthly
    : [];

  return (
    <div className="space-y-6">
      {/* Greeting & Summary Strip */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">
            Good morning, {user?.username ?? 'friend'}
          </h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            {todayAppDate ? `App date: ${todayAppDate}` : 'Today'} &bull; Daily reset at 05:30 AM IST
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)] pt-0.5">
            <span>
              Active tasks:{' '}
              <strong className="font-mono-tabular text-[var(--text-primary)]">{tasks.length}</strong>
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">
              &bull;
            </span>
            <span>
              Top streak:{' '}
              <strong className="font-mono-tabular text-[var(--text-primary)]">
                {bestStreak} days
              </strong>
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">
              &bull;
            </span>
            <span>
              Next reset:{' '}
              <strong className="font-mono-tabular text-[var(--text-primary)]">
                {countdown.compact}
              </strong>
            </span>
          </div>
        </div>

        <Link to="/tasks">
          <Button variant="outline">Browse Tasks</Button>
        </Link>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-4 py-3 text-xs text-[var(--accent-danger)]"
        >
          {error}
        </div>
      )}

      {commitNotice && (
        <div className="rounded-[10px] border border-[var(--accent-jade)]/35 bg-[var(--accent-jade-soft)] px-4 py-3 text-xs text-[var(--accent-jade-text)]">
          {commitNotice}
        </div>
      )}

      <PendingCommitsCard onResolved={() => void loadData()} />

      {/* 2-Column Desktop Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(320px,0.95fr)] gap-6 items-start">
        {/* Left Column: Joined Tasks */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-secondary)]">Joined Tasks</h2>

          {loading ? (
            <div className="space-y-4">
              {[1, 2].map((n) => (
                <Card key={n} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-5 w-36" />
                    <Skeleton className="h-9 w-24" />
                  </div>
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-4 w-48" />
                </Card>
              ))}
            </div>
          ) : tasks.length === 0 ? (
            <Card className="py-12 text-center space-y-3">
              <p className="text-sm font-semibold">No joined tasks yet</p>
              <p className="text-xs text-[var(--text-secondary)]">
                Join a task or create one for your friend group to start logging today&apos;s work.
              </p>
              <div className="pt-1">
                <Link to="/tasks">
                  <Button variant="primary">Join a task</Button>
                </Link>
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              {tasks.map((task) => {
                const comp = task.compensation;
                const hasDailyTarget = task.dailyMinimum != null;
                const weeklyProg = task.weeklyProgress ?? 0;
                const pct = hasDailyTarget
                  ? Math.min(100, Math.round((task.todayProgress / task.dailyMinimum!) * 100))
                  : task.weeklyTarget
                    ? Math.min(100, Math.round((weeklyProg / task.weeklyTarget) * 100))
                    : 0;

                if (comp) {
                  const compPct = Math.min(
                    100,
                    Math.round((task.todayProgress / comp.targetAmount) * 100),
                  );
                  const isOffered = comp.state === 'OFFERED';

                  return (
                    <section
                      key={task.id}
                      className="rounded-[var(--radius-card)] border border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-soft)] p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to={`/tasks/${task.id}`}
                              className="text-base font-semibold text-[var(--text-primary)] hover:underline underline-offset-4"
                            >
                              {task.name}
                            </Link>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                                hasDailyTarget
                                  ? 'bg-[var(--bg-surface)]/80 border-[var(--border-subtle)] text-[var(--text-secondary)]'
                                  : 'bg-[var(--accent-slate-soft)] border-[var(--accent-slate)]/35 text-[var(--accent-slate-text)]'
                              }`}
                            >
                              {getTaskCadenceLabel(task)}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                            {task.type} &bull;{' '}
                            {hasDailyTarget
                              ? `${formatAmount(task.dailyMinimum!, task.type, task.unit)} minimum`
                              : formatWeeklyTarget(task)}
                          </p>
                        </div>

                        <StatusPill
                          status="compensating"
                          label={isOffered ? 'Compensation Offered' : 'Compensation Active'}
                        />
                      </div>

                      <div className="rounded-[10px] border border-[var(--accent-ochre-border)] bg-[var(--bg-surface)]/60 px-3.5 py-2.5 flex items-center gap-2 text-xs text-[var(--accent-ochre-text)]">
                        <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span className="font-medium">
                          Missed {comp.missedDate} &bull; Streak:{' '}
                          <span className="font-mono-tabular font-semibold">
                            {task.dailyStreak} (Was {comp.streakBefore})
                          </span>
                        </span>
                      </div>

                      <p className="text-xs text-[var(--text-secondary)]">
                        Target: Compensate (
                        <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                          {formatAmount(comp.targetAmount, task.type, task.unit)}
                        </span>{' '}
                        required to restore{' '}
                        <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                          {comp.streakBefore + 2}-day
                        </span>{' '}
                        streak)
                      </p>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="flex-1 space-y-2">
                          <div className="flex items-center justify-between text-xs font-mono-tabular">
                            <span className="font-semibold text-[var(--text-primary)]">
                              {formatAmount(task.todayProgress, task.type, task.unit)} /{' '}
                              {formatAmount(comp.targetAmount, task.type, task.unit)}{' '}
                              {task.type === 'DSA' ? 'completed' : 'logged'}
                            </span>
                            <span className="text-[var(--text-muted)]">{compPct}%</span>
                          </div>
                          <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                            <motion.div
                              className="h-full bg-[var(--accent-ochre)] rounded-full"
                              initial={false}
                              animate={{ width: `${compPct}%` }}
                              transition={{
                                duration: shouldReduceMotion ? 0 : 0.25,
                                ease: 'easeOut',
                              }}
                            />
                          </div>
                        </div>

                        {isOffered ? (
                          <Button
                            variant="ochre"
                            onClick={() => handleActivateCompensation(task.id)}
                            className="w-full sm:w-auto shrink-0"
                          >
                            Compensate (3x)
                          </Button>
                        ) : (
                          <Button
                            variant="ochre"
                            onClick={() => {
                              setEditingEntry(null);
                              setModalTask(task);
                            }}
                            className="w-full sm:w-auto shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            <span>Log 3x Work</span>
                          </Button>
                        )}
                      </div>

                      <p className="text-xs text-[var(--text-secondary)]">
                        Deadline: 05:30 AM IST ({countdown.compact} remaining)
                      </p>
                    </section>
                  );
                }

                return (
                  <Card key={task.id} className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={`/tasks/${task.id}`}
                            className="text-base font-semibold text-[var(--text-primary)] hover:underline underline-offset-4"
                          >
                            {task.name}
                          </Link>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                              hasDailyTarget
                                ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                                : 'bg-[var(--accent-slate-soft)] border-[var(--accent-slate)]/35 text-[var(--accent-slate-text)]'
                            }`}
                          >
                            {getTaskCadenceLabel(task)}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {task.type} &bull;{' '}
                          {hasDailyTarget
                            ? `${formatAmount(task.dailyMinimum!, task.type, task.unit)} minimum`
                            : formatWeeklyTarget(task)}
                        </p>
                      </div>

                      <div className="hidden sm:block shrink-0">
                        <Button
                          variant="outline"
                          onClick={() => {
                            setEditingEntry(null);
                            setModalTask(task);
                          }}
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>Log Entry</span>
                        </Button>
                      </div>

                      <div className="sm:hidden text-right shrink-0">
                        {hasDailyTarget ? (
                          <>
                            <div className="inline-flex items-center gap-1 font-mono-tabular text-base font-bold text-[var(--accent-ochre-text)]">
                              <span>{task.dailyStreak}</span>
                              <Flame
                                className={`w-4 h-4 ${
                                  task.dailyStreak > 0
                                    ? 'text-[var(--accent-ochre)] fill-[var(--accent-ochre)]'
                                    : 'text-[var(--text-muted)]'
                                }`}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {task.dailyStreak}-day streak
                            </p>
                          </>
                        ) : (
                          <>
                            <div className="inline-flex items-center gap-1 font-mono-tabular text-base font-bold text-[var(--accent-ochre-text)]">
                              <span>{task.weeklyStreak}w</span>
                              <Flame
                                className={`w-4 h-4 ${
                                  task.weeklyStreak > 0
                                    ? 'text-[var(--accent-ochre)] fill-[var(--accent-ochre)]'
                                    : 'text-[var(--text-muted)]'
                                }`}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)]">weekly streak</p>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex-1 min-w-0 space-y-1.5">
                        {hasDailyTarget ? (
                          <p className="text-xs font-semibold font-mono-tabular text-[var(--text-primary)]">
                            {formatAmount(task.todayProgress, task.type, task.unit)} /{' '}
                            {formatAmount(task.dailyMinimum!, task.type, task.unit)}{' '}
                            {task.type === 'DSA' ? 'completed' : 'logged'}
                          </p>
                        ) : (
                          <p className="text-xs font-semibold font-mono-tabular text-[var(--text-primary)]">
                            {task.type === 'DSA' && task.weeklyTargetType !== 'TOTAL'
                              ? `${weeklyProg} / ${task.weeklyTarget ?? 0} Optimal Hard this week`
                              : `${formatAmount(weeklyProg, task.type, task.unit)} / ${formatAmount(
                                  task.weeklyTarget ?? 0,
                                  task.type,
                                  task.unit,
                                )} this week`}
                          </p>
                        )}

                        <div className="h-2 rounded-full bg-[var(--bg-elevated)] overflow-hidden">
                          <motion.div
                            className="h-full bg-[var(--accent-jade)] rounded-full"
                            initial={false}
                            animate={{ width: `${pct}%` }}
                            transition={{
                              duration: shouldReduceMotion ? 0 : 0.25,
                              ease: 'easeOut',
                            }}
                          />
                        </div>

                        {hasDailyTarget && task.todayMet && (
                          <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-jade-text)]">
                            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                            <span>Daily minimum met</span>
                          </p>
                        )}
                        {!hasDailyTarget && task.weeklyTargetMet && (
                          <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent-jade-text)]">
                            <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                            <span>Weekly target met</span>
                          </p>
                        )}
                      </div>

                      <div className="shrink-0">
                        <WeekDots days={task.weekDays} />
                      </div>

                      <div className="hidden sm:block text-right shrink-0 pl-2">
                        {hasDailyTarget ? (
                          <>
                            <div className="inline-flex items-center gap-1 font-mono-tabular text-base font-bold text-[var(--accent-ochre-text)]">
                              <span>{task.dailyStreak}</span>
                              <Flame
                                className={`w-4 h-4 ${
                                  task.dailyStreak > 0
                                    ? 'text-[var(--accent-ochre)] fill-[var(--accent-ochre)]'
                                    : 'text-[var(--text-muted)]'
                                }`}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {task.dailyStreak}-day streak
                            </p>
                          </>
                        ) : (
                          <>
                            <div className="inline-flex items-center gap-1 font-mono-tabular text-base font-bold text-[var(--accent-ochre-text)]">
                              <span>{task.weeklyStreak}w</span>
                              <Flame
                                className={`w-4 h-4 ${
                                  task.weeklyStreak > 0
                                    ? 'text-[var(--accent-ochre)] fill-[var(--accent-ochre)]'
                                    : 'text-[var(--text-muted)]'
                                }`}
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </div>
                            <p className="text-[11px] text-[var(--text-muted)]">weekly streak</p>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="sm:hidden">
                      <Button
                        variant="outline"
                        fullWidth
                        onClick={() => {
                          setEditingEntry(null);
                          setModalTask(task);
                        }}
                      >
                        <Plus className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>Log Entry</span>
                      </Button>
                    </div>

                    {task.todayEntries.length > 0 && (
                      <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                        <p className="text-[11px] font-medium text-[var(--text-muted)]">
                          Today&apos;s entries
                        </p>
                        {task.todayEntries.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between gap-2 text-xs py-1.5 px-2.5 rounded-lg bg-[var(--bg-elevated)]"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setViewingEntry({
                                  entry,
                                  task,
                                  detail: {
                                    id: entry.id,
                                    taskName: task.name,
                                    taskType: task.type,
                                    taskUnit: task.unit,
                                    appDate: entry.appDate,
                                    questionNumber: entry.questionNumber,
                                    difficulty: entry.difficulty,
                                    status: entry.status,
                                    notes: entry.notes,
                                    imageData: entry.imageData,
                                    minutes: entry.minutes,
                                    count: entry.count,
                                    pointsAwarded: entry.pointsAwarded,
                                  },
                                })
                              }
                              className="min-w-0 font-mono-tabular text-left hover:text-[var(--accent-jade-text)] transition-colors cursor-pointer"
                              title={entry.notes ? 'Click to read full note' : 'Click to view entry'}
                            >
                              {task.type === 'DSA' ? (
                                <span>
                                  #{entry.questionNumber} &bull; {entry.difficulty} &bull;{' '}
                                  {entry.status} &bull;{' '}
                                  <strong className="text-[var(--accent-jade-text)]">
                                    +{entry.pointsAwarded} pts
                                  </strong>
                                  {entry.notes ? ' • 📝 Read note' : ''}
                                  {entry.imageData ? ' • 🖼️' : ''}
                                </span>
                              ) : task.type === 'NUMBER' ? (
                                <span>
                                  {entry.count ?? 0} logged
                                  {entry.notes ? ' • 📝 Read note' : ''}
                                </span>
                              ) : (
                                <span>
                                  {formatAmount(entry.minutes ?? 0, task.type, task.unit)} logged
                                  {entry.notes ? ' • 📝 Read note' : ''}
                                </span>
                              )}
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label="Edit entry"
                                onClick={() => {
                                  setEditingEntry(entry);
                                  setModalTask(task);
                                }}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                              </button>

                              {confirmDeleteId === entry.id ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEntry(entry.id)}
                                  className="px-2 py-1 rounded-md text-[11px] font-medium bg-[var(--accent-danger)] text-white cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  aria-label="Delete entry"
                                  onClick={() => setConfirmDeleteId(entry.id)}
                                  className="inline-flex items-center justify-center w-8 h-8 rounded-md text-[var(--text-secondary)] hover:text-[var(--accent-danger)] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <p className="text-xs text-[var(--text-secondary)] pt-1 border-t border-[var(--border-subtle)]">
                      {task.weeklyTarget != null && (
                        <>
                          Weekly target: {formatWeeklyTarget(task)}{' '}
                          <span
                            className={
                              task.weeklyTargetMet
                                ? 'text-[var(--accent-jade-text)] font-medium'
                                : 'text-[var(--text-muted)]'
                            }
                          >
                            ({task.weeklyTargetMet ? 'Met ✓' : 'Pending'})
                          </span>{' '}
                          &bull;{' '}
                        </>
                      )}
                      <span className="font-mono-tabular">{task.weeklyStreak}w</span> weekly streak
                      {hasDailyTarget && (
                        <>
                          {' '}
                          &bull; Best:{' '}
                          <span className="font-mono-tabular">
                            {task.bestDailyStreak ?? task.dailyStreak}d
                          </span>{' '}
                          &bull; <span className="font-mono-tabular">{task.leavesLeft}</span>{' '}
                          {task.leavesLeft === 1 ? 'leave' : 'leaves'} left
                        </>
                      )}
                    </p>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Community & Insights */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-[var(--text-secondary)]">
            Community &amp; Insights
          </h2>

          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Weekly Leaderboard
                </h3>
                {sidebarBoard && (
                  <p className="text-[11px] text-[var(--text-muted)]">{sidebarBoard.taskName}</p>
                )}
              </div>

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
              {leaderboardRows.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-3">
                  Join a task to see standings.
                </p>
              ) : (
                leaderboardRows.map((row, idx) => (
                  <div key={row.userId} className="flex items-center justify-between gap-3 py-1.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-4 text-xs font-mono-tabular text-[var(--text-muted)] shrink-0">
                        {idx + 1}
                      </span>
                      <div className="w-7 h-7 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] flex items-center justify-center text-[11px] font-semibold shrink-0">
                        {row.username.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                            {row.username} {row.userId === user?.id ? '(You)' : ''}
                          </p>
                          <span
                            title="Daily streak"
                            className="inline-flex items-center gap-0.5 text-[11px] font-mono-tabular font-semibold text-[#F97316] shrink-0"
                          >
                            {row.dailyStreak ?? 0}
                            <Flame className="w-3 h-3 fill-[#F97316]" aria-hidden="true" />
                          </span>
                        </div>
                        <p className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                          Today:{' '}
                          <span className={row.todayMet ? 'text-[var(--accent-jade-text)]' : ''}>
                            {sidebarBoard
                              ? formatAmount(
                                  row.todayScore ?? 0,
                                  sidebarBoard.taskType,
                                  sidebarBoard.taskUnit,
                                )
                              : row.todayScore ?? 0}
                            {row.todayMet ? ' ✓' : ''}
                          </span>
                          {row.wins > 0 && (
                            <span className="inline-flex items-center gap-1 ml-2 text-[var(--accent-jade-text)] font-sans">
                              <TrendingUp
                                className="w-3 h-3"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              {row.wins} {row.wins === 1 ? 'win' : 'wins'}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs font-semibold font-mono-tabular text-[var(--text-primary)] shrink-0">
                      {sidebarBoard
                        ? formatAmount(row.score, sidebarBoard.taskType, sidebarBoard.taskUnit)
                        : row.score}
                    </p>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Past 30 Days Activity
            </h3>
            <ActivityHeatmap
              cells={
                heatmap.length > 0
                  ? heatmap
                  : Array.from({ length: 30 }, (_, i) => ({ date: `${i}`, status: 'empty' as const }))
              }
            />
          </Card>

          <Card className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Friends Today
            </h3>
            {friendsFeed.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-2">
                No logs from your group today yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {friendsFeed.map((item) => (
                  <div key={item.id} className="py-2 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)] truncate">
                        {item.username} {item.userId === user?.id ? '(You)' : ''}
                      </span>
                      <span className="text-[11px] font-mono-tabular text-[var(--text-muted)] shrink-0">
                        {new Date(item.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-[var(--text-secondary)]">
                      <span className="font-medium text-[var(--text-primary)]">{item.taskName}</span>
                      {' • '}
                      {item.taskType === 'DSA' ? (
                        <span className="font-mono-tabular">
                          #{item.questionNumber} {item.difficulty} {item.status} (+{item.pointsAwarded} pts)
                        </span>
                      ) : item.taskType === 'NUMBER' ? (
                        <span className="font-mono-tabular">{item.count ?? 0} logged</span>
                      ) : (
                        <span className="font-mono-tabular">
                          {formatAmount(item.minutes ?? 0, item.taskType, item.taskUnit)}
                        </span>
                      )}
                      {item.hasNotes ? ' 📝' : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      {modalTask && (
        <LogEntryModal
          task={modalTask}
          todayAppDate={todayAppDate}
          scoredQuestions={scoredByTask[modalTask.id] ?? []}
          initialEntry={editingEntry}
          onClose={() => {
            setModalTask(null);
            setEditingEntry(null);
          }}
          onSaved={(pendingMsg) => {
            if (pendingMsg) {
              setCommitNotice(pendingMsg);
              setTimeout(() => setCommitNotice(null), 5000);
            }
            void loadData();
          }}
        />
      )}

      {viewingEntry && (
        <EntryDetailModal
          entry={viewingEntry.detail}
          onClose={() => setViewingEntry(null)}
          onEdit={() => {
            setEditingEntry(viewingEntry.entry);
            setModalTask(viewingEntry.task);
          }}
        />
      )}

      {showQuickPick && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowQuickPick(false);
          }}
        >
          <Card className="w-full sm:max-w-sm rounded-b-none sm:rounded-[var(--radius-card)] space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Choose Task to Log</h2>
              <button
                type="button"
                onClick={() => setShowQuickPick(false)}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="space-y-2">
              {tasks.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setShowQuickPick(false);
                    setEditingEntry(null);
                    setModalTask(t);
                  }}
                  className="w-full text-left px-3.5 py-2.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent-jade)] text-xs flex items-center justify-between cursor-pointer"
                >
                  <span className="font-semibold text-[var(--text-primary)]">{t.name}</span>
                  <span className="text-[11px] text-[var(--text-muted)]">{t.type}</span>
                </button>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
