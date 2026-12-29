import { Check, GitCommit, Shield, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch, getCached } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { formatAmount, type TaskType, type TaskUnit } from '../types/tasks';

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

const STATUS_BADGE: Record<MyCommitItem['status'], string> = {
  PENDING: 'bg-[var(--accent-ochre-soft)] text-[var(--accent-ochre-text)]',
  APPROVED: 'bg-[var(--accent-jade-soft)] text-[var(--accent-jade-text)]',
  REJECTED: 'bg-[var(--accent-danger-soft)] text-[var(--accent-danger)]',
  CANCELLED: 'bg-[var(--bg-elevated)] text-[var(--text-muted)]',
};

export function ApprovalsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const cached = getCached<PendingCommitsResponse>('/commits/pending');
  const [data, setData] = useState<PendingCommitsResponse | null>(cached ?? null);
  const [loading, setLoading] = useState(!cached);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCommits = useCallback(async () => {
    try {
      const res = await apiFetch<PendingCommitsResponse>('/commits/pending');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load approvals');
    } finally {
      setLoading(false);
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
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to cancel commit');
    } finally {
      setBusyId(null);
    }
  };

  const approvals = data?.needsMyApproval ?? [];
  const myCommits = data?.myCommits ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <GitCommit className="w-5 h-5 text-[var(--accent-ochre-text)]" strokeWidth={1.75} aria-hidden="true" />
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">Approvals</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Review past-day entry commits from your teammates and track your own requests.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-4 py-3 text-xs text-[var(--accent-danger)]"
        >
          {error}
        </div>
      )}

      {/* Pending Approvals Awaiting Vote */}
      <Card className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            Awaiting Your Approval ({approvals.length})
          </h2>
        </div>

        {loading ? (
          <p className="text-xs text-[var(--text-muted)] py-4">Loading approvals...</p>
        ) : approvals.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-4">
            No pending approvals right now. When a teammate adds, edits, or deletes a past-day log, it will appear here.
          </p>
        ) : (
          <div className="space-y-3">
            {approvals.map((c) => (
              <div
                key={c.id}
                className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2.5 text-xs"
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

                <p className="text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-md px-3 py-2">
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
      </Card>

      {/* My Commit Requests History */}
      <Card className="space-y-4">
        <h2 className="text-sm font-semibold">Your Commit Requests ({myCommits.length})</h2>
        {loading ? (
          <p className="text-xs text-[var(--text-muted)] py-4">Loading history...</p>
        ) : myCommits.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-4">
            You haven&apos;t submitted any past-day commit requests yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {myCommits.map((mc) => (
              <div
                key={mc.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[var(--text-primary)]">
                      {mc.task.name}
                    </span>
                    <span className="text-[var(--text-muted)]">
                      {mc.action} &bull; <span className="font-mono-tabular">{mc.appDate}</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${STATUS_BADGE[mc.status]}`}
                    >
                      {mc.status}
                    </span>
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    &ldquo;{mc.message}&rdquo; &bull;{' '}
                    <span className="font-mono-tabular text-[var(--text-muted)]">
                      {mc.approvalsCount}/{mc.requiredApprovals} approvals
                    </span>
                  </p>
                </div>

                {mc.status === 'PENDING' && (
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
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
