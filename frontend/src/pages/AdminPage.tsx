import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Pencil,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../api/client';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

type AdminTab = 'users' | 'tasks' | 'entries' | 'results' | 'audit';

interface AdminUserRow {
  id: string;
  username: string;
  role: 'USER' | 'ADMIN';
  createdAt: string;
}

interface AdminTaskRow {
  id: string;
  name: string;
  type: 'DSA' | 'TIME';
  unit: 'POINTS' | 'MINUTES' | 'HOURS';
  dailyMinimum: number;
  weeklyTarget: number | null;
  leavesPerPeriod: number;
  periodWeeks: number;
  creator: { username: string };
}

interface AdminEntryRow {
  id: string;
  appDate: string;
  questionNumber: number | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  status: 'OPTIMAL' | 'SOLVED' | null;
  minutes: number | null;
  pointsAwarded: number;
  membership: {
    user: { id: string; username: string };
    task: { id: string; name: string; type: 'DSA' | 'TIME' };
  };
}

interface AdminDayResultRow {
  id: string;
  membershipId: string;
  appDate: string;
  result: 'COMPLETED' | 'LEAVE' | 'COMPENSATED' | 'MISSED';
  membership: { user: { username: string }; task: { name: string } };
}

interface AdminPeriodResultRow {
  id: string;
  periodType: 'WEEKLY' | 'MONTHLY';
  periodKey: string;
  winnerIds: string[];
  task: { name: string };
}

interface AdminMembershipOption {
  id: string;
  user: { id: string; username: string };
  task: { id: string; name: string };
}

interface AuditLogRow {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  details: Record<string, unknown>;
  createdAt: string;
  admin: { username: string };
}

