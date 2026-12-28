import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Plus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, apiFetch } from '../api/client';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Skeleton } from '../components/ui/Skeleton';
import {
  formatAmount,
  formatWeeklyTarget,
  type TaskSummary,
  type TaskType,
  type TaskUnit,
} from '../types/tasks';

export function TasksPage() {
  const [tasks, setTasks] = useState<TaskSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<TaskType>('DSA');
  const [timeUnit, setTimeUnit] = useState<'MINUTES' | 'HOURS'>('MINUTES');
  const [dailyMinimum, setDailyMinimum] = useState('2');
  const [weeklyTarget, setWeeklyTarget] = useState('');
  const [leavesPerPeriod, setLeavesPerPeriod] = useState('2');
  const [periodWeeks, setPeriodWeeks] = useState('4');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const loadTasks = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ tasks: TaskSummary[] }>('/tasks');
      setTasks(res.tasks);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load tasks');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTasks();
  }, []);

  const handleJoin = async (taskId: string) => {
    setError(null);
    setBusyTaskId(taskId);
    try {
      await apiFetch(`/tasks/${taskId}/join`, { method: 'POST' });
      await loadTasks();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not join task');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleLeave = async (taskId: string) => {
    setError(null);
    setBusyTaskId(taskId);
    try {
      await apiFetch(`/tasks/${taskId}/leave`, { method: 'POST' });
      await loadTasks();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not leave task');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);

    const minNum = Number(dailyMinimum);
    const weeklyNum = type === 'TIME' && weeklyTarget.trim() !== '' ? Number(weeklyTarget) : null;
    const leavesNum = Number(leavesPerPeriod);
    const weeksNum = Number(periodWeeks);

    try {
      const res = await apiFetch<{ task: TaskSummary }>('/tasks', {
        method: 'POST',
        body: JSON.stringify({
          name,
          type,
          unit: type === 'DSA' ? 'POINTS' : timeUnit,
          dailyMinimum: minNum,
          weeklyTarget: weeklyNum,
          leavesPerPeriod: leavesNum,
          periodWeeks: weeksNum,
        }),
      });
      setTasks((prev) => [...prev, res.task]);
      setShowCreate(false);
      setName('');
      setDailyMinimum('2');
      setWeeklyTarget('');
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : 'Failed to create task');
    } finally {
      setCreating(false);
    }
  };

  const previewUnit: TaskUnit = type === 'DSA' ? 'POINTS' : timeUnit;
  const previewDailyText =
    type === 'DSA'
      ? `${dailyMinimum || '0'} pts / day`
      : `${dailyMinimum || '0'} ${timeUnit === 'HOURS' ? 'hrs' : 'min'} / day`;

  const previewWeeklyText =
    type === 'DSA'
      ? '1 Optimal Hard question / week'
      : weeklyTarget.trim()
        ? `At least one ${weeklyTarget} ${timeUnit === 'HOURS' ? 'hr' : 'min'} day / week`
        : 'No weekly target';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">Tasks</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Join an existing task or create a new one. Rules lock once created.
          </p>
        </div>

        <Button
          variant="primary"
          onClick={() => {
            setCreateError(null);
            setShowCreate(true);
          }}
        >
          <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          <span>Create Task</span>
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-4 py-3 flex items-center gap-2 text-xs sm:text-sm text-[var(--accent-danger)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <Card key={n} className="space-y-4">
              <Skeleton className="h-5 w-40" />
              <div className="grid grid-cols-3 gap-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
              <Skeleton className="h-9 w-24 ml-auto" />
            </Card>
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <Card className="py-12 text-center space-y-3">
          <p className="text-sm font-semibold">No tasks yet</p>
          <p className="text-xs text-[var(--text-secondary)]">
            Create the first task for your friend group to start tracking streaks.
          </p>
          <div className="pt-1">
            <Button variant="primary" onClick={() => setShowCreate(true)}>
              <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Create Task</span>
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tasks.map((task) => {
            const busy = busyTaskId === task.id;
            return (
              <Card key={task.id} className="flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        to={`/tasks/${task.id}`}
                        className="text-base font-semibold text-[var(--text-primary)] hover:underline underline-offset-4 truncate block"
                      >
                        {task.name}
                      </Link>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        Created by {task.creator.username}
                      </p>
                    </div>

                    {task.isMember ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--accent-jade-soft)] text-[var(--accent-jade-text)] border border-[var(--accent-jade)]/30 shrink-0">
                        <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                        <span>Joined</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-subtle)] shrink-0">
                        {task.type}
                      </span>
                    )}
                  </div>

                  {/* Rules Grid */}
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-[10px] bg-[var(--bg-elevated)] px-3 py-2">
                      <p className="text-[11px] text-[var(--text-muted)]">Daily min</p>
                      <p className="font-mono-tabular font-semibold mt-0.5">
                        {formatAmount(task.dailyMinimum, task.type, task.unit)}
                      </p>
                    </div>

                    <div className="rounded-[10px] bg-[var(--bg-elevated)] px-3 py-2">
                      <p className="text-[11px] text-[var(--text-muted)]">Weekly</p>
                      <p className="font-medium truncate mt-0.5" title={formatWeeklyTarget(task)}>
                        {formatWeeklyTarget(task)}
                      </p>
                    </div>

                    <div className="rounded-[10px] bg-[var(--bg-elevated)] px-3 py-2">
                      <p className="text-[11px] text-[var(--text-muted)]">Leaves</p>
                      <p className="font-mono-tabular font-semibold mt-0.5">
                        {task.leavesPerPeriod} / {task.periodWeeks}w
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
                  <Link
                    to={`/tasks/${task.id}`}
                    className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <Users className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span className="font-mono-tabular">
                      {task.memberCount} {task.memberCount === 1 ? 'member' : 'members'}
                    </span>
                  </Link>

                  {task.isMember ? (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => handleLeave(task.id)}
                    >
                      {busy ? 'Leaving...' : 'Leave'}
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      disabled={busy}
                      onClick={() => handleJoin(task.id)}
                    >
                      {busy ? 'Joining...' : 'Join'}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Task Modal */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-task-title"
        >
          <Card className="w-full sm:max-w-lg rounded-b-none sm:rounded-[var(--radius-card)] max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between">
              <h2 id="create-task-title" className="text-lg font-bold tracking-tight">
                Create Task
              </h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Close"
                className="inline-flex items-center justify-center w-11 h-11 -mr-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[var(--accent-danger)]"
              >
                <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreate} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="task-name" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Task Name
                </label>
                <input
                  id="task-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. DSA Practice"
                  className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm focus:outline-none focus:border-[var(--accent-jade)]"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">Type</span>
                <div className="grid grid-cols-2 gap-2">
                  {(['DSA', 'TIME'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setType(t);
                        if (t === 'DSA') setDailyMinimum('2');
                        else setDailyMinimum(timeUnit === 'HOURS' ? '1' : '45');
                      }}
                      className={`min-h-[44px] rounded-[var(--radius-control)] text-xs font-medium border cursor-pointer transition-colors ${
                        type === t
                          ? 'bg-[var(--accent-jade)] text-white border-transparent'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                      }`}
                    >
                      {t === 'DSA' ? 'DSA (Points)' : 'Time-based'}
                    </button>
                  ))}
                </div>
              </div>

              {type === 'TIME' && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">Unit</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['MINUTES', 'HOURS'] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setTimeUnit(u)}
                        className={`min-h-[44px] rounded-[var(--radius-control)] text-xs font-medium border cursor-pointer transition-colors ${
                          timeUnit === u
                            ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-strong)]'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] border-[var(--border-subtle)]'
                        }`}
                      >
                        {u === 'MINUTES' ? 'Minutes' : 'Hours'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="daily-min" className="block text-xs font-medium text-[var(--text-secondary)]">
                  Daily Minimum ({previewUnit.toLowerCase()})
                </label>
                <input
                  id="daily-min"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="1"
                  required
                  value={dailyMinimum}
                  onChange={(e) => setDailyMinimum(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
                />
              </div>

              {type === 'TIME' ? (
                <div className="space-y-1.5">
                  <label htmlFor="weekly-target" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Optional Weekly Target ({timeUnit.toLowerCase()} in at least one day)
                  </label>
                  <input
                    id="weekly-target"
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="1"
                    value={weeklyTarget}
                    onChange={(e) => setWeeklyTarget(e.target.value)}
                    placeholder="Leave blank for no weekly target"
                    className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
                  />
                </div>
              ) : (
                <div className="rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)]">
                  Weekly target: <strong className="text-[var(--text-primary)]">1 Optimal Hard question</strong> (always on for DSA)
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="leaves-count" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Leaves Allowed
                  </label>
                  <input
                    id="leaves-count"
                    type="number"
                    inputMode="numeric"
                    min="0"
                    max="14"
                    required
                    value={leavesPerPeriod}
                    onChange={(e) => setLeavesPerPeriod(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="period-weeks" className="block text-xs font-medium text-[var(--text-secondary)]">
                    Every N Weeks
                  </label>
                  <input
                    id="period-weeks"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="12"
                    required
                    value={periodWeeks}
                    onChange={(e) => setPeriodWeeks(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
                  />
                </div>
              </div>

              {/* Rules Summary Preview */}
              <div className="rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Lock className="w-3.5 h-3.5 text-[var(--accent-ochre-text)]" strokeWidth={1.75} aria-hidden="true" />
                  <span>Rules Summary (locked after saving)</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Daily minimum: <span className="font-mono-tabular text-[var(--text-primary)]">{previewDailyText}</span>
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Weekly target: <span className="text-[var(--text-primary)]">{previewWeeklyText}</span>
                </p>
                <p className="text-xs text-[var(--text-secondary)]">
                  Leave allowance:{' '}
                  <span className="font-mono-tabular text-[var(--text-primary)]">
                    {leavesPerPeriod || '0'} leaves per {periodWeeks || '1'} weeks
                  </span>
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={creating}>
                  {creating ? 'Creating...' : 'Save Task'}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
