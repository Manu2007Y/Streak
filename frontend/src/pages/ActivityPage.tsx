import { Download, Pencil, Search, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { API_BASE, ApiError, apiFetch, getCached } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { EntryDetailModal, type EntryDetailData } from '../components/entries/EntryDetailModal';
import { LogEntryModal } from '../components/entries/LogEntryModal';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Skeleton } from '../components/ui/Skeleton';
import { StatusPill, type DayStatus } from '../components/ui/StatusPill';
import { type EntryItem } from '../types/entries';
import { formatAmount, type TaskSummary, type TaskType, type TaskUnit } from '../types/tasks';
import { useEscapeKey } from '../utils/useEscapeKey';

type ActivityDayStatus = 'completed' | 'leave' | 'compensated' | 'missed' | 'in progress';

interface ActivityRow {
  entryId: string | null;
  taskId: string;
  appDate: string;
  questionNumber: number | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  status: 'OPTIMAL' | 'SOLVED' | null;
  notes: string | null;
  imageData: string | null;
  pointsAwarded: number | null;
  minutes: number | null;
  count: number | null;
  dailyMinimum: number | null;
  dayStatus: ActivityDayStatus;
}

interface TaskActivity {
  task: {
    id: string;
    name: string;
    type: TaskType;
    unit: TaskUnit;
    dailyMinimum: number | null;
    isMember: boolean;
  };
  rows: ActivityRow[];
}

interface ActivityResponse {
  todayAppDate: string;
  tasks: TaskActivity[];
  scoredQuestionsByTask: Record<string, number[]>;
}

function toPillStatus(status: ActivityDayStatus): DayStatus {
  if (status === 'in progress') return 'in_progress';
  return status;
}

