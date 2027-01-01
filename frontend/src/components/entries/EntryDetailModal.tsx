import { useEffect } from 'react';
import { FileText, Pencil, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { formatAmount, type TaskType, type TaskUnit } from '../../types/tasks';

export interface EntryDetailData {
  id: string;
  taskName: string;
  taskType: TaskType;
  taskUnit: TaskUnit;
  appDate: string;
  questionNumber?: number | null;
  difficulty?: 'EASY' | 'MEDIUM' | 'HARD' | null;
  status?: 'OPTIMAL' | 'SOLVED' | null;
  notes?: string | null;
  imageData?: string | null;
  minutes?: number | null;
  count?: number | null;
  pointsAwarded?: number | null;
}

interface EntryDetailModalProps {
  entry: EntryDetailData;
  onClose: () => void;
  onEdit?: () => void;
}

export function EntryDetailModal({ entry, onClose, onEdit }: EntryDetailModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[1px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <Card className="w-full sm:max-w-2xl rounded-b-none sm:rounded-[var(--radius-card)] max-h-[90vh] overflow-y-auto space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 id="entry-detail-title" className="text-lg font-bold tracking-tight">
                {entry.taskName}
              </h2>
              <span className="font-mono-tabular text-xs px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                {entry.appDate}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-xs font-mono-tabular text-[var(--text-secondary)]">
              {entry.taskType === 'DSA' ? (
                <>
                  {entry.questionNumber != null && (
                    <span className="font-semibold text-[var(--text-primary)]">
                      #{entry.questionNumber}
                    </span>
                  )}
                  {entry.difficulty && <span>&bull; {entry.difficulty}</span>}
                  {entry.status && <span>&bull; {entry.status}</span>}
                  <span className="text-[var(--accent-jade-text)] font-semibold">
                    &bull; +{entry.pointsAwarded ?? 0} pt
                    {(entry.pointsAwarded ?? 0) === 1 ? '' : 's'}
                  </span>
                </>
              ) : entry.taskType === 'NUMBER' ? (
                <span className="font-semibold text-[var(--text-primary)]">
                  Count: {entry.count ?? 0}
                </span>
              ) : (
                <span className="font-semibold text-[var(--text-primary)]">
                  Time: {formatAmount(entry.minutes ?? 0, entry.taskType, entry.taskUnit)}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="inline-flex items-center justify-center w-10 h-10 -mr-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            <FileText className="w-3.5 h-3.5 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
            <span>Notes</span>
          </div>
          {entry.notes ? (
            <div className="rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 max-h-[45vh] overflow-y-auto">
              <p className="text-sm leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap break-words">
                {entry.notes}
              </p>
            </div>
          ) : (
            <div className="rounded-[var(--radius-control)] bg-[var(--bg-elevated)]/50 border border-[var(--border-subtle)] p-4 text-xs text-[var(--text-muted)]">
              No notes added for this entry.
            </div>
          )}
        </div>

        {entry.imageData && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Attachment</p>
            <a
              href={entry.imageData}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-[var(--radius-control)] overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            >
              <img
                src={entry.imageData}
                alt="Entry attachment"
                className="w-full max-h-[360px] object-contain mx-auto"
              />
            </a>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
          {onEdit && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onClose();
                onEdit();
              }}
              className="gap-1.5"
            >
              <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Edit Entry
            </Button>
          )}
          <Button type="button" variant="primary" onClick={onClose}>
            Close
          </Button>
        </div>
      </Card>
    </div>
  );
}