export function AdminPage() {
  const [tab, setTab] = useState<AdminTab>('users');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Users state
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'USER' | 'ADMIN'>('USER');
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [editUser, setEditUser] = useState<AdminUserRow | null>(null);
  const [editUsername, setEditUsername] = useState('');

  // Tasks state
  const [tasks, setTasks] = useState<AdminTaskRow[]>([]);
  const [editTask, setEditTask] = useState<AdminTaskRow | null>(null);
  const [taskDailyMin, setTaskDailyMin] = useState('');
  const [taskLeaves, setTaskLeaves] = useState('');

  // Entries state
  const [entries, setEntries] = useState<AdminEntryRow[]>([]);
  const [editEntry, setEditEntry] = useState<AdminEntryRow | null>(null);
  const [entryPointsOrMins, setEntryPointsOrMins] = useState('');

  // Results state
  const [dayResults, setDayResults] = useState<AdminDayResultRow[]>([]);
  const [periodResults, setPeriodResults] = useState<AdminPeriodResultRow[]>([]);
  const [memberships, setMemberships] = useState<AdminMembershipOption[]>([]);
  const [overrideMembershipId, setOverrideMembershipId] = useState('');
  const [overrideDate, setOverrideDate] = useState('');
  const [overrideStatus, setOverrideStatus] = useState<'COMPLETED' | 'LEAVE' | 'COMPENSATED' | 'MISSED'>('COMPLETED');
  const [periodWinnerInput, setPeriodWinnerInput] = useState<Record<string, string>>({});

  // Audit log
  const [logs, setLogs] = useState<AuditLogRow[]>([]);

  const loadTab = async (activeTab: AdminTab) => {
    setError(null);
    try {
      if (activeTab === 'users') {
        const res = await apiFetch<{ users: AdminUserRow[] }>('/admin/users');
        setUsers(res.users);
      } else if (activeTab === 'tasks') {
        const res = await apiFetch<{ tasks: AdminTaskRow[] }>('/admin/tasks');
        setTasks(res.tasks);
      } else if (activeTab === 'entries') {
        const res = await apiFetch<{ entries: AdminEntryRow[] }>('/admin/entries');
        setEntries(res.entries);
      } else if (activeTab === 'results') {
        const res = await apiFetch<{
          dayResults: AdminDayResultRow[];
          periodResults: AdminPeriodResultRow[];
          memberships: AdminMembershipOption[];
        }>('/admin/results');
        setDayResults(res.dayResults);
        setPeriodResults(res.periodResults);
        setMemberships(res.memberships);
        if (res.memberships.length > 0 && !overrideMembershipId) {
          setOverrideMembershipId(res.memberships[0].id);
        }
      } else if (activeTab === 'audit') {
        const res = await apiFetch<{ logs: AuditLogRow[] }>('/admin/audit-log');
        setLogs(res.logs);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load admin data');
    }
  };

  useEffect(() => {
    void loadTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ user: AdminUserRow }>('/admin/users', {
        method: 'POST',
        body: JSON.stringify({ username: newUsername, password: newPassword, role: newRole }),
      });
      setUsers((prev) => [...prev, res.user]);
      setNewUsername('');
      setNewPassword('');
      setNotice(`Created user "${res.user.username}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create user');
    }
  };

  const handleSaveUserEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/admin/users/${editUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ username: editUsername }),
      });
      setEditUser(null);
      setNotice('Updated user.');
      await loadTab('users');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update user');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/admin/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password: resetPassword }),
      });
      setNotice(`Password reset for "${resetTarget.username}".`);
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to reset password');
    }
  };

  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTask) return;
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/admin/tasks/${editTask.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          dailyMinimum: Number(taskDailyMin),
          leavesPerPeriod: Number(taskLeaves),
        }),
      });
      setEditTask(null);
      setNotice(`Updated task "${editTask.name}".`);
      await loadTab('tasks');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update task');
    }
  };

  const handleSaveEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!editEntry) return;
    setError(null);
    setNotice(null);
    try {
      const payload =
        editEntry.membership.task.type === 'DSA'
          ? { pointsAwarded: Number(entryPointsOrMins) }
          : { minutes: Number(entryPointsOrMins) };
      await apiFetch(`/admin/entries/${editEntry.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setEditEntry(null);
      setNotice('Updated entry.');
      await loadTab('entries');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update entry');
    }
  };

  const handleDeleteEntry = async (entryId: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/admin/entries/${entryId}`, { method: 'DELETE' });
      setNotice('Deleted entry.');
      await loadTab('entries');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete entry');
    }
  };

  const handleOverrideDay = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/admin/day-results', {
        method: 'POST',
        body: JSON.stringify({
          membershipId: overrideMembershipId,
          appDate: overrideDate,
          result: overrideStatus,
        }),
      });
      setNotice(`Day result overridden to ${overrideStatus}.`);
      await loadTab('results');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to override day result');
    }
  };

  const handleOverridePeriod = async (pr: AdminPeriodResultRow) => {
    setError(null);
    setNotice(null);
    const raw = periodWinnerInput[pr.id] ?? pr.winnerIds.join(',');
    const winnerIds = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await apiFetch(`/admin/period-results/${pr.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ winnerIds }),
      });
      setNotice(`Updated locked period ${pr.periodKey}.`);
      await loadTab('results');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update period result');
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-ochre-text)]">
          <Shield className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Admin Workspace</span>
        </div>
        <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">Administration</h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
          Every change made here is recorded in the audit log.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Admin sections">
        {(
          [
            ['users', 'Users'],
            ['tasks', 'Tasks'],
            ['entries', 'Entries'],
            ['results', 'Results'],
            ['audit', 'Audit Log'],
          ] as const
        ).map(([id, label]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className={`min-h-[44px] px-4 rounded-[var(--radius-control)] text-xs sm:text-sm font-medium border cursor-pointer transition-colors ${
                active
                  ? 'bg-[var(--accent-jade)] text-white border-transparent'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-4 py-3 flex items-center gap-2 text-xs text-[var(--accent-danger)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-[10px] border border-[var(--accent-jade)]/35 bg-[var(--accent-jade-soft)] px-4 py-3 flex items-center gap-2 text-xs text-[var(--accent-jade-text)]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* USERS TAB */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-6 items-start">
          <Card className="space-y-4">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[var(--accent-jade-text)]" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="text-sm font-semibold">Create Account</h2>
            </div>

            <form onSubmit={handleCreateUser} className="space-y-3">
              <input
                type="text"
                required
                minLength={2}
                maxLength={32}
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="Username"
                className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm"
              />
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Initial password (min 6)"
                className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'USER' | 'ADMIN')}
                className="w-full min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm"
              >
                <option value="USER">Member (USER)</option>
                <option value="ADMIN">Admin (ADMIN)</option>
              </select>
              <Button type="submit" variant="primary" fullWidth>
                Create User
              </Button>
            </form>
          </Card>

          <Card className="space-y-3">
            <h2 className="text-sm font-semibold">All Accounts ({users.length})</h2>
            <div className="divide-y divide-[var(--border-subtle)]">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <span className="text-sm font-semibold">{u.username}</span>{' '}
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                      {u.role}
                    </span>
                    <p className="text-[11px] font-mono-tabular text-[var(--text-muted)]">{u.id}</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setEditUser(u);
                        setEditUsername(u.username);
                      }}
                    >
                      <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setResetTarget(u);
                        setResetPassword('');
                      }}
                    >
                      <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Reset Password</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            {editUser && (
              <form
                onSubmit={handleSaveUserEdit}
                className="p-4 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-3"
              >
                <p className="text-xs font-semibold">Edit {editUser.username}</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    className="flex-1 min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm"
                  />
                  <Button type="submit" variant="primary">
                    Save
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setEditUser(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            {resetTarget && (
              <form
                onSubmit={handleResetPassword}
                className="p-4 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-3"
              >
                <p className="text-xs font-semibold">Reset password for {resetTarget.username}</p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={resetPassword}
                    onChange={(e) => setResetPassword(e.target.value)}
                    placeholder="New password"
                    className="flex-1 min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm"
                  />
                  <Button type="submit" variant="ochre">
                    Save
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setResetTarget(null)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}

      {/* TASKS TAB */}
      {tab === 'tasks' && (
        <Card className="space-y-4">
          <h2 className="text-sm font-semibold">All Tasks ({tasks.length})</h2>
          <div className="divide-y divide-[var(--border-subtle)]">
            {tasks.map((t) => (
              <div
                key={t.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="text-sm font-semibold">{t.name}</p>
                  <p className="text-xs font-mono-tabular text-[var(--text-muted)]">
                    {t.type} &bull; min {t.dailyMinimum} &bull; {t.leavesPerPeriod} leaves /{' '}
                    {t.periodWeeks}w
                  </p>
                </div>
                <Button
                  variant="outline"
                  onClick={() => {
                    setEditTask(t);
                    setTaskDailyMin(String(t.dailyMinimum));
                    setTaskLeaves(String(t.leavesPerPeriod));
                  }}
                >
                  Edit Rules
                </Button>
              </div>
            ))}
          </div>

          {editTask && (
            <form
              onSubmit={handleSaveTask}
              className="p-4 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-3"
            >
              <p className="text-xs font-semibold">Edit rules for {editTask.name}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="number"
                  min={1}
                  required
                  value={taskDailyMin}
                  onChange={(e) => setTaskDailyMin(e.target.value)}
                  placeholder="Daily minimum"
                  className="min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm font-mono-tabular"
                />
                <input
                  type="number"
                  min={0}
                  required
                  value={taskLeaves}
                  onChange={(e) => setTaskLeaves(e.target.value)}
                  placeholder="Leaves per period"
                  className="min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm font-mono-tabular"
                />
              </div>
              <div className="flex gap-2">
                <Button type="submit" variant="primary">
                  Save Rules
                </Button>
                <Button type="button" variant="ghost" onClick={() => setEditTask(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </Card>
      )}

      {/* ENTRIES TAB */}
      {tab === 'entries' && (
        <Card className="space-y-4">
          <h2 className="text-sm font-semibold">Recent Entries ({entries.length})</h2>
          <div className="divide-y divide-[var(--border-subtle)]">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-sm">
                    {entry.membership.user.username} &bull; {entry.membership.task.name}
                  </p>
                  <p className="font-mono-tabular text-[var(--text-muted)]">
                    {entry.appDate} &bull;{' '}
                    {entry.membership.task.type === 'DSA'
                      ? `#${entry.questionNumber} (${entry.pointsAwarded} pts)`
                      : `${entry.minutes ?? 0} min`}
                  </p>
                </div>

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    onClick={() => {
                      setEditEntry(entry);
                      setEntryPointsOrMins(
                        String(
                          entry.membership.task.type === 'DSA'
                            ? entry.pointsAwarded
                            : (entry.minutes ?? 0),
                        ),
                      );
                    }}
                  >
                    Edit
                  </Button>
                  <Button variant="ghost" onClick={() => handleDeleteEntry(entry.id)}>
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {editEntry && (
            <form
              onSubmit={handleSaveEntry}
              className="p-4 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-3"
            >
              <p className="text-xs font-semibold">
                Override {editEntry.membership.task.type === 'DSA' ? 'points' : 'minutes'} for{' '}
                {editEntry.membership.user.username} ({editEntry.appDate})
              </p>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  required
                  value={entryPointsOrMins}
                  onChange={(e) => setEntryPointsOrMins(e.target.value)}
                  className="flex-1 min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm font-mono-tabular"
                />
                <Button type="submit" variant="primary">
                  Save
                </Button>
                <Button type="button" variant="ghost" onClick={() => setEditEntry(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </Card>
      )}

      {/* RESULTS TAB */}
      {tab === 'results' && (
        <div className="space-y-6">
          <Card className="space-y-4">
            <h2 className="text-sm font-semibold">Override Day Result</h2>
            <form onSubmit={handleOverrideDay} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <select
                value={overrideMembershipId}
                onChange={(e) => setOverrideMembershipId(e.target.value)}
                className="min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
              >
                {memberships.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.user.username} &bull; {m.task.name}
                  </option>
                ))}
              </select>
              <input
                type="date"
                required
                value={overrideDate}
                onChange={(e) => setOverrideDate(e.target.value)}
                className="min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-mono-tabular"
              />
              <select
                value={overrideStatus}
                onChange={(e) =>
                  setOverrideStatus(
                    e.target.value as 'COMPLETED' | 'LEAVE' | 'COMPENSATED' | 'MISSED',
                  )
                }
                className="min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs"
              >
                <option value="COMPLETED">COMPLETED</option>
                <option value="LEAVE">LEAVE</option>
                <option value="COMPENSATED">COMPENSATED</option>
                <option value="MISSED">MISSED</option>
              </select>
              <Button type="submit" variant="ochre">
                Override Day
              </Button>
            </form>

            <div className="divide-y divide-[var(--border-subtle)] text-xs">
              {dayResults.slice(0, 15).map((dr) => (
                <div key={dr.id} className="py-2 flex items-center justify-between">
                  <span>
                    {dr.membership.user.username} &bull; {dr.membership.task.name}
                  </span>
                  <span className="font-mono-tabular">
                    {dr.appDate} &bull; <strong>{dr.result}</strong>
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-3">
            <h2 className="text-sm font-semibold">Locked Period Results</h2>
            <div className="divide-y divide-[var(--border-subtle)]">
              {periodResults.map((pr) => (
                <div
                  key={pr.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {pr.task.name} &bull; {pr.periodType} ({pr.periodKey})
                    </p>
                    <p className="font-mono-tabular text-[var(--text-muted)]">
                      Winner IDs: {pr.winnerIds.join(', ') || 'None'}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Comma-separated userIds"
                      value={periodWinnerInput[pr.id] ?? pr.winnerIds.join(', ')}
                      onChange={(e) =>
                        setPeriodWinnerInput((prev) => ({ ...prev, [pr.id]: e.target.value }))
                      }
                      className="min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs font-mono-tabular"
                    />
                    <Button variant="ochre" onClick={() => handleOverridePeriod(pr)}>
                      Save
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* AUDIT LOG TAB */}
      {tab === 'audit' && (
        <Card className="space-y-3">
          <h2 className="text-sm font-semibold">Audit Log ({logs.length})</h2>
          {logs.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-4">No admin changes recorded yet.</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {logs.map((log) => (
                <div key={log.id} className="py-3 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold font-mono-tabular text-[var(--accent-ochre-text)]">
                      {log.action}
                    </span>
                    <span className="font-mono-tabular text-[var(--text-muted)]">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    Admin: <strong>{log.admin.username}</strong> &bull; {log.targetType} ({log.targetId})
                  </p>
                  <pre className="text-[11px] font-mono-tabular text-[var(--text-muted)] overflow-x-auto">
                    {JSON.stringify(log.details)}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