export function ActivityPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [adminUsers, setAdminUsers] = useState<{ id: string; username: string }[]>([]);
  const [targetUserId, setTargetUserId] = useState<string>(user?.id ?? '');

  const cachedActivity = getCached<ActivityResponse>('/activity');
  const [data, setData] = useState<ActivityResponse | null>(cachedActivity ?? null);
  const [selectedTaskId, setSelectedTaskId] = useState<string>(
    cachedActivity?.tasks[0]?.task.id ?? '',
  );
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [loading, setLoading] = useState(!cachedActivity);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingEntry, setEditingEntry] = useState<EntryItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteCommitTarget, setDeleteCommitTarget] = useState<{
    entryId: string;
    appDate: string;
  } | null>(null);
  const [deleteCommitMessage, setDeleteCommitMessage] = useState('');
  const [commitNotice, setCommitNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingEntry, setViewingEntry] = useState<{
    detail: EntryDetailData;
    rawRow: ActivityRow;
  } | null>(null);

  useEscapeKey(() => setDeleteCommitTarget(null), Boolean(deleteCommitTarget));

  useEffect(() => {
    if (!isAdmin) return;
    apiFetch<{ users: { id: string; username: string }[] }>('/admin/users')
      .then((res) => setAdminUsers(res.users))
      .catch(() => {});
  }, [isAdmin]);

  const loadActivity = async (from = fromDate, to = toDate, uid = targetUserId) => {
    const params = new URLSearchParams();
    if (isAdmin && uid && uid !== user?.id) params.set('userId', uid);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const qs = params.toString();
    const path = `/activity${qs ? `?${qs}` : ''}`;
    const cached = getCached<ActivityResponse>(path);
    if (cached) {
      setData(cached);
      if (cached.tasks.length > 0 && !cached.tasks.some((t) => t.task.id === selectedTaskId)) {
        setSelectedTaskId(cached.tasks[0].task.id);
      }
      setLoading(false);
    } else if (!data) {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await apiFetch<ActivityResponse>(path);
      setData(res);
      if (res.tasks.length > 0 && !res.tasks.some((t) => t.task.id === selectedTaskId)) {
        setSelectedTaskId(res.tasks[0].task.id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load activity');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadActivity();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromDate, toDate, targetUserId]);

  const handleDelete = async (entryId: string, appDate?: string, commitMessage?: string) => {
    const isInspectingOther = isAdmin && targetUserId && targetUserId !== user?.id;
    if (!isInspectingOther && data && appDate && appDate < data.todayAppDate && !commitMessage) {
      setConfirmDeleteId(null);
      setDeleteCommitMessage('');
      setDeleteCommitTarget({ entryId, appDate });
      return;
    }

    try {
      const endpoint = isInspectingOther ? `/admin/entries/${entryId}` : `/entries/${entryId}`;
      const res = await apiFetch<{ ok?: boolean; pendingCommit?: { id: string } }>(endpoint, {
        method: 'DELETE',
        ...(commitMessage ? { body: JSON.stringify({ commitMessage }) } : {}),
      });
      setConfirmDeleteId(null);
      setDeleteCommitTarget(null);
      setDeleteCommitMessage('');
      if (res.pendingCommit) {
        setCommitNotice('Delete commit submitted! Waiting for approval from all active task members.');
        setTimeout(() => setCommitNotice(null), 5000);
      }
      await loadActivity();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete entry');
    }
  };

  const handleDownloadHtml = async () => {
    setDownloading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (isAdmin && targetUserId && targetUserId !== user?.id) params.set('userId', targetUserId);
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      const qs = params.toString();

      const res = await fetch(`${API_BASE}/activity/export${qs ? `?${qs}` : ''}`, {
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error('Failed to download report');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `streak-activity-${data?.todayAppDate ?? 'report'}.html`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download report');
    } finally {
      setDownloading(false);
    }
  };

  const activeTaskActivity =
    data?.tasks.find((t) => t.task.id === selectedTaskId) ?? data?.tasks[0] ?? null;

  const filteredRows = (activeTaskActivity?.rows ?? []).filter((row) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const matchQ = row.questionNumber != null && `#${row.questionNumber}`.includes(q);
    const matchNotes = row.notes ? row.notes.toLowerCase().includes(q) : false;
    const matchDate = row.appDate.includes(q);
    return matchQ || matchNotes || matchDate;
  });

  const completedDaysCount = new Set(
    filteredRows
      .filter((r) => r.dayStatus === 'completed' || r.dayStatus === 'compensated')
      .map((r) => r.appDate),
  ).size;

  const totalLoggedValue = activeTaskActivity
    ? filteredRows.reduce((sum, r) => {
        if (activeTaskActivity.task.type === 'DSA') return sum + (r.pointsAwarded ?? 0);
        if (activeTaskActivity.task.type === 'NUMBER') return sum + (r.count ?? 0);
        return sum + (r.minutes ?? 0);
      }, 0)
    : 0;

  const loggedEntriesCount = filteredRows.filter((r) => r.entryId != null).length;

  const applyQuickRange = (range: 'all' | 'week' | 'month') => {
    if (range === 'all' || !data?.todayAppDate) {
      setFromDate('');
      setToDate('');
      return;
    }
    const todayStr = data.todayAppDate;
    if (range === 'month') {
      setFromDate(`${todayStr.slice(0, 7)}-01`);
      setToDate(todayStr);
      return;
    }
    // This week (Monday to today)
    const [y, m, d] = todayStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const day = dt.getUTCDay();
    const diffToMon = (day + 6) % 7;
    dt.setUTCDate(dt.getUTCDate() - diffToMon);
    setFromDate(dt.toISOString().slice(0, 10));
    setToDate(todayStr);
  };

  const modalTaskSummary: TaskSummary | null = activeTaskActivity
    ? {
        id: activeTaskActivity.task.id,
        name: activeTaskActivity.task.name,
        type: activeTaskActivity.task.type,
        unit: activeTaskActivity.task.unit,
        dailyMinimum: activeTaskActivity.task.dailyMinimum,
        weeklyTarget: null,
        leavesPerPeriod: 0,
        periodWeeks: 1,
        creator: { id: '', username: '' },
        memberCount: 0,
        isMember: activeTaskActivity.task.isMember,
        joinDate: null,
        createdAt: '',
      }
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">My Activity</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Full history per task from day one. Download as a standalone HTML report.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && adminUsers.length > 0 && (
            <select
              aria-label="Inspect user activity"
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              className="h-11 px-3 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs sm:text-sm text-[var(--text-primary)]"
            >
              {adminUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.id === user?.id ? `${u.username} (You)` : u.username}
                </option>
              ))}
            </select>
          )}
          <Button
            variant="outline"
            onClick={handleDownloadHtml}
            disabled={downloading || !data || data.tasks.length === 0}
          >
            <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{downloading ? 'Downloading...' : 'Download Report (.html)'}</span>
          </Button>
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

      {commitNotice && (
        <div className="rounded-[10px] border border-[var(--accent-jade)]/35 bg-[var(--accent-jade-soft)] px-4 py-3 text-xs text-[var(--accent-jade-text)]">
          {commitNotice}
        </div>
      )}

      {/* Task Tabs & Date Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Activity tasks">
          {data?.tasks.map((item) => {
            const active = item.task.id === activeTaskActivity?.task.id;
            return (
              <button
                key={item.task.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedTaskId(item.task.id)}
                className={`min-h-[44px] px-4 rounded-[var(--radius-control)] text-xs sm:text-sm font-medium border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--accent-jade)] text-white border-transparent'
                    : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.task.name}
                {!item.task.isMember ? ' (Left)' : ''}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-0.5">
            {(
              [
                ['all', 'All'],
                ['week', 'This Week'],
                ['month', 'This Month'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => applyQuickRange(key)}
                className="px-2.5 py-1.5 rounded-[6px] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search #q or notes..."
              aria-label="Search activity"
              className="min-h-[44px] w-44 pl-8 pr-3 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent-jade)]"
            />
          </div>

          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
          />
          <span className="text-xs text-[var(--text-muted)]">to</span>
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs font-mono-tabular focus:outline-none focus:border-[var(--accent-jade)]"
          />
          {(fromDate || toDate) && (
            <Button
              variant="ghost"
              onClick={() => {
                setFromDate('');
                setToDate('');
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <Card className="space-y-3">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-10 w-full" />
          ))}
        </Card>
      ) : !activeTaskActivity ? (
        <Card className="py-12 text-center text-xs text-[var(--text-secondary)]">
          No activity yet. Join a task and log your first entry!
        </Card>
      ) : filteredRows.length === 0 ? (
        <Card className="py-10 text-center text-xs text-[var(--text-muted)]">
          No entries found for the selected filter.
        </Card>
      ) : (
        <>
          {/* Task Summary Stats */}
          <div className="grid grid-cols-3 gap-3 text-xs">
            <Card className="py-3 px-4">
              <p className="text-[11px] text-[var(--text-muted)]">Completed Days</p>
              <p className="font-mono-tabular text-base font-bold mt-0.5">{completedDaysCount}</p>
            </Card>
            <Card className="py-3 px-4">
              <p className="text-[11px] text-[var(--text-muted)]">Total Logged</p>
              <p className="font-mono-tabular text-base font-bold text-[var(--accent-jade-text)] mt-0.5">
                {formatAmount(
                  totalLoggedValue,
                  activeTaskActivity.task.type,
                  activeTaskActivity.task.unit,
                )}
              </p>
            </Card>
            <Card className="py-3 px-4">
              <p className="text-[11px] text-[var(--text-muted)]">Logged Entries</p>
              <p className="font-mono-tabular text-base font-bold mt-0.5">{loggedEntriesCount}</p>
            </Card>
          </div>

          {/* Desktop Table */}
          <Card className="hidden md:block overflow-x-auto p-0">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[11px] uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3.5 px-4 font-medium">Date</th>
                  {activeTaskActivity.task.type === 'DSA' ? (
                    <>
                      <th className="py-3.5 px-4 font-medium">Question #</th>
                      <th className="py-3.5 px-4 font-medium">Difficulty</th>
                      <th className="py-3.5 px-4 font-medium">Status</th>
                      <th className="py-3.5 px-4 font-medium">Notes</th>
                      <th className="py-3.5 px-4 font-medium">Image</th>
                      <th className="py-3.5 px-4 font-medium">Points</th>
                    </>
                  ) : activeTaskActivity.task.type === 'NUMBER' ? (
                    <>
                      <th className="py-3.5 px-4 font-medium">Count</th>
                      <th className="py-3.5 px-4 font-medium">Daily Minimum</th>
                      <th className="py-3.5 px-4 font-medium">Notes</th>
                    </>
                  ) : (
                    <>
                      <th className="py-3.5 px-4 font-medium">Time Spent</th>
                      <th className="py-3.5 px-4 font-medium">Daily Minimum</th>
                      <th className="py-3.5 px-4 font-medium">Notes</th>
                    </>
                  )}
                  <th className="py-3.5 px-4 font-medium">Day Status</th>
                  <th className="py-3.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredRows.map((row, idx) => (
                  <tr
                    key={row.entryId ?? `${row.appDate}-${idx}`}
                    className="hover:bg-[var(--bg-elevated)]/60 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono-tabular whitespace-nowrap">{row.appDate}</td>
                    {activeTaskActivity.task.type === 'DSA' ? (
                      <>
                        <td className="py-3 px-4 font-mono-tabular">
                          {row.questionNumber != null ? `#${row.questionNumber}` : '—'}
                        </td>
                        <td className="py-3 px-4">{row.difficulty ?? '—'}</td>
                        <td className="py-3 px-4">{row.status ?? '—'}</td>
                        <td className="py-3 px-4 max-w-[360px]">
                          {row.notes ? (
                            <button
                              type="button"
                              onClick={() =>
                                setViewingEntry({
                                  rawRow: row,
                                  detail: {
                                    id: row.entryId ?? row.appDate,
                                    taskName: activeTaskActivity.task.name,
                                    taskType: activeTaskActivity.task.type,
                                    taskUnit: activeTaskActivity.task.unit,
                                    appDate: row.appDate,
                                    questionNumber: row.questionNumber,
                                    difficulty: row.difficulty,
                                    status: row.status,
                                    notes: row.notes,
                                    imageData: row.imageData,
                                    minutes: row.minutes,
                                    count: row.count,
                                    pointsAwarded: row.pointsAwarded,
                                  },
                                })
                              }
                              className="text-left group cursor-pointer block w-full"
                            >
                              <span className="text-xs text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] line-clamp-2 transition-colors">
                                {row.notes}
                              </span>
                              <span className="text-[11px] font-medium text-[var(--accent-jade-text)] opacity-80 group-hover:opacity-100">
                                Read full
                              </span>
                            </button>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {row.imageData ? (
                            <a href={row.imageData} target="_blank" rel="noopener noreferrer">
                              <img
                                src={row.imageData}
                                alt="Entry attachment"
                                className="w-9 h-9 object-cover rounded-md border border-[var(--border-subtle)]"
                              />
                            </a>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular font-semibold">
                          {row.pointsAwarded ?? 0}
                        </td>
                      </>
                    ) : activeTaskActivity.task.type === 'NUMBER' ? (
                      <>
                        <td className="py-3 px-4 font-mono-tabular">{row.count ?? 0}</td>
                        <td className="py-3 px-4 font-mono-tabular text-[var(--text-secondary)]">
                          {row.dailyMinimum ?? '—'}
                        </td>
                        <td className="py-3 px-4 max-w-[360px]">
                          {row.notes ? (
                            <button
                              type="button"
                              onClick={() =>
                                setViewingEntry({
                                  rawRow: row,
                                  detail: {
                                    id: row.entryId ?? row.appDate,
                                    taskName: activeTaskActivity.task.name,
                                    taskType: activeTaskActivity.task.type,
                                    taskUnit: activeTaskActivity.task.unit,
                                    appDate: row.appDate,
                                    questionNumber: row.questionNumber,
                                    difficulty: row.difficulty,
                                    status: row.status,
                                    notes: row.notes,
                                    imageData: row.imageData,
                                    minutes: row.minutes,
                                    count: row.count,
                                    pointsAwarded: row.pointsAwarded,
                                  },
                                })
                              }
                              className="text-left group cursor-pointer block w-full"
                            >
                              <span className="text-xs text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] line-clamp-2 transition-colors">
                                {row.notes}
                              </span>
                              <span className="text-[11px] font-medium text-[var(--accent-jade-text)] opacity-80 group-hover:opacity-100">
                                Read full
                              </span>
                            </button>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-3 px-4 font-mono-tabular">
                          {formatAmount(
                            row.minutes ?? 0,
                            activeTaskActivity.task.type,
                            activeTaskActivity.task.unit,
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-[var(--text-secondary)]">
                          {row.dailyMinimum != null
                            ? formatAmount(
                                row.dailyMinimum,
                                activeTaskActivity.task.type,
                                activeTaskActivity.task.unit,
                              )
                            : '—'}
                        </td>
                        <td className="py-3 px-4 max-w-[360px]">
                          {row.notes ? (
                            <button
                              type="button"
                              onClick={() =>
                                setViewingEntry({
                                  rawRow: row,
                                  detail: {
                                    id: row.entryId ?? row.appDate,
                                    taskName: activeTaskActivity.task.name,
                                    taskType: activeTaskActivity.task.type,
                                    taskUnit: activeTaskActivity.task.unit,
                                    appDate: row.appDate,
                                    questionNumber: row.questionNumber,
                                    difficulty: row.difficulty,
                                    status: row.status,
                                    notes: row.notes,
                                    imageData: row.imageData,
                                    minutes: row.minutes,
                                    count: row.count,
                                    pointsAwarded: row.pointsAwarded,
                                  },
                                })
                              }
                              className="text-left group cursor-pointer block w-full"
                            >
                              <span className="text-xs text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] line-clamp-2 transition-colors">
                                {row.notes}
                              </span>
                              <span className="text-[11px] font-medium text-[var(--accent-jade-text)] opacity-80 group-hover:opacity-100">
                                Read full
                              </span>
                            </button>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                      </>
                    )}
                    <td className="py-3 px-4">
                      <StatusPill status={toPillStatus(row.dayStatus)} label={row.dayStatus} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      {row.entryId ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label="Edit entry"
                            onClick={() =>
                              setEditingEntry({
                                id: row.entryId!,
                                taskId: row.taskId,
                                appDate: row.appDate,
                                questionNumber: row.questionNumber,
                                difficulty: row.difficulty,
                                status: row.status,
                                notes: row.notes,
                                imageData: row.imageData,
                                minutes: row.minutes,
                                count: row.count,
                                pointsAwarded: row.pointsAwarded ?? 0,
                              })
                            }
                            className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                          {confirmDeleteId === row.entryId ? (
                            <button
                              type="button"
                              onClick={() => handleDelete(row.entryId!, row.appDate)}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-danger)] text-white cursor-pointer"
                            >
                              Confirm
                            </button>
                          ) : (
                            <button
                              type="button"
                              aria-label="Delete entry"
                              onClick={() => setConfirmDeleteId(row.entryId!)}
                              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-danger)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Mobile Stacked Cards */}
          <div className="md:hidden space-y-3">
            {filteredRows.map((row, idx) => (
              <Card key={row.entryId ?? `${row.appDate}-${idx}`} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular font-semibold">{row.appDate}</span>
                  <StatusPill status={toPillStatus(row.dayStatus)} label={row.dayStatus} />
                </div>

                <div className="text-xs font-mono-tabular text-[var(--text-secondary)]">
                  {activeTaskActivity.task.type === 'DSA' ? (
                    row.questionNumber != null ? (
                      <span>
                        #{row.questionNumber} &bull; {row.difficulty} &bull; {row.status} &bull;{' '}
                        <strong className="text-[var(--text-primary)]">
                          +{row.pointsAwarded ?? 0} pts
                        </strong>
                      </span>
                    ) : (
                      <span>No entries logged</span>
                    )
                  ) : activeTaskActivity.task.type === 'NUMBER' ? (
                    <span>
                      {row.count ?? 0}
                      {row.dailyMinimum != null ? ` / Min ${row.dailyMinimum}` : ''}
                    </span>
                  ) : (
                    <span>
                      {formatAmount(
                        row.minutes ?? 0,
                        activeTaskActivity.task.type,
                        activeTaskActivity.task.unit,
                      )}{' '}
                      / Min{' '}
                      {row.dailyMinimum != null
                        ? formatAmount(
                            row.dailyMinimum,
                            activeTaskActivity.task.type,
                            activeTaskActivity.task.unit,
                          )
                        : '—'}
                    </span>
                  )}
                </div>

                {row.notes && (
                  <button
                    type="button"
                    onClick={() =>
                      setViewingEntry({
                        rawRow: row,
                        detail: {
                          id: row.entryId ?? row.appDate,
                          taskName: activeTaskActivity.task.name,
                          taskType: activeTaskActivity.task.type,
                          taskUnit: activeTaskActivity.task.unit,
                          appDate: row.appDate,
                          questionNumber: row.questionNumber,
                          difficulty: row.difficulty,
                          status: row.status,
                          notes: row.notes,
                          imageData: row.imageData,
                          minutes: row.minutes,
                          count: row.count,
                          pointsAwarded: row.pointsAwarded,
                        },
                      })
                    }
                    className="text-left w-full rounded-[var(--radius-control)] bg-[var(--bg-elevated)]/60 p-2.5 border border-[var(--border-subtle)] cursor-pointer"
                  >
                    <p className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap line-clamp-3">
                      {row.notes}
                    </p>
                    <span className="text-[11px] font-medium text-[var(--accent-jade-text)]">
                      Tap to read full note
                    </span>
                  </button>
                )}

                {row.imageData && (
                  <a href={row.imageData} target="_blank" rel="noopener noreferrer" className="block">
                    <img
                      src={row.imageData}
                      alt="Entry attachment"
                      className="w-20 h-20 object-cover rounded-lg border border-[var(--border-subtle)]"
                    />
                  </a>
                )}

                {row.entryId && (
                  <div className="flex items-center justify-end gap-2 pt-1 border-t border-[var(--border-subtle)]">
                    <Button
                      variant="outline"
                      onClick={() =>
                        setEditingEntry({
                          id: row.entryId!,
                          taskId: row.taskId,
                          appDate: row.appDate,
                          questionNumber: row.questionNumber,
                          difficulty: row.difficulty,
                          status: row.status,
                          notes: row.notes,
                          imageData: row.imageData,
                          minutes: row.minutes,
                          count: row.count,
                          pointsAwarded: row.pointsAwarded ?? 0,
                        })
                      }
                    >
                      Edit
                    </Button>
                    {confirmDeleteId === row.entryId ? (
                      <Button variant="ochre" onClick={() => handleDelete(row.entryId!, row.appDate)}>
                        Confirm Delete
                      </Button>
                    ) : (
                      <Button variant="ghost" onClick={() => setConfirmDeleteId(row.entryId!)}>
                        Delete
                      </Button>
                    )}
                  </div>
                )}
              </Card>
            ))}
          </div>
        </>
      )}

      {viewingEntry && (
        <EntryDetailModal
          entry={viewingEntry.detail}
          onClose={() => setViewingEntry(null)}
          onEdit={
            viewingEntry.rawRow.entryId
              ? () => {
                  const row = viewingEntry.rawRow;
                  setEditingEntry({
                    id: row.entryId!,
                    taskId: row.taskId,
                    appDate: row.appDate,
                    questionNumber: row.questionNumber,
                    difficulty: row.difficulty,
                    status: row.status,
                    notes: row.notes,
                    imageData: row.imageData,
                    minutes: row.minutes,
                    count: row.count,
                    pointsAwarded: row.pointsAwarded ?? 0,
                  });
                }
              : undefined
          }
        />
      )}

      {editingEntry && modalTaskSummary && data && (
        <LogEntryModal
          task={modalTaskSummary}
          todayAppDate={data.todayAppDate}
          scoredQuestions={data.scoredQuestionsByTask[modalTaskSummary.id] ?? []}
          initialEntry={editingEntry}
          onClose={() => setEditingEntry(null)}
          onSaved={(pendingMsg) => {
            if (pendingMsg) {
              setCommitNotice(pendingMsg);
              setTimeout(() => setCommitNotice(null), 5000);
            }
            void loadActivity();
          }}
        />
      )}

      {deleteCommitTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <Card className="w-full max-w-md space-y-4">
            <h2 className="text-base font-bold">Commit Message to Delete Past Entry</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Deleting your entry on <span className="font-mono-tabular">{deleteCommitTarget.appDate}</span> requires unanimous approval from all active members of this task.
            </p>
            <textarea
              rows={3}
              value={deleteCommitMessage}
              onChange={(e) => setDeleteCommitMessage(e.target.value)}
              placeholder="Explain why you want to delete this entry..."
              className="w-full px-3 py-2 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDeleteCommitTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={deleteCommitMessage.trim().length < 3}
                onClick={() =>
                  void handleDelete(
                    deleteCommitTarget.entryId,
                    deleteCommitTarget.appDate,
                    deleteCommitMessage.trim(),
                  )
                }
              >
                Submit Delete Commit
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
