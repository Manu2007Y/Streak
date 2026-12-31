import { GitCommit } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch, getCached } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import {
  CommitApprovalRow,
  type MyCommitItem,
  type PendingApprovalItem,
} from '../components/commits/CommitApprovalRow';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

interface PendingCommitsResponse {
  needsMyApproval: PendingApprovalItem[];
  myCommits: MyCommitItem[];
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

  const handleAction = async (
    commitId: string,
    path: string,
    init: RequestInit,
    fallbackErr: string,
  ) => {
    setBusyId(commitId);
    setError(null);
    try {
      await apiFetch(path, init);
      await loadCommits();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fallbackErr);
    } finally {
      setBusyId(null);
    }
  };

  const approvals = data?.needsMyApproval ?? [];
  const myCommits = data?.myCommits ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <GitCommit
          className="w-5 h-5 text-[var(--accent-ochre-text)]"
          strokeWidth={1.75}
          aria-hidden="true"
        />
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

      <Card className="space-y-4">
        <h2 className="text-sm font-semibold">Awaiting Your Approval ({approvals.length})</h2>

        {loading ? (
          <p className="text-xs text-[var(--text-muted)] py-4">Loading approvals...</p>
        ) : approvals.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-4">
            No pending approvals right now. When a teammate adds, edits, or deletes a past-day
            log, it will appear here.
          </p>
        ) : (
          <div className="space-y-3">
            {approvals.map((c) => (
              <CommitApprovalRow
                key={c.id}
                commit={c}
                isAdmin={isAdmin}
                busy={busyId === c.id}
                onVote={(id, decision) =>
                  void handleAction(
                    id,
                    `/commits/${id}/vote`,
                    { method: 'POST', body: JSON.stringify({ decision }) },
                    'Failed to submit vote',
                  )
                }
                onForceResolve={(id, decision) =>
                  void handleAction(
                    id,
                    `/admin/commits/${id}/resolve`,
                    { method: 'POST', body: JSON.stringify({ decision }) },
                    'Failed to resolve commit',
                  )
                }
              />
            ))}
          </div>
        )}
      </Card>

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
                    <span className="font-semibold text-[var(--text-primary)]">{mc.task.name}</span>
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
                        onClick={() =>
                          void handleAction(
                            mc.id,
                            `/admin/commits/${mc.id}/resolve`,
                            { method: 'POST', body: JSON.stringify({ decision: 'APPROVE' }) },
                            'Failed to resolve commit',
                          )
                        }
                      >
                        Force Approve
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      disabled={busyId === mc.id}
                      onClick={() =>
                        void handleAction(
                          mc.id,
                          `/commits/${mc.id}`,
                          { method: 'DELETE' },
                          'Failed to cancel commit',
                        )
                      }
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
