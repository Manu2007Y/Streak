import { Check, GitCommit, Shield, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch, getCached } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { formatAmount, type TaskType, type TaskUnit } from '../../types/tasks';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface CommitPayloadView {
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

interface PendingApprovalItem {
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

interface MyCommitItem {
  id: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  appDate: string;
  message: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  task: { id: string; name: string; type: TaskType; unit: TaskUnit };
  approvalsCount: number;
  requiredApprovals: number;
}

interface PendingCommitsResponse {
  needsMyApproval: PendingApprovalItem[];
  myCommits: MyCommitItem[];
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

export function PendingCommitsCard({
  taskIdFilter,
  onResolved,
}: {
  taskIdFilter?: string;
  onResolved?: () => void;
}) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const cached = getCached<PendingCommitsResponse>('/commits/pending');
  const [data, setData] = useState<PendingCommitsResponse | null>(cached ?? null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCommits = useCallback(async () => {
    try {
      const res = await apiFetch<PendingCommitsResponse>('/commits/pending');
      setData(res);
    } catch {
      // Ignore silent background load error
    }
  }, []);

  useEffect(() => {
    void loadCommits();
  }, [loadCommits]);

  const handleVote = async (commitId: string, decision: 'APPROVE' | 'DENY') => {
    setBusyId(commitId);
    setError(null);
    try {
      await apiFetch(`/commits/${commitId}/vote`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await loadCommits();
      onResolved?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit vote');
    } finally {
      setBusyId(null);
    }
  };

  const handleForceResolve = async (commitId: string, decision: 'APPROVE' | 'DENY') => {
    setBusyId(commitId);
    setError(null);
    try {
      await apiFetch(`/admin/commits/${commitId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await loadCommits();
      onResolved?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to resolve commit');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (commitId: string) => {
    setBusyId(commitId);
    setError(null);
    try {
      await apiFetch(`/commits/${commitId}`, { method: 'DELETE' });
      await loadCommits();
      onResolved?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to cancel commit');
    } finally {
      setBusyId(null);
    }
  };

  const approvals = (data?.needsMyApproval ?? []).filter(
    (c) => !taskIdFilter || c.task.id === taskIdFilter,
  );
  const myCommits = (data?.myCommits ?? [])
    .filter((c) => !taskIdFilter || c.task.id === taskIdFilter)
    .filter((c) => c.status === 'PENDING')
    .slice(0, 5);

  if (approvals.length === 0 && myCommits.length === 0) {
    return null;
  }

  return (
    <Card className="space-y-4 border-[var(--accent-ochre)]/40">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitCommit className="w-4 h-4 text-[var(--accent-ochre-text)]" strokeWidth={1.75} aria-hidden="true" />
          <h2 className="text-sm font-semibold">
            Past-Day Commit Requests
            {approvals.length > 0 ? ` (${approvals.length} awaiting your vote)` : ''}
          </h2>
        </div>
      </div>

      {error && (
        <p className="text-xs text-[var(--accent-danger)]">{error}</p>
      )}

      {approvals.length > 0 && (
        <div className="space-y-2.5">
          {approvals.map((c) => (
            <div
              key={c.id}
              className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-2 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-[var(--text-primary)]">
                    {c.requester.username}
                  </span>{' '}
                  wants to{' '}
                  <span className="font-semibold text-[var(--accent-ochre-text)]">
                    {c.action === 'CREATE' ? 'Add' : c.action === 'UPDATE' ? 'Edit' : 'Delete'}
                  </span>{' '}
                  in <span className="font-medium">{c.task.name}</span> on{' '}
                  <span className="font-mono-tabular">{c.appDate}</span>
                </div>
                <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  {c.approvalsCount}/{c.requiredApprovals} approvals
                </span>
              </div>

              <p className="text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-md px-2.5 py-1.5">
                &ldquo;{c.message}&rdquo;
              </p>

              <p className="font-mono-tabular text-[11px] text-[var(--text-secondary)]">
                {c.action === 'UPDATE' && c.payload.before
                  ? `${describeCommitValues(c.task, c.payload.before)} → ${describeCommitValues(c.task, c.payload)}`
                  : c.action === 'DELETE' && c.payload.before
                    ? `Delete: ${describeCommitValues(c.task, c.payload.before)}`
                    : `Add: ${describeCommitValues(c.task, c.payload)}`}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {c.myVote === 'APPROVE' ? (
                  <span className="text-[11px] font-medium text-[var(--accent-jade-text)]">
                    You approved — waiting for other members
                  </span>
                ) : (
                  <>
                    <Button
                      variant="primary"
                      disabled={busyId === c.id}
                      onClick={() => handleVote(c.id, 'APPROVE')}
                    >
                      <Check className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Approve</span>
                    </Button>
                    <Button
                      variant="danger"
                      disabled={busyId === c.id}
                      onClick={() => handleVote(c.id, 'DENY')}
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
                      disabled={busyId === c.id}
                      onClick={() => handleForceResolve(c.id, 'APPROVE')}
                    >
                      <Shield className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                      <span>Force Approve</span>
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busyId === c.id}
                      onClick={() => handleForceResolve(c.id, 'DENY')}
                    >
                      <span>Force Deny</span>
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {myCommits.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">
            Your Pending Commits
          </p>
          {myCommits.map((mc) => (
            <div
              key={mc.id}
              className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <span className="font-medium">
                  {mc.task.name} ({mc.action} • <span className="font-mono-tabular">{mc.appDate}</span>)
                </span>
                <p className="text-[11px] text-[var(--text-muted)]">
                  &ldquo;{mc.message}&rdquo; &bull;{' '}
                  <span className="font-mono-tabular">
                    {mc.approvalsCount}/{mc.requiredApprovals} approvals
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isAdmin && (
                  <Button
                    variant="outline"
                    disabled={busyId === mc.id}
                    onClick={() => handleForceResolve(mc.id, 'APPROVE')}
                  >
                    Force Approve
                  </Button>
                )}
                <Button
                  variant="outline"
                  disabled={busyId === mc.id}
                  onClick={() => handleCancel(mc.id)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
