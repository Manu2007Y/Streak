import { type FormEvent, useState } from 'react';
import { ApiError, apiFetch } from '../../api/client';
import { type TaskSummary, type TaskType, type WeeklyTargetType } from '../../types/tasks';
import { useEscapeKey } from '../../utils/useEscapeKey';
import { Button } from '../ui/Button';

interface TaskFormModalProps {
  editingTask?: TaskSummary | null;
  onClose: () => void;
  onSaved: () => void;
}

export function TaskFormModal({ editingTask, onClose, onSaved }: TaskFormModalProps) {
  useEscapeKey(onClose);
  const isEdit = Boolean(editingTask);

  const [name, setName] = useState(editingTask?.name ?? '');
  const [type, setType] = useState<TaskType>(editingTask?.type ?? 'DSA');
  const [timeUnit, setTimeUnit] = useState<'MINUTES' | 'HOURS'>(
    editingTask?.unit === 'HOURS' ? 'HOURS' : 'MINUTES',
  );

  const [enableDaily, setEnableDaily] = useState(
    editingTask ? editingTask.dailyMinimum != null : true,
  );
  const [dailyMinimum, setDailyMinimum] = useState(() => {
    if (!editingTask) return '2';
    if (editingTask.dailyMinimum == null) return editingTask.type === 'TIME' ? '30' : '2';
    return editingTask.type === 'TIME' && editingTask.unit === 'HOURS'
      ? String(Number((editingTask.dailyMinimum / 60).toFixed(2)))
      : String(editingTask.dailyMinimum);
  });
  const [leavesPerPeriod, setLeavesPerPeriod] = useState(
    editingTask ? String(editingTask.leavesPerPeriod) : '2',
  );
  const [periodWeeks, setPeriodWeeks] = useState(
    editingTask ? String(editingTask.periodWeeks) : '4',
  );

  const [enableWeekly, setEnableWeekly] = useState(
    editingTask ? editingTask.weeklyTarget != null : false,
  );
  const [weeklyTargetType, setWeeklyTargetType] = useState<WeeklyTargetType>(
    editingTask?.weeklyTargetType ?? (editingTask?.type === 'DSA' ? 'HARD_COUNT' : 'TOTAL'),
  );
  const [weeklyTarget, setWeeklyTarget] = useState(() => {
    if (!editingTask || editingTask.weeklyTarget == null) return '1';
    return editingTask.type === 'TIME' && editingTask.unit === 'HOURS'
      ? String(Number((editingTask.weeklyTarget / 60).toFixed(2)))
      : String(editingTask.weeklyTarget);
  });
  const [weeklyRequiresDaily, setWeeklyRequiresDaily] = useState(
    editingTask?.weeklyRequiresDaily ?? true,
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleTypeChange = (nextType: TaskType) => {
    setType(nextType);
    if (nextType === 'DSA') {
      setDailyMinimum('2');
      setWeeklyTargetType('HARD_COUNT');
      setWeeklyTarget('1');
    } else if (nextType === 'NUMBER') {
      setDailyMinimum('50');
      setWeeklyTargetType('TOTAL');
      setWeeklyTarget('300');
    } else {
      setDailyMinimum(timeUnit === 'HOURS' ? '1' : '30');
      setWeeklyTargetType('TOTAL');
      setWeeklyTarget(timeUnit === 'HOURS' ? '5' : '300');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!enableDaily && !enableWeekly) {
      setError('Enable at least a Daily Target or a Weekly Target.');
      return;
    }

    setSaving(true);
    try {
      const unit = type === 'DSA' ? 'POINTS' : type === 'NUMBER' ? 'COUNT' : timeUnit;
      const payload = {
        name: name.trim(),
        ...(isEdit ? {} : { type }),
        ...(type === 'TIME' ? { unit } : isEdit ? {} : { unit }),
        dailyMinimum: enableDaily ? Number(dailyMinimum) : null,
        weeklyTarget: enableWeekly ? Number(weeklyTarget) : null,
        weeklyTargetType: enableWeekly
          ? type === 'DSA'
            ? weeklyTargetType
            : 'TOTAL'
          : null,
        weeklyRequiresDaily: enableDaily && enableWeekly ? weeklyRequiresDaily : true,
        leavesPerPeriod: enableDaily ? Number(leavesPerPeriod) : 0,
        periodWeeks: enableDaily ? Number(periodWeeks) : 1,
      };

      if (editingTask) {
        await apiFetch(`/tasks/${editingTask.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/tasks', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="task-modal-title" className="text-base font-bold">
            {isEdit ? 'Edit Task' : 'Create Task'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            Close
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-3 py-2 text-xs text-[var(--accent-danger)]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              Task name
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Daily DSA, Reading, Push ups"
              className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
            />
          </div>

          {!isEdit && (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Type
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['DSA', 'TIME', 'NUMBER'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleTypeChange(t)}
                    className={`h-10 rounded-lg text-xs font-medium border cursor-pointer ${
                      type === t
                        ? 'bg-[var(--accent-jade)] text-white border-transparent'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                    }`}
                  >
                    {t === 'DSA' ? 'DSA' : t === 'TIME' ? 'Time' : 'Number'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {type === 'TIME' && (
            <div className="space-y-1">
              <label className="block text-xs font-medium text-[var(--text-secondary)]">
                Unit
              </label>
              <select
                value={timeUnit}
                onChange={(e) => setTimeUnit(e.target.value as 'MINUTES' | 'HOURS')}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                <option value="MINUTES">Minutes</option>
                <option value="HOURS">Hours</option>
              </select>
            </div>
          )}

          {/* Daily Target Section */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Daily Target
              </span>
              <input
                type="checkbox"
                checked={enableDaily}
                onChange={(e) => setEnableDaily(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent-jade)]"
              />
            </label>

            {enableDaily && (
              <div className="space-y-3 pt-1">
                <div className="space-y-1">
                  <label className="block text-xs text-[var(--text-secondary)]">
                    Daily minimum (
                    {type === 'DSA'
                      ? 'points'
                      : type === 'NUMBER'
                        ? 'count'
                        : timeUnit.toLowerCase()}
                    )
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0.1}
                    required
                    value={dailyMinimum}
                    onChange={(e) => setDailyMinimum(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="block text-xs text-[var(--text-secondary)]">
                      Leaves allowed
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={14}
                      required
                      value={leavesPerPeriod}
                      onChange={(e) => setLeavesPerPeriod(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs text-[var(--text-secondary)]">
                      Every N weeks
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      required
                      value={periodWeeks}
                      onChange={(e) => setPeriodWeeks(e.target.value)}
                      className="w-full h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Weekly Target Section */}
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-3">
            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Weekly Target
              </span>
              <input
                type="checkbox"
                checked={enableWeekly}
                onChange={(e) => setEnableWeekly(e.target.checked)}
                className="w-4 h-4 accent-[var(--accent-jade)]"
              />
            </label>

            {enableWeekly && (
              <div className="space-y-3 pt-1">
                {type === 'DSA' && (
                  <div className="space-y-1">
                    <label className="block text-xs text-[var(--text-secondary)]">
                      Weekly target type
                    </label>
                    <select
                      value={weeklyTargetType}
                      onChange={(e) => setWeeklyTargetType(e.target.value as WeeklyTargetType)}
                      className="w-full h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
                    >
                      <option value="HARD_COUNT">Optimal Hard questions / week</option>
                      <option value="TOTAL">Total weekly points</option>
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-xs text-[var(--text-secondary)]">
                    Weekly goal (
                    {type === 'DSA'
                      ? weeklyTargetType === 'HARD_COUNT'
                        ? 'Optimal Hard questions'
                        : 'points'
                      : type === 'NUMBER'
                        ? 'total count'
                        : `total ${timeUnit.toLowerCase()}`}
                    )
                  </label>
                  <input
                    type="number"
                    step="any"
                    min={0.1}
                    required
                    value={weeklyTarget}
                    onChange={(e) => setWeeklyTarget(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                  />
                </div>

                {enableDaily && (
                  <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={weeklyRequiresDaily}
                      onChange={(e) => setWeeklyRequiresDaily(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[var(--accent-jade)]"
                    />
                    <span>Weekly streak requires completing all daily targets</span>
                  </label>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Task'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
