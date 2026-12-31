import { Check, Shield, X } from 'lucide-react';
import { formatAmount, type TaskType, type TaskUnit } from '../../types/tasks';
import { Button } from '../ui/Button';

export interface CommitPayloadView {
  appDate?: string;
  questionNumber?: number | null;
  difficulty?: string | null;
  status?: string | null;
  minutes?: number | null;
  count?: number | null;
  notes?: string | null;
  before?: {
    appDate?: string;
    questionNumber?: number | null;
    difficulty?: string | null;
    status?: string | null;
    minutes?: number | null;
    count?: number | null;
  } | null;
}

export interface PendingApprovalItem {
  id: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  appDate: string;
  message: string;
  payload: CommitPayloadView;
  status: string;
  createdAt: string;
  requester: { id: string; username: string };
  task: { id: string; name: string; type: TaskType; unit: TaskUnit };
  myVote: 'APPROVE' | 'DENY' | null;
  approvalsCount: number;
  requiredApprovals: number;
}

export interface MyCommitItem {
  id: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  appDate: string;
  message: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  task: { id: string; name: string; type: TaskType; unit: TaskUnit };
  approvalsCount: number;
  requiredApprovals: number;
}

function describeCommitValues(
  task: { type: TaskType; unit: TaskUnit },
  p: CommitPayloadView | NonNullable<CommitPayloadView['before']>,
): string {
  if (task.type === 'DSA') {
    return `Q#${p.questionNumber ?? '?'} (${p.difficulty ?? '-'} / ${p.status ?? '-'})`;
  }
  if (task.type === 'NUMBER') {
    return `${p.count ?? 0} count`;
  }
  return formatAmount(p.minutes ?? 0, task.type, task.unit);
}

export function CommitApprovalRow({
  commit,
  isAdmin,
  busy,
  onVote,
  onForceResolve,
}: {
  commit: PendingApprovalItem;
  isAdmin: boolean;
  busy: boolean;
  onVote: (commitId: string, decision: 'APPROVE' | 'DENY') => void;
  onForceResolve: (commitId: string, decision: 'APPROVE' | 'DENY') => void;
}) {
  return (
    <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold text-[var(--text-primary)]">
            {commit.requester.username}
          </span>{' '}
          wants to{' '}
          <span className="font-semibold text-[var(--accent-ochre-text)]">
            {commit.action === 'CREATE' ? 'Add' : commit.action === 'UPDATE' ? 'Edit' : 'Delete'}
          </span>{' '}
          in <span className="font-medium">{commit.task.name}</span> on{' '}
          <span className="font-mono-tabular">{commit.appDate}</span>
        </div>
        <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
          {commit.approvalsCount}/{commit.requiredApprovals} approvals
        </span>
      </div>

      <p className="text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-md px-2.5 py-1.5">
        &ldquo;{commit.message}&rdquo;
      </p>

      <p className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
        {commit.action === 'UPDATE' && commit.payload.before
          ? `${describeCommitValues(commit.task, commit.payload.before)} → ${describeCommitValues(commit.task, commit.payload)}`
          : commit.action === 'DELETE' && commit.payload.before
            ? `Delete: ${describeCommitValues(commit.task, commit.payload.before)}`
            : `Add: ${describeCommitValues(commit.task, commit.payload)}`}
      </p>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {commit.myVote === 'APPROVE' ? (
          <span className="text-[11px] font-medium text-[var(--accent-jade-text)]">
            You approved — waiting for other members
          </span>
        ) : (
          <>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => onVote(commit.id, 'APPROVE')}
            >
              <Check className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Approve</span>
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => onVote(commit.id, 'DENY')}
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Deny</span>
            </Button>
          </>
        )}
        {isAdmin && (
          <>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => onForceResolve(commit.id, 'APPROVE')}
            >
              <Shield className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
              <span>Force Approve</span>
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => onForceResolve(commit.id, 'DENY')}
            >
              <span>Force Deny</span>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
