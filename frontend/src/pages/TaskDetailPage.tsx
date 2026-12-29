import { AlertCircle, ArrowLeft, Pencil, Trash2, Users } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, apiFetch, getCached } from '../api/client';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { formatAmount, formatWeeklyTarget, type TaskDetail } from '../types/tasks';

export function TaskDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const cachedTask = id ? getCached<{ task: TaskDetail }>(`/tasks/${id}`)?.task ?? null : null;
  const [task, setTask] = useState<TaskDetail | null>(cachedTask);
  const [loading, setLoading] = useState(!cachedTask);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [showEdit, setShowEdit] = useState(false);
  const [editName, setEditName] = useState('');
  const [editTimeUnit, setEditTimeUnit] = useState<'MINUTES' | 'HOURS'>('MINUTES');
  const [editDailyMinimum, setEditDailyMinimum] = useState('');
  const [editLeavesPerPeriod, setEditLeavesPerPeriod] = useState('');
  const [editPeriodWeeks, setEditPeriodWeeks] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const loadTask = async () => {
    if (!id) return;
    if (!getCached(`/tasks/${id}`)) setLoading(true);
    try {
      const res = await apiFetch<{ task: TaskDetail }>(`/tasks/${id}`);
      setTask(res.task);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load task');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleToggleMembership = async () => {
    if (!task) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/tasks/${task.id}/${task.isMember ? 'leave' : 'join'}`, { method: 'POST' });
      await loadTask();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const openEdit = () => {
    if (!task) return;
    setEditError(null);
    setEditName(task.name);
    setEditTimeUnit(task.unit === 'HOURS' ? 'HOURS' : 'MINUTES');
    setEditDailyMinimum(
      task.type === 'TIME' && task.unit === 'HOURS'
        ? String(Number((task.dailyMinimum / 60).toFixed(2)))
        : String(task.dailyMinimum),
    );
    setEditLeavesPerPeriod(String(task.leavesPerPeriod));
    setEditPeriodWeeks(String(task.periodWeeks));
    setShowEdit(true);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!task) return;
    setEditError(null);
    setSavingEdit(true);
    try {
      const unit =
        task.type === 'DSA' ? 'POINTS' : task.type === 'NUMBER' ? 'COUNT' : editTimeUnit;
      await apiFetch(`/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName.trim(),
          unit,
          dailyMinimum: Number(editDailyMinimum),
          leavesPerPeriod: Number(editLeavesPerPeriod),
          periodWeeks: Number(editPeriodWeeks),
        }),
      });
      setShowEdit(false);
      await loadTask();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Could not update task');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!task) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/tasks/${task.id}`, { method: 'DELETE' });
      navigate('/tasks');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete task');
      setBusy(false);
    }
  };

  if (loading) {
    return <p className="text-xs text-[var(--text-muted)] py-8">Loading task...</p>;
  }

  if (!task) {
    return (
      <Card className="py-10 text-center space-y-3">
        <p className="text-sm font-semibold">{error ?? 'Task not found'}</p>
        <Link to="/tasks" className="text-xs text-[var(--accent-jade-text)] hover:underline">
          Back to Tasks
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        to="/tasks"
        className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
        <span>Back to Tasks</span>
      </Link>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-4 py-3 flex items-center gap-2 text-xs text-[var(--accent-danger)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <Card className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">{task.name}</h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Created by {task.creator.username}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label={`Edit ${task.name}`}
              disabled={busy}
              onClick={openEdit}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
            >
              <Pencil className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={`Delete ${task.name}`}
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent-danger)] hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>

            <Button
              variant={task.isMember ? 'outline' : 'primary'}
              disabled={busy}
              onClick={() => {
                if (task.isMember) {
                  setConfirmLeave(true);
                } else {
                  void handleToggleMembership();
                }
              }}
            >
              {busy ? 'Updating...' : task.isMember ? 'Leave Task' : 'Join Task'}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-[10px] bg-[var(--bg-elevated)] px-3.5 py-2.5">
            <p className="text-[11px] text-[var(--text-muted)]">Daily Minimum</p>
            <p className="font-mono-tabular font-semibold mt-0.5">
              {formatAmount(task.dailyMinimum, task.type, task.unit)}
            </p>
          </div>

          <div className="rounded-[10px] bg-[var(--bg-elevated)] px-3.5 py-2.5">
            <p className="text-[11px] text-[var(--text-muted)]">Weekly Target</p>
            <p className="font-medium mt-0.5">{formatWeeklyTarget(task)}</p>
          </div>

          <div className="rounded-[10px] bg-[var(--bg-elevated)] px-3.5 py-2.5">
            <p className="text-[11px] text-[var(--text-muted)]">Leave Allowance</p>
            <p className="font-mono-tabular font-semibold mt-0.5">
              {task.leavesPerPeriod} leaves / {task.periodWeeks} weeks
            </p>
          </div>
        </div>
      </Card>

      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-sm font-semibold">Members</h2>
          </div>
          <span className="text-xs font-mono-tabular text-[var(--text-muted)]">
            {task.members.length} active
          </span>
        </div>

        <div className="divide-y divide-[var(--border-subtle)]">
          {task.members.map((m) => (
            <div key={m.userId} className="py-2.5 flex items-center justify-between text-xs sm:text-sm">
              <span className="font-medium">{m.username}</span>
              <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                Joined {m.joinDate}
              </span>
            </div>
          ))}
        </div>
      </Card>

      {confirmLeave && (
        <ConfirmModal
          title={`Leave "${task.name}"?`}
          description="Your past activity is kept. Re-joining on the same day or the next day continues your streak."
          confirmLabel="Leave Task"
          busy={busy}
          onCancel={() => setConfirmLeave(false)}
          onConfirm={() => {
            setConfirmLeave(false);
            void handleToggleMembership();
          }}
        />
      )}

      {confirmDelete && (
        <ConfirmModal
          title={`Delete "${task.name}"?`}
          description="This permanently deletes the task and all its entries and streaks for every member. This cannot be undone."
          confirmLabel="Delete Task"
          busy={busy}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            setConfirmDelete(false);
            void handleDelete();
          }}
        />
      )}

      {showEdit && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-task-title"
        >
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
            <h2 id="edit-task-title" className="text-base font-bold">
              Edit Task
            </h2>

            {editError && (
              <div
                role="alert"
                className="rounded-lg border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-3 py-2 text-xs text-[var(--accent-danger)]"
              >
                {editError}
              </div>
            )}

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Task name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>

              {task.type === 'TIME' && (
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Unit
                  </label>
                  <select
                    value={editTimeUnit}
                    onChange={(e) => setEditTimeUnit(e.target.value as 'MINUTES' | 'HOURS')}
                    className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                  >
                    <option value="MINUTES">Minutes</option>
                    <option value="HOURS">Hours</option>
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-medium text-[var(--text-secondary)]">
                  Daily minimum (
                  {task.type === 'DSA'
                    ? 'points'
                    : task.type === 'NUMBER'
                      ? 'count'
                      : editTimeUnit.toLowerCase()}
                  )
                </label>
                <input
                  type="number"
                  step="any"
                  min={0.1}
                  required
                  value={editDailyMinimum}
                  onChange={(e) => setEditDailyMinimum(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Leaves allowed
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={editLeavesPerPeriod}
                    onChange={(e) => setEditLeavesPerPeriod(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Every N weeks
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editPeriodWeeks}
                    onChange={(e) => setEditPeriodWeeks(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowEdit(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={savingEdit}>
                  {savingEdit ? 'Saving...' : 'Save Changes'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
