import {
  AlertCircle,
  BookOpen,
  Code2,
  Hash,
  Pencil,
  Plus,
  Timer,
  Trash2,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, apiFetch, getCached } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { TaskFormModal } from '../components/tasks/TaskFormModal';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { Skeleton } from '../components/ui/Skeleton';
import {
  formatAmount,
  formatWeeklyTarget,
  getTaskCadenceLabel,
  type TaskSummary,
} from '../types/tasks';

export function TasksPage() {
  const { user } = useAuth();
  const cachedTasks = getCached<{ tasks: TaskSummary[] }>('/tasks');
  const [tasks, setTasks] = useState<TaskSummary[]>(cachedTasks?.tasks ?? []);
  const [loading, setLoading] = useState(!cachedTasks);
  const [error, setError] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [leaveTarget, setLeaveTarget] = useState<TaskSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TaskSummary | null>(null);
  const [editingTask, setEditingTask] = useState<TaskSummary | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const loadTasks = async (showSpinner = false) => {
    if (showSpinner && tasks.length === 0) setLoading(true);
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
    void loadTasks(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const handleDeleteTask = async (taskId: string) => {
    setError(null);
    setBusyTaskId(taskId);
    try {
      await apiFetch(`/tasks/${taskId}`, { method: 'DELETE' });
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete task');
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">Group Tasks</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Join existing tasks or create one with flexible daily and weekly targets.
          </p>
        </div>

        <Button
          onClick={() => {
            setEditingTask(null);
            setShowCreate(true);
          }}
        >
          <Plus className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          <span>Create Task</span>
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-4 py-3 flex items-center gap-2 text-xs text-[var(--accent-danger)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3].map((n) => (
            <Card key={n} className="space-y-3">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-56" />
              <Skeleton className="h-9 w-24" />
            </Card>
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <Card className="py-12 text-center space-y-3">
          <BookOpen className="w-6 h-6 mx-auto text-[var(--text-muted)]" strokeWidth={1.75} />
          <p className="text-sm font-semibold">No tasks created yet</p>
          <p className="text-xs text-[var(--text-secondary)]">
            Create the first task for your friend group.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {tasks.map((task) => {
            const busy = busyTaskId === task.id;
            const canManage = task.creator.id === user?.id || user?.role === 'ADMIN';
            return (
              <Card key={task.id} className="flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      to={`/tasks/${task.id}`}
                      className="text-base font-semibold text-[var(--text-primary)] hover:underline underline-offset-4"
                    >
                      {task.name}
                    </Link>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                          task.dailyMinimum != null
                            ? 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                            : 'bg-[var(--accent-slate-soft)] border-[var(--accent-slate)]/35 text-[var(--accent-slate-text)]'
                        }`}
                      >
                        {getTaskCadenceLabel(task)}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      {task.type === 'DSA' ? (
                        <Code2 className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      ) : task.type === 'NUMBER' ? (
                        <Hash className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Timer className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      )}
                        <span>{task.type}</span>
                      </span>
                    </div>
                  </div>

                  <div className="text-xs text-[var(--text-secondary)] space-y-1">
                    {task.dailyMinimum != null ? (
                      <p>
                        Daily minimum:{' '}
                        <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                          {formatAmount(task.dailyMinimum, task.type, task.unit)}
                        </span>
                      </p>
                    ) : (
                      <p className="text-[var(--text-muted)]">No daily minimum (weekly only)</p>
                    )}
                    <p>
                      Weekly target:{' '}
                      <span className="font-medium text-[var(--text-primary)]">
                        {formatWeeklyTarget(task)}
                      </span>
                    </p>
                    {task.dailyMinimum != null && (
                      <p>
                        Leave allowance:{' '}
                        <span className="font-mono-tabular font-medium text-[var(--text-primary)]">
                          {task.leavesPerPeriod} leaves / {task.periodWeeks} weeks
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                    <Users className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span className="font-mono-tabular">
                      {task.memberCount} {task.memberCount === 1 ? 'member' : 'members'}
                    </span>
                    <span>&bull; by {task.creator.username}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    {canManage && (
                      <>
                        <button
                          type="button"
                          aria-label={`Edit ${task.name}`}
                          onClick={() => {
                            setEditingTask(task);
                            setShowCreate(true);
                          }}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${task.name}`}
                          onClick={() => setDeleteTarget(task)}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-danger)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      </>
                    )}

                    {task.isMember ? (
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => setLeaveTarget(task)}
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
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {showCreate && (
        <TaskFormModal
          editingTask={editingTask}
          onClose={() => {
            setShowCreate(false);
            setEditingTask(null);
          }}
          onSaved={() => void loadTasks()}
        />
      )}

      {leaveTarget && (
        <ConfirmModal
          title={`Leave "${leaveTarget.name}"?`}
          description="Your past activity is kept. Re-joining on the same day or the next day continues your streak."
          confirmLabel="Leave Task"
          busy={busyTaskId === leaveTarget.id}
          onCancel={() => setLeaveTarget(null)}
          onConfirm={() => {
            const targetId = leaveTarget.id;
            setLeaveTarget(null);
            void handleLeave(targetId);
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmModal
          title={`Delete "${deleteTarget.name}"?`}
          description="This permanently deletes the task and all its entries and streaks for every member. This cannot be undone."
          confirmLabel="Delete Task"
          busy={busyTaskId === deleteTarget.id}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            const targetId = deleteTarget.id;
            setDeleteTarget(null);
            void handleDeleteTask(targetId);
          }}
        />
      )}
    </div>
  );
}
