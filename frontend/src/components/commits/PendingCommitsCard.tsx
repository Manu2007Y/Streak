import { GitCommit } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiFetch, getCached } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import {
  CommitApprovalRow,
  type MyCommitItem,
  type PendingApprovalItem,
} from './CommitApprovalRow';

interface PendingCommitsResponse {
  needsMyApproval: PendingApprovalItem[];
  myCommits: MyCommitItem[];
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
      onResolved?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fallbackErr);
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
          <GitCommit
            className="w-4 h-4 text-[var(--accent-ochre-text)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold">
            Past-Day Commit Requests
            {approvals.length > 0 ? ` (${approvals.length} awaiting your vote)` : ''}
          </h2>
        </div>
      </div>

      {error && <p className="text-xs text-[var(--accent-danger)]">{error}</p>}

      {approvals.length > 0 && (
        <div className="space-y-2.5">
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

      {myCommits.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-[11px] font-medium text-[var(--text-muted)]">Your Pending Commits</p>
          {myCommits.map((mc) => (
            <div
              key={mc.id}
              className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div>
                <span className="font-medium">
                  {mc.task.name} ({mc.action} &bull;{' '}
                  <span className="font-mono-tabular">{mc.appDate}</span>)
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
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
