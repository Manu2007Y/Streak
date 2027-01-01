import { AlertTriangle, ImagePlus, Maximize2, Minimize2, Trash2, X } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../../api/client';
import {
  type DsaDifficulty,
  type DsaStatus,
  type EntryItem,
} from '../../types/entries';
import { type TaskSummary } from '../../types/tasks';
import { useEscapeKey } from '../../utils/useEscapeKey';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface LogEntryModalProps {
  task: TaskSummary;
  todayAppDate: string;
  scoredQuestions: number[];
  initialEntry?: EntryItem | null;
  onClose: () => void;
  onSaved: (pendingMessage?: string) => void;
}

const DIFF_POINTS: Record<DsaDifficulty, number> = {
  EASY: 1,
  MEDIUM: 2,
  HARD: 3,
};

async function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const maxDim = 1200;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function LogEntryModal({
  task,
  todayAppDate,
  scoredQuestions,
  initialEntry,
  onClose,
  onSaved,
}: LogEntryModalProps) {
  useEscapeKey(onClose);
  const isEdit = Boolean(initialEntry);
  const isDsa = task.type === 'DSA';
  const isNumber = task.type === 'NUMBER';

  const [commitMessage, setCommitMessage] = useState('');

  const [appDate, setAppDate] = useState(initialEntry?.appDate ?? todayAppDate);
  const [questionNumber, setQuestionNumber] = useState(
    initialEntry?.questionNumber != null ? String(initialEntry.questionNumber) : '',
  );
  const [difficulty, setDifficulty] = useState<DsaDifficulty>(
    initialEntry?.difficulty ?? 'MEDIUM',
  );
  const [status, setStatus] = useState<DsaStatus>(initialEntry?.status ?? 'OPTIMAL');
  const [notes, setNotes] = useState(initialEntry?.notes ?? '');
  const [notesExpanded, setNotesExpanded] = useState(false);
  const [imageData, setImageData] = useState<string | null>(initialEntry?.imageData ?? null);

  const initialCount =
    isNumber && initialEntry?.count != null ? String(initialEntry.count) : '';
  const [amount, setAmount] = useState(initialCount);

  const [hours, setHours] = useState(
    !isDsa && !isNumber && initialEntry?.minutes != null
      ? String(Math.floor(initialEntry.minutes / 60))
      : '',
  );
  const [minutes, setMinutes] = useState(
    !isDsa && !isNumber && initialEntry?.minutes != null
      ? String(initialEntry.minutes % 60)
      : '',
  );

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

  const handleImageSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressImageToDataUrl(file);
      setImageData(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load image');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const parsedHours = hours.trim() === '' ? 0 : Number(hours);
      const parsedMinutes = minutes.trim() === '' ? 0 : Number(minutes);

      if (!isDsa && !isNumber && parsedHours * 60 + parsedMinutes < 1) {
        setError('Please enter at least 1 minute.');
        setSubmitting(false);
        return;
      }

      const requiresCommit =
        appDate < todayAppDate ||
        (isEdit && Boolean(initialEntry && initialEntry.appDate < todayAppDate));

      if (requiresCommit && commitMessage.trim().length < 3) {
        setError('Please enter a commit message (at least 3 characters) for past dates.');
        setSubmitting(false);
        return;
      }

      const payload = isDsa
        ? {
            ...(isEdit ? {} : { taskId: task.id }),
            appDate,
            questionNumber: Number(questionNumber),
            difficulty,
            status,
            notes: notes.trim() ? notes.trim() : null,
            imageData: imageData ?? null,
            ...(requiresCommit ? { commitMessage: commitMessage.trim() } : {}),
          }
        : isNumber
          ? {
              ...(isEdit ? {} : { taskId: task.id }),
              appDate,
              amount: Number(amount),
              notes: notes.trim() ? notes.trim() : null,
              ...(requiresCommit ? { commitMessage: commitMessage.trim() } : {}),
            }
          : {
              ...(isEdit ? {} : { taskId: task.id }),
              appDate,
              hours: parsedHours,
              minutes: parsedMinutes,
              notes: notes.trim() ? notes.trim() : null,
              ...(requiresCommit ? { commitMessage: commitMessage.trim() } : {}),
            };

      const res =
        isEdit && initialEntry
          ? await apiFetch<{ pendingCommit?: { id: string } }>(`/entries/${initialEntry.id}`, {
              method: 'PATCH',
              body: JSON.stringify(payload),
            })
          : await apiFetch<{ pendingCommit?: { id: string } }>('/entries', {
              method: 'POST',
              body: JSON.stringify(payload),
            });

      onSaved(
        res.pendingCommit
          ? 'Commit submitted! Waiting for approval from all active task members.'
          : undefined,
      );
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
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <Card
        className={`w-full ${
          notesExpanded ? 'sm:max-w-2xl' : 'sm:max-w-xl'
        } rounded-b-none sm:rounded-[var(--radius-card)] max-h-[92vh] overflow-y-auto space-y-5 transition-[max-width] duration-150`}
      >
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

              {/* Optional Image Upload */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Image <span className="text-[var(--text-muted)]">(optional)</span>
                </span>

                {imageData ? (
                  <div className="relative rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 flex items-center justify-between gap-3">
                    <img
                      src={imageData}
                      alt="Uploaded preview"
                      className="w-16 h-16 object-cover rounded-lg border border-[var(--border-subtle)]"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setImageData(null)}
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Remove</span>
                    </Button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors">
                    <ImagePlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    <span>Upload image</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageSelect}
                      className="sr-only"
                    />
                  </label>
                )}
              </div>
            </>
          ) : isNumber ? (
            <div className="space-y-1.5">
              <label
                htmlFor="number-amount"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Count
              </label>
              <input
                id="number-amount"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                required
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="e.g. 10"
                className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[var(--text-secondary)]">
                Time spent
              </span>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label
                    htmlFor="time-hours"
                    className="block text-[11px] text-[var(--text-muted)]"
                  >
                    Hours
                  </label>
                  <input
                    id="time-hours"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={24}
                    step={1}
                    value={hours}
                    onChange={(e) => setHours(e.target.value)}
                    placeholder="0"
                    className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="time-minutes"
                    className="block text-[11px] text-[var(--text-muted)]"
                  >
                    Minutes
                  </label>
                  <input
                    id="time-minutes"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={59}
                    step={1}
                    autoFocus
                    value={minutes}
                    onChange={(e) => setMinutes(e.target.value)}
                    placeholder="30"
                    className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Optional Notes (all task types) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label
                htmlFor="entry-notes"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Notes <span className="text-[var(--text-muted)]">(optional)</span>
              </label>
              <div className="flex items-center gap-2">
                {isDsa && (
                  <button
                    type="button"
                    onClick={() => {
                      const tpl = 'Approach:\n\nTime: O()\nSpace: O()\nEdge cases: ';
                      setNotes((prev) => (prev.trim() ? `${prev.trim()}\n\n${tpl}` : tpl));
                    }}
                    className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    + DSA template
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotesExpanded((v) => !v)}
                  aria-label={notesExpanded ? 'Shrink notes editor' : 'Expand notes editor'}
                  className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {notesExpanded ? (
                    <>
                      <Minimize2 className="w-3 h-3" aria-hidden="true" />
                      Shrink
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3 h-3" aria-hidden="true" />
                      Expand
                    </>
                  )}
                </button>
                <span className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                  {notes.length} / 5000
                </span>
              </div>
            </div>
            <textarea
              id="entry-notes"
              rows={notesExpanded ? 12 : 5}
              maxLength={5000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isDsa
                  ? 'Write your notes (approach, intuition, edge cases, time/space complexity)...'
                  : 'Optional notes...'
              }
              className="w-full px-3.5 py-2.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs sm:text-sm leading-relaxed focus:outline-none focus:border-[var(--accent-jade)] resize-y"
            />
          </div>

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

          {(appDate < todayAppDate ||
            (isEdit && Boolean(initialEntry && initialEntry.appDate < todayAppDate))) && (
            <div className="rounded-[10px] border border-[var(--accent-ochre)]/40 bg-[var(--accent-ochre-soft)] p-3.5 space-y-2">
              <label
                htmlFor="commit-message"
                className="block text-xs font-semibold text-[var(--accent-ochre-text)]"
              >
                Commit Message (Required for past dates)
              </label>
              <textarea
                id="commit-message"
                rows={2}
                required
                minLength={3}
                maxLength={500}
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder="Explain why you are adding or editing this past entry..."
                className="w-full px-3 py-2 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-ochre)]"
              />
              <p className="text-[11px] text-[var(--text-secondary)]">
                Sent to all active task members. Unanimous approval applies the change.
              </p>
            </div>
          )}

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
