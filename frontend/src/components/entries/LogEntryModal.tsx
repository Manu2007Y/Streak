import { AlertTriangle, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../../api/client';
import {
  type DsaDifficulty,
  type DsaStatus,
  type EntryItem,
} from '../../types/entries';
import { type TaskSummary } from '../../types/tasks';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface LogEntryModalProps {
  task: TaskSummary;
  todayAppDate: string;
  scoredQuestions: number[];
  initialEntry?: EntryItem | null;
  onClose: () => void;
  onSaved: () => void;
}

const DIFF_POINTS: Record<DsaDifficulty, number> = {
  EASY: 1,
  MEDIUM: 2,
  HARD: 3,
};

export function LogEntryModal({
  task,
  todayAppDate,
  scoredQuestions,
  initialEntry,
  onClose,
  onSaved,
}: LogEntryModalProps) {
  const isEdit = Boolean(initialEntry);
  const isDsa = task.type === 'DSA';

  const [appDate, setAppDate] = useState(initialEntry?.appDate ?? todayAppDate);
  const [questionNumber, setQuestionNumber] = useState(
    initialEntry?.questionNumber != null ? String(initialEntry.questionNumber) : '',
  );
  const [difficulty, setDifficulty] = useState<DsaDifficulty>(
    initialEntry?.difficulty ?? 'MEDIUM',
  );
  const [status, setStatus] = useState<DsaStatus>(initialEntry?.status ?? 'OPTIMAL');

  const initialTimeAmount =
    initialEntry?.minutes != null
      ? task.unit === 'HOURS'
        ? String(Number((initialEntry.minutes / 60).toFixed(2)))
        : String(initialEntry.minutes)
      : '';
  const [amount, setAmount] = useState(initialTimeAmount);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const parsedQ = Number(questionNumber);
  const isRepeatQuestion =
    isDsa &&
    Number.isInteger(parsedQ) &&
    parsedQ > 0 &&
    scoredQuestions.includes(parsedQ) &&
    !(isEdit && initialEntry?.questionNumber === parsedQ && (initialEntry?.pointsAwarded ?? 0) > 0);

  const isLateEntry = appDate < todayAppDate;

  const previewPoints =
    status !== 'OPTIMAL' || isRepeatQuestion ? 0 : DIFF_POINTS[difficulty];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const payload = isDsa
        ? {
            ...(isEdit ? {} : { taskId: task.id }),
            appDate,
            questionNumber: Number(questionNumber),
            difficulty,
            status,
          }
        : {
            ...(isEdit ? {} : { taskId: task.id }),
            appDate,
            amount: Number(amount),
          };

      if (isEdit && initialEntry) {
        await apiFetch(`/entries/${initialEntry.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/entries', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }

      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save entry');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-entry-title"
    >
      <Card className="w-full sm:max-w-md rounded-b-none sm:rounded-[var(--radius-card)] max-h-[90vh] overflow-y-auto space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 id="log-entry-title" className="text-lg font-bold tracking-tight">
              {isEdit ? 'Edit Entry' : 'Log Entry'}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">{task.name}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex items-center justify-center w-11 h-11 -mr-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-3.5 py-2.5 text-xs text-[var(--accent-danger)]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isDsa ? (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="question-number"
                  className="block text-xs font-medium text-[var(--text-secondary)]"
                >
                  Question Number
                </label>
                <input
                  id="question-number"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  required
                  autoFocus
                  value={questionNumber}
                  onChange={(e) => setQuestionNumber(e.target.value)}
                  placeholder="e.g. 189"
                  className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Difficulty
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(['EASY', 'MEDIUM', 'HARD'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`min-h-[44px] rounded-[var(--radius-control)] text-xs font-medium border cursor-pointer transition-colors ${
                        difficulty === d
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--accent-jade)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                      }`}
                    >
                      {d === 'EASY' ? 'Easy (1)' : d === 'MEDIUM' ? 'Medium (2)' : 'Hard (3)'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Status
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(['OPTIMAL', 'SOLVED'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatus(s)}
                      className={`min-h-[44px] rounded-[var(--radius-control)] text-xs font-medium border cursor-pointer transition-colors ${
                        status === s
                          ? 'bg-[var(--accent-jade)] text-white border-transparent'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                      }`}
                    >
                      {s === 'OPTIMAL' ? 'Optimal' : 'Solved (0 pts)'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-[10px] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-xs">
                <span className="text-[var(--text-secondary)]">Points preview</span>
                <span className="font-mono-tabular font-semibold text-[var(--accent-jade-text)]">
                  +{previewPoints} {previewPoints === 1 ? 'pt' : 'pts'}
                </span>
              </div>

              {isRepeatQuestion && (
                <div className="rounded-[10px] border border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-soft)] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[var(--accent-ochre-text)]">
                  <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Already scored &mdash; this question will log for 0 pts.</span>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor="time-amount"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Time spent ({task.unit === 'HOURS' ? 'hours' : 'minutes'})
              </label>
              <input
                id="time-amount"
                type="number"
                inputMode="decimal"
                step="any"
                min={0.1}
                required
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={task.unit === 'HOURS' ? 'e.g. 1.5' : 'e.g. 45'}
                className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="entry-date"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              App Date (5:30 AM IST boundary)
            </label>
            <input
              id="entry-date"
              type="date"
              min={task.joinDate ?? undefined}
              max={todayAppDate}
              value={appDate}
              onChange={(e) => setAppDate(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
            />
          </div>

          {isLateEntry && (
            <div className="rounded-[10px] border border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-soft)] px-3.5 py-2.5 flex items-center gap-2 text-xs text-[var(--accent-ochre-text)]">
              <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Late entry &mdash; this will not repair your streak.</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Saving...' : isEdit ? 'Update Entry' : 'Save Entry'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
