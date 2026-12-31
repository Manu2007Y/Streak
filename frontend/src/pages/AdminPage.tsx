import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Pencil,
  Plus,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { formatAmount, type TaskType, type TaskUnit } from '../types/tasks';

type AdminTab = 'users' | 'tasks' | 'entries' | 'results' | 'commits' | 'audit';

interface AdminCommitRow {
  id: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  appDate: string;
  message: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  createdAt: string;
  requester: { id: string; username: string };
  membership: {
    task: { id: string; name: string; type: TaskType; unit: TaskUnit };
  };
  votes: { voter: { username: string }; decision: 'APPROVE' | 'DENY' }[];
}

interface AdminUserRow {
  id: string;
  username: string;
  role: 'USER' | 'ADMIN';
  createdAt: string;
}

interface AdminTaskRow {
  id: string;
  name: string;
  type: TaskType;
  unit: TaskUnit;
  dailyMinimum: number | null;
  weeklyTarget: number | null;
  leavesPerPeriod: number;
  periodWeeks: number;
  creator: { username: string };
}

interface AdminMembershipRow {
  id: string;
  userId: string;
  taskId: string;
  joinDate: string;
  leaveDate: string | null;
  user: { id: string; username: string };
  task: { id: string; name: string; type: TaskType; unit: TaskUnit };
}

interface AdminEntryRow {
  id: string;
  membershipId: string;
  appDate: string;
  questionNumber: number | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  status: 'OPTIMAL' | 'SOLVED' | null;
  minutes: number | null;
  count: number | null;
  notes: string | null;
  pointsAwarded: number;
  membership: {
    user: { id: string; username: string };
    task: { id: string; name: string; type: TaskType; unit: TaskUnit };
  };
}

interface AdminDayResultRow {
  id: string;
  membershipId: string;
  appDate: string;
  result: 'COMPLETED' | 'LEAVE' | 'COMPENSATED' | 'MISSED';
  membership: { user: { id: string; username: string }; task: { id: string; name: string } };
}

interface AdminCompensationRow {
  id: string;
  membershipId: string;
  missedDate: string;
  targetDate: string;
  state: 'OFFERED' | 'ACTIVE' | 'SUCCEEDED' | 'FAILED';
  streakBefore: number;
  membership: { user: { id: string; username: string }; task: { id: string; name: string } };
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
  task: { id: string; name: string; type: TaskType; unit: TaskUnit };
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
  const { user: currentUser } = useAuth();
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
  const [editUserRole, setEditUserRole] = useState<'USER' | 'ADMIN'>('USER');
  const [deleteUserTarget, setDeleteUserTarget] = useState<AdminUserRow | null>(null);

  // Tasks & Memberships state
  const [tasks, setTasks] = useState<AdminTaskRow[]>([]);
  const [allMemberships, setAllMemberships] = useState<AdminMembershipRow[]>([]);
  const [editTask, setEditTask] = useState<AdminTaskRow | null>(null);
  const [taskName, setTaskName] = useState('');
  const [taskUnit, setTaskUnit] = useState<TaskUnit>('MINUTES');
  const [taskDailyMin, setTaskDailyMin] = useState('');
  const [taskLeaves, setTaskLeaves] = useState('');
  const [taskPeriodWeeks, setTaskPeriodWeeks] = useState('');
  const [deleteTaskTarget, setDeleteTaskTarget] = useState<AdminTaskRow | null>(null);
  const [addMemberUserId, setAddMemberUserId] = useState('');
  const [addMemberTaskId, setAddMemberTaskId] = useState('');
  const [addMemberJoinDate, setAddMemberJoinDate] = useState(
    () => new Date().toISOString().slice(0, 10),
  );

  // Entries state
  const [entries, setEntries] = useState<AdminEntryRow[]>([]);
  const [entryFilterUserId, setEntryFilterUserId] = useState('');
  const [entryFilterTaskId, setEntryFilterTaskId] = useState('');
  const [entryFilterDate, setEntryFilterDate] = useState('');
  const [deleteEntryTarget, setDeleteEntryTarget] = useState<AdminEntryRow | null>(null);

  // Add / Edit Entry modal state
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<AdminEntryRow | null>(null);
  const [entryMembershipId, setEntryMembershipId] = useState('');
  const [entryAppDate, setEntryAppDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entryQNum, setEntryQNum] = useState('');
  const [entryDifficulty, setEntryDifficulty] = useState<'EASY' | 'MEDIUM' | 'HARD'>('MEDIUM');
  const [entryStatus, setEntryStatus] = useState<'OPTIMAL' | 'SOLVED'>('OPTIMAL');
  const [entryPoints, setEntryPoints] = useState('');
  const [entryMinutes, setEntryMinutes] = useState('');
  const [entryCount, setEntryCount] = useState('');
  const [entryNotes, setEntryNotes] = useState('');
  const [entrySyncDayResult, setEntrySyncDayResult] = useState(true);

  // Results & Compensations state
  const [dayResults, setDayResults] = useState<AdminDayResultRow[]>([]);
  const [periodResults, setPeriodResults] = useState<AdminPeriodResultRow[]>([]);
  const [compensations, setCompensations] = useState<AdminCompensationRow[]>([]);
  const [memberships, setMemberships] = useState<AdminMembershipOption[]>([]);
  const [resultUsers, setResultUsers] = useState<{ id: string; username: string }[]>([]);
  const [overrideMembershipId, setOverrideMembershipId] = useState('');
  const [overrideDate, setOverrideDate] = useState('');
  const [overrideStatus, setOverrideStatus] = useState<
    'COMPLETED' | 'LEAVE' | 'COMPENSATED' | 'MISSED'
  >('COMPLETED');
  const [periodWinnersMap, setPeriodWinnersMap] = useState<Record<string, string[]>>({});
  const [editingComp, setEditingComp] = useState<AdminCompensationRow | null>(null);
  const [compState, setCompState] = useState<'OFFERED' | 'ACTIVE' | 'SUCCEEDED' | 'FAILED'>('SUCCEEDED');
  const [compStreakBefore, setCompStreakBefore] = useState('0');

  // Audit log
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [logActionFilter, setLogActionFilter] = useState('');

  // Commits
  const [commits, setCommits] = useState<AdminCommitRow[]>([]);

  const loadEntries = async (
    uid = entryFilterUserId,
    tid = entryFilterTaskId,
    dt = entryFilterDate,
  ) => {
    const params = new URLSearchParams();
    if (uid) params.set('userId', uid);
    if (tid) params.set('taskId', tid);
    if (dt) params.set('appDate', dt);
    const qs = params.toString();
    const res = await apiFetch<{ entries: AdminEntryRow[] }>(
      `/admin/entries${qs ? `?${qs}` : ''}`,
    );
    setEntries(res.entries);
  };

  const loadTab = async (activeTab: AdminTab) => {
    setError(null);
    try {
      if (activeTab === 'users') {
        const res = await apiFetch<{ users: AdminUserRow[] }>('/admin/users');
        setUsers(res.users);
      } else if (activeTab === 'tasks') {
        const [tasksRes, memRes, usersRes] = await Promise.all([
          apiFetch<{ tasks: AdminTaskRow[] }>('/admin/tasks'),
          apiFetch<{ memberships: AdminMembershipRow[] }>('/admin/memberships'),
          apiFetch<{ users: AdminUserRow[] }>('/admin/users'),
        ]);
        setTasks(tasksRes.tasks);
        setAllMemberships(memRes.memberships);
        setUsers(usersRes.users);
        if (!addMemberUserId && usersRes.users[0]) setAddMemberUserId(usersRes.users[0].id);
        if (!addMemberTaskId && tasksRes.tasks[0]) setAddMemberTaskId(tasksRes.tasks[0].id);
      } else if (activeTab === 'entries') {
        const [usersRes, tasksRes, memRes] = await Promise.all([
          apiFetch<{ users: AdminUserRow[] }>('/admin/users'),
          apiFetch<{ tasks: AdminTaskRow[] }>('/admin/tasks'),
          apiFetch<{ memberships: AdminMembershipRow[] }>('/admin/memberships'),
        ]);
        setUsers(usersRes.users);
        setTasks(tasksRes.tasks);
        setAllMemberships(memRes.memberships);
        await loadEntries();
      } else if (activeTab === 'results') {
        const res = await apiFetch<{
          dayResults: AdminDayResultRow[];
          periodResults: AdminPeriodResultRow[];
          memberships: AdminMembershipOption[];
          compensations: AdminCompensationRow[];
          users: { id: string; username: string }[];
        }>('/admin/results');
        setDayResults(res.dayResults);
        setPeriodResults(res.periodResults);
        setMemberships(res.memberships);
        setCompensations(res.compensations);
        setResultUsers(res.users);
        if (!overrideMembershipId && res.memberships.length > 0) {
          setOverrideMembershipId(res.memberships[0].id);
        }
        const winnerMap: Record<string, string[]> = {};
        for (const pr of res.periodResults) {
          winnerMap[pr.id] = Array.isArray(pr.winnerIds) ? pr.winnerIds : [];
        }
        setPeriodWinnersMap(winnerMap);
      } else if (activeTab === 'commits') {
        const res = await apiFetch<{ commits: AdminCommitRow[] }>('/admin/commits');
        setCommits(res.commits);
      } else {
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

  const showSuccess = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  };

  // --- Users handlers ---
  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername,
          ...(newRole === 'ADMIN' ? { password: newPassword } : {}),
          role: newRole,
        }),
      });
      setNewUsername('');
      setNewPassword('');
      setNewRole('USER');
      showSuccess('User created');
      await loadTab('users');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create user');
    }
  };

  const handleSaveUserEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setError(null);
    try {
      await apiFetch(`/admin/users/${editUser.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ username: editUsername, role: editUserRole }),
      });
      setEditUser(null);
      showSuccess('User updated');
      await loadTab('users');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update user');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    try {
      await apiFetch(`/admin/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password: resetPassword }),
      });
      setResetTarget(null);
      setResetPassword('');
      showSuccess('Password reset and existing sessions cleared');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reset password');
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteUserTarget) return;
    setError(null);
    try {
      await apiFetch(`/admin/users/${deleteUserTarget.id}`, { method: 'DELETE' });
      setDeleteUserTarget(null);
      showSuccess('User deleted');
      await loadTab('users');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete user');
    }
  };

  // --- Tasks & Memberships handlers ---
  const handleSaveTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTask) return;
    setError(null);
    try {
      await apiFetch(`/admin/tasks/${editTask.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: taskName.trim(),
          ...(editTask.type === 'TIME' ? { unit: taskUnit } : {}),
          dailyMinimum: Number(taskDailyMin),
          leavesPerPeriod: Number(taskLeaves),
          periodWeeks: Number(taskPeriodWeeks),
        }),
      });
      setEditTask(null);
      showSuccess('Task rules updated');
      await loadTab('tasks');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update task');
    }
  };

  const handleDeleteTask = async () => {
    if (!deleteTaskTarget) return;
    setError(null);
    try {
      await apiFetch(`/admin/tasks/${deleteTaskTarget.id}`, { method: 'DELETE' });
      setDeleteTaskTarget(null);
      showSuccess('Task deleted');
      await loadTab('tasks');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete task');
    }
  };

  const handleAddMembership = async (e: FormEvent) => {
    e.preventDefault();
    if (!addMemberUserId || !addMemberTaskId) return;
    setError(null);
    try {
      await apiFetch('/admin/memberships', {
        method: 'POST',
        body: JSON.stringify({
          userId: addMemberUserId,
          taskId: addMemberTaskId,
          joinDate: addMemberJoinDate,
        }),
      });
      showSuccess('Membership added / reactivated');
      await loadTab('tasks');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add membership');
    }
  };

  const handleToggleMembershipLeave = async (m: AdminMembershipRow) => {
    setError(null);
    try {
      await apiFetch(`/admin/memberships/${m.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          leaveDate: m.leaveDate ? null : new Date().toISOString().slice(0, 10),
        }),
      });
      showSuccess(m.leaveDate ? 'Membership reactivated' : 'Member removed from task');
      await loadTab('tasks');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update membership');
    }
  };

  // --- Entries handlers ---
  const openCreateEntryModal = () => {
    setEditingEntry(null);
    const firstMem = allMemberships[0];
    setEntryMembershipId(firstMem?.id ?? '');
    setEntryAppDate(new Date().toISOString().slice(0, 10));
    setEntryQNum('');
    setEntryDifficulty('MEDIUM');
    setEntryStatus('OPTIMAL');
    setEntryPoints('');
    setEntryMinutes('30');
    setEntryCount('1');
    setEntryNotes('');
    setEntrySyncDayResult(true);
    setShowEntryModal(true);
  };

  const openEditEntryModal = (en: AdminEntryRow) => {
    setEditingEntry(en);
    setEntryMembershipId(en.membershipId);
    setEntryAppDate(en.appDate);
    setEntryQNum(en.questionNumber != null ? String(en.questionNumber) : '');
    setEntryDifficulty(en.difficulty ?? 'MEDIUM');
    setEntryStatus(en.status ?? 'OPTIMAL');
    setEntryPoints(String(en.pointsAwarded));
    setEntryMinutes(en.minutes != null ? String(en.minutes) : '0');
    setEntryCount(en.count != null ? String(en.count) : '0');
    setEntryNotes(en.notes ?? '');
    setEntrySyncDayResult(true);
    setShowEntryModal(true);
  };

  const selectedEntryMembership = editingEntry
    ? {
        task: editingEntry.membership.task,
      }
    : allMemberships.find((m) => m.id === entryMembershipId);

  const handleSaveEntryModal = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const taskType = selectedEntryMembership?.task.type;
    try {
      const payload: Record<string, unknown> = {
        appDate: entryAppDate,
        notes: entryNotes.trim() || null,
        syncDayResult: entrySyncDayResult,
      };
      if (taskType === 'DSA') {
        payload.questionNumber = entryQNum ? Number(entryQNum) : null;
        payload.difficulty = entryDifficulty;
        payload.status = entryStatus;
        if (entryPoints !== '') {
          payload.pointsAwarded = Number(entryPoints);
        }
      } else if (taskType === 'TIME') {
        payload.minutes = Number(entryMinutes);
      } else if (taskType === 'NUMBER') {
        payload.count = Number(entryCount);
      }

      if (editingEntry) {
        await apiFetch(`/admin/entries/${editingEntry.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        showSuccess('Entry updated');
      } else {
        await apiFetch('/admin/entries', {
          method: 'POST',
          body: JSON.stringify({
            membershipId: entryMembershipId,
            ...payload,
          }),
        });
        showSuccess('Entry created');
      }
      setShowEntryModal(false);
      await loadEntries();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save entry');
    }
  };

  const handleDeleteEntry = async () => {
    if (!deleteEntryTarget) return;
    setError(null);
    try {
      await apiFetch(`/admin/entries/${deleteEntryTarget.id}`, { method: 'DELETE' });
      setDeleteEntryTarget(null);
      showSuccess('Entry deleted');
      await loadEntries();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete entry');
    }
  };

  // --- Results & Compensations handlers ---
  const handleOverrideDayResult = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/admin/day-results', {
        method: 'POST',
        body: JSON.stringify({
          membershipId: overrideMembershipId,
          appDate: overrideDate,
          result: overrideStatus,
        }),
      });
      showSuccess('Day result overridden');
      await loadTab('results');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not override day result');
    }
  };

  const handleDeleteDayResult = async (id: string) => {
    setError(null);
    try {
      await apiFetch(`/admin/day-results/${id}`, { method: 'DELETE' });
      showSuccess('Day result cleared');
      await loadTab('results');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete day result');
    }
  };

  const handleSaveCompOverride = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingComp) return;
    setError(null);
    try {
      await apiFetch(`/admin/compensations/${editingComp.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          state: compState,
          streakBefore: Number(compStreakBefore),
        }),
      });
      setEditingComp(null);
      showSuccess('Compensation overridden');
      await loadTab('results');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not override compensation');
    }
  };

  const handleDeleteComp = async (id: string) => {
    setError(null);
    try {
      await apiFetch(`/admin/compensations/${id}`, { method: 'DELETE' });
      showSuccess('Compensation deleted');
      await loadTab('results');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete compensation');
    }
  };

  const togglePeriodWinner = (periodId: string, uid: string) => {
    setPeriodWinnersMap((prev) => {
      const current = prev[periodId] ?? [];
      const next = current.includes(uid)
        ? current.filter((x) => x !== uid)
        : [...current, uid];
      return { ...prev, [periodId]: next };
    });
  };

  const handleOverridePeriod = async (id: string) => {
    setError(null);
    const winnerIds = periodWinnersMap[id] ?? [];
    try {
      await apiFetch(`/admin/period-results/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ winnerIds }),
      });
      showSuccess('Period winners overridden');
      await loadTab('results');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not override period winners');
    }
  };

  const filteredLogs = logActionFilter
    ? logs.filter((l) => l.action === logActionFilter)
    : logs;
  const distinctActions = Array.from(new Set(logs.map((l) => l.action)));

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2.5">
        <Shield className="w-5 h-5 text-[var(--accent-jade-text)]" strokeWidth={1.75} aria-hidden="true" />
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">Admin Control Center</h1>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
            Full control over users, tasks, memberships, activity entries, streaks, and audit logs.
          </p>
        </div>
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
        <div className="rounded-[10px] border border-[var(--accent-jade)]/35 bg-[var(--accent-jade-soft)] px-4 py-3 flex items-center gap-2 text-xs text-[var(--accent-jade-text)]">
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist">
        {(
          [
            ['users', 'Users'],
            ['tasks', 'Tasks & Members'],
            ['entries', 'Activity & Entries'],
            ['results', 'Streaks & Results'],
            ['commits', 'Commits'],
            ['audit', 'Audit Log'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-[40px] px-4 rounded-[var(--radius-control)] text-xs font-medium border cursor-pointer ${
              tab === key
                ? 'bg-[var(--accent-jade)] text-white border-transparent'
                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* USERS TAB */}
      {tab === 'users' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="space-y-4">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-[var(--accent-jade-text)]" strokeWidth={1.75} aria-hidden="true" />
              <h2 className="text-sm font-semibold">Create Friend Account</h2>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3">
              <input
                type="text"
                placeholder="Username"
                required
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'USER' | 'ADMIN')}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                <option value="USER">USER (Passwordless)</option>
                <option value="ADMIN">ADMIN (Password Required)</option>
              </select>
              {newRole === 'ADMIN' && (
                <input
                  type="password"
                  placeholder="Admin password (min 6)"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              )}
              <Button type="submit" className="w-full">
                Create User
              </Button>
            </form>
          </Card>

          <Card className="lg:col-span-2 space-y-3">
            <h2 className="text-sm font-semibold">All Accounts ({users.length})</h2>
            <div className="divide-y divide-[var(--border-subtle)]">
              {users.map((u) => (
                <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-semibold text-sm text-[var(--text-primary)]">
                      {u.username}
                    </span>
                    <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      {u.role}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setEditUser(u);
                        setEditUsername(u.username);
                        setEditUserRole(u.role);
                      }}
                    >
                      <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    {u.role === 'ADMIN' && (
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
                    )}
                    {u.id !== currentUser?.id && (
                      <button
                        type="button"
                        aria-label={`Delete ${u.username}`}
                        onClick={() => setDeleteUserTarget(u)}
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* TASKS & MEMBERSHIPS TAB */}
      {tab === 'tasks' && (
        <div className="space-y-6">
          <Card className="space-y-3">
            <h2 className="text-sm font-semibold">Manage Tasks ({tasks.length})</h2>
            <div className="divide-y divide-[var(--border-subtle)]">
              {tasks.map((t) => (
                <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">{t.name}</p>
                    <p className="text-[var(--text-muted)]">
                      {t.type} &bull;{' '}
                      {t.dailyMinimum != null
                        ? `Min ${formatAmount(t.dailyMinimum, t.type, t.unit)}`
                        : 'Weekly only'}{' '}
                      &bull; {t.leavesPerPeriod} leaves / {t.periodWeeks}w
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setEditTask(t);
                        setTaskName(t.name);
                        setTaskUnit(t.unit);
                        setTaskDailyMin(t.dailyMinimum != null ? String(t.dailyMinimum) : '');
                        setTaskLeaves(String(t.leavesPerPeriod));
                        setTaskPeriodWeeks(String(t.periodWeeks));
                      }}
                    >
                      <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Edit Rules</span>
                    </Button>
                    <button
                      type="button"
                      aria-label={`Delete ${t.name}`}
                      onClick={() => setDeleteTaskTarget(t)}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent-danger)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="space-y-4">
              <h2 className="text-sm font-semibold">Add User to Task</h2>
              <form onSubmit={handleAddMembership} className="space-y-3 text-xs">
                <select
                  value={addMemberUserId}
                  onChange={(e) => setAddMemberUserId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.username}
                    </option>
                  ))}
                </select>
                <select
                  value={addMemberTaskId}
                  onChange={(e) => setAddMemberTaskId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  {tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={addMemberJoinDate}
                  onChange={(e) => setAddMemberJoinDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                />
                <Button type="submit" className="w-full">
                  Add / Reactivate Member
                </Button>
              </form>
            </Card>

            <Card className="lg:col-span-2 space-y-3">
              <h2 className="text-sm font-semibold">Memberships ({allMemberships.length})</h2>
              <div className="divide-y divide-[var(--border-subtle)] max-h-[360px] overflow-y-auto">
                {allMemberships.map((m) => (
                  <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-[var(--text-primary)]">{m.user.username}</span>{' '}
                      <span className="text-[var(--text-muted)]">&bull; {m.task.name}</span>
                      <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                        Joined {m.joinDate} {m.leaveDate ? `• Left ${m.leaveDate}` : '• Active'}
                      </p>
                    </div>
                    <Button variant="outline" onClick={() => handleToggleMembershipLeave(m)}>
                      {m.leaveDate ? 'Reactivate' : 'Remove'}
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* ENTRIES (ACTIVITY OVERRIDE) TAB */}
      {tab === 'entries' && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Activity &amp; Entries ({entries.length})</h2>
            <Button onClick={openCreateEntryModal}>
              <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Add Entry for User</span>
            </Button>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
            <select
              value={entryFilterUserId}
              onChange={(e) => {
                setEntryFilterUserId(e.target.value);
                void loadEntries(e.target.value, entryFilterTaskId, entryFilterDate);
              }}
              className="h-9 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
            >
              <option value="">All Users</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.username}
                </option>
              ))}
            </select>
            <select
              value={entryFilterTaskId}
              onChange={(e) => {
                setEntryFilterTaskId(e.target.value);
                void loadEntries(entryFilterUserId, e.target.value, entryFilterDate);
              }}
              className="h-9 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
            >
              <option value="">All Tasks</option>
              {tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={entryFilterDate}
              onChange={(e) => {
                setEntryFilterDate(e.target.value);
                void loadEntries(entryFilterUserId, entryFilterTaskId, e.target.value);
              }}
              className="h-9 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] font-mono-tabular"
            />
            <Button
              variant="outline"
              onClick={() => {
                setEntryFilterUserId('');
                setEntryFilterTaskId('');
                setEntryFilterDate('');
                void loadEntries('', '', '');
              }}
            >
              Reset Filters
            </Button>
          </div>

          <div className="divide-y divide-[var(--border-subtle)]">
            {entries.length === 0 ? (
              <p className="py-6 text-xs text-[var(--text-muted)] text-center">No entries match.</p>
            ) : (
              entries.map((en) => (
                <div key={en.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <p className="font-medium text-[var(--text-primary)]">
                      {en.membership.user.username} &bull; {en.membership.task.name} &bull;{' '}
                      <span className="font-mono-tabular">{en.appDate}</span>
                    </p>
                    <p className="text-[var(--text-muted)] font-mono-tabular">
                      {en.membership.task.type === 'DSA'
                        ? `Q#${en.questionNumber ?? '-'} (${en.difficulty ?? '-'} / ${en.status ?? '-'}) • ${en.pointsAwarded} pts`
                        : en.membership.task.type === 'NUMBER'
                          ? `${en.count ?? 0} count`
                          : formatAmount(en.minutes ?? 0, en.membership.task.type, en.membership.task.unit)}
                      {en.notes ? ` • "${en.notes}"` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" onClick={() => openEditEntryModal(en)}>
                      <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <button
                      type="button"
                      aria-label="Delete entry"
                      onClick={() => setDeleteEntryTarget(en)}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--accent-danger)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      {/* RESULTS & COMPENSATIONS TAB */}
      {tab === 'results' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card className="space-y-4">
              <h2 className="text-sm font-semibold">Override Day Status (Streak Calendar)</h2>
              <form onSubmit={handleOverrideDayResult} className="space-y-3 text-xs">
                <select
                  value={overrideMembershipId}
                  onChange={(e) => setOverrideMembershipId(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  {memberships.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.user.username} — {m.task.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    required
                    value={overrideDate}
                    onChange={(e) => setOverrideDate(e.target.value)}
                    className="h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                  />
                  <select
                    value={overrideStatus}
                    onChange={(e) =>
                      setOverrideStatus(
                        e.target.value as 'COMPLETED' | 'LEAVE' | 'COMPENSATED' | 'MISSED',
                      )
                    }
                    className="h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                  >
                    <option value="COMPLETED">COMPLETED</option>
                    <option value="LEAVE">LEAVE</option>
                    <option value="COMPENSATED">COMPENSATED</option>
                    <option value="MISSED">MISSED</option>
                  </select>
                </div>
                <Button type="submit" className="w-full">
                  Save Day Override
                </Button>
              </form>

              <div className="divide-y divide-[var(--border-subtle)] max-h-[260px] overflow-y-auto pt-2">
                {dayResults.map((dr) => (
                  <div key={dr.id} className="py-2 flex items-center justify-between text-xs gap-2">
                    <span className="truncate">
                      {dr.membership.user.username} &bull; {dr.membership.task.name} &bull;{' '}
                      <span className="font-mono-tabular">{dr.appDate}</span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-tabular font-semibold">{dr.result}</span>
                      <button
                        type="button"
                        aria-label="Clear day result"
                        onClick={() => handleDeleteDayResult(dr.id)}
                        className="text-[var(--text-muted)] hover:text-[var(--accent-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="space-y-4">
              <h2 className="text-sm font-semibold">Override Locked Period Winners</h2>
              <div className="divide-y divide-[var(--border-subtle)] max-h-[400px] overflow-y-auto">
                {periodResults.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4">No locked periods yet.</p>
                ) : (
                  periodResults.map((pr) => {
                    const selected = periodWinnersMap[pr.id] ?? [];
                    return (
                      <div key={pr.id} className="py-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">
                            {pr.task.name} &bull; {pr.periodType} ({pr.periodKey})
                          </span>
                          <Button variant="outline" onClick={() => handleOverridePeriod(pr.id)}>
                            Save Winners
                          </Button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {resultUsers.map((u) => {
                            const checked = selected.includes(u.id);
                            return (
                              <label
                                key={u.id}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer ${
                                  checked
                                    ? 'border-[var(--accent-jade)] bg-[var(--accent-jade-soft)] text-[var(--accent-jade-text)]'
                                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePeriodWinner(pr.id, u.id)}
                                  className="sr-only"
                                />
                                <span>{u.username}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </Card>
          </div>

          <Card className="space-y-3">
            <h2 className="text-sm font-semibold">Compensations ({compensations.length})</h2>
            <div className="divide-y divide-[var(--border-subtle)] max-h-[260px] overflow-y-auto">
              {compensations.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-3">No compensations recorded.</p>
              ) : (
                compensations.map((c) => (
                  <div key={c.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold">{c.membership.user.username}</span> &bull;{' '}
                      {c.membership.task.name} &bull;{' '}
                      <span className="font-mono-tabular">
                        Missed {c.missedDate} → Target {c.targetDate} • Was {c.streakBefore}d
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular font-semibold">{c.state}</span>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setEditingComp(c);
                          setCompState(c.state);
                          setCompStreakBefore(String(c.streakBefore));
                        }}
                      >
                        Override
                      </Button>
                      <button
                        type="button"
                        aria-label="Delete compensation"
                        onClick={() => handleDeleteComp(c.id)}
                        className="text-[var(--text-muted)] hover:text-[var(--accent-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {/* COMMITS TAB */}
      {tab === 'commits' && (
        <Card className="space-y-3">
          <h2 className="text-sm font-semibold">Past-Day Commit Requests ({commits.length})</h2>
          <div className="divide-y divide-[var(--border-subtle)]">
            {commits.length === 0 ? (
              <p className="py-6 text-xs text-[var(--text-muted)] text-center">No commit requests yet.</p>
            ) : (
              commits.map((c) => (
                <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <p className="font-medium text-[var(--text-primary)]">
                      {c.requester.username} &bull; {c.action} &bull; {c.membership.task.name} &bull;{' '}
                      <span className="font-mono-tabular">{c.appDate}</span>
                    </p>
                    <p className="text-[var(--text-secondary)]">&ldquo;{c.message}&rdquo;</p>
                    <p className="text-[11px] font-mono-tabular text-[var(--text-muted)]">
                      Status: <span className="font-semibold">{c.status}</span>
                      {c.votes.length > 0
                        ? ` • Votes: ${c.votes.map((v) => `${v.voter.username}:${v.decision}`).join(', ')}`
                        : ''}
                    </p>
                  </div>
                  {c.status === 'PENDING' && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="primary"
                        onClick={async () => {
                          try {
                            await apiFetch(`/admin/commits/${c.id}/resolve`, {
                              method: 'POST',
                              body: JSON.stringify({ decision: 'APPROVE' }),
                            });
                            showSuccess('Commit force-approved');
                            await loadTab('commits');
                          } catch (err) {
                            setError(err instanceof ApiError ? err.message : 'Failed to approve');
                          }
                        }}
                      >
                        Force Approve
                      </Button>
                      <Button
                        variant="danger"
                        onClick={async () => {
                          try {
                            await apiFetch(`/admin/commits/${c.id}/resolve`, {
                              method: 'POST',
                              body: JSON.stringify({ decision: 'DENY' }),
                            });
                            showSuccess('Commit force-denied');
                            await loadTab('commits');
                          } catch (err) {
                            setError(err instanceof ApiError ? err.message : 'Failed to deny');
                          }
                        }}
                      >
                        Force Deny
                      </Button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      {/* AUDIT LOG TAB */}
      {tab === 'audit' && (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Audit Log ({filteredLogs.length})</h2>
            <select
              value={logActionFilter}
              onChange={(e) => setLogActionFilter(e.target.value)}
              className="h-9 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)]"
            >
              <option value="">All Actions</option>
              {distinctActions.map((act) => (
                <option key={act} value={act}>
                  {act}
                </option>
              ))}
            </select>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {filteredLogs.map((l) => (
              <div key={l.id} className="py-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--text-primary)]">
                    {l.action} ({l.targetType})
                  </span>
                  <span className="font-mono-tabular text-[var(--text-muted)]">
                    {l.admin.username} &bull; {new Date(l.createdAt).toLocaleString()}
                  </span>
                </div>
                <pre className="text-[11px] font-mono-tabular text-[var(--text-muted)] overflow-x-auto">
                  {JSON.stringify(l.details)}
                </pre>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Edit User Modal */}
      {editUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
            <h2 className="text-base font-bold">Edit User</h2>
            <form onSubmit={handleSaveUserEdit} className="space-y-3">
              <input
                type="text"
                required
                value={editUsername}
                onChange={(e) => setEditUsername(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
              <select
                value={editUserRole}
                onChange={(e) => setEditUserRole(e.target.value as 'USER' | 'ADMIN')}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              >
                <option value="USER">USER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setEditUser(null)}>
                  Cancel
                </Button>
                <Button type="submit">Save</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
            <h2 className="text-base font-bold">Reset Password for {resetTarget.username}</h2>
            <form onSubmit={handleResetPassword} className="space-y-3">
              <input
                type="password"
                required
                minLength={6}
                placeholder="New password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit">Reset Password</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Task Modal */}
      {editTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
            <h2 className="text-base font-bold">Edit Rules: {editTask.name}</h2>
            <form onSubmit={handleSaveTask} className="space-y-3 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Task name</label>
                <input
                  type="text"
                  required
                  value={taskName}
                  onChange={(e) => setTaskName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>
              {editTask.type === 'TIME' && (
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">Display unit</label>
                  <select
                    value={taskUnit}
                    onChange={(e) => setTaskUnit(e.target.value as TaskUnit)}
                    className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                  >
                    <option value="MINUTES">Minutes</option>
                    <option value="HOURS">Hours</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">
                  Daily minimum (raw: {editTask.type === 'TIME' ? 'minutes' : editTask.unit.toLowerCase()})
                </label>
                <input
                  type="number"
                  min={1}
                  required
                  value={taskDailyMin}
                  onChange={(e) => setTaskDailyMin(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">Leaves allowed</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={taskLeaves}
                    onChange={(e) => setTaskLeaves(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">Every N weeks</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={taskPeriodWeeks}
                    onChange={(e) => setTaskPeriodWeeks(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditTask(null)}>
                  Cancel
                </Button>
                <Button type="submit">Save Rules</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Entry Modal */}
      {showEntryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
            <h2 className="text-base font-bold">
              {editingEntry ? 'Override Activity Entry' : 'Add Activity Entry for User'}
            </h2>
            <form onSubmit={handleSaveEntryModal} className="space-y-3 text-xs">
              {!editingEntry && (
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">User &amp; Task</label>
                  <select
                    required
                    value={entryMembershipId}
                    onChange={(e) => setEntryMembershipId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                  >
                    {allMemberships.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.user.username} — {m.task.name} ({m.task.type})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[var(--text-secondary)] mb-1">App Date</label>
                <input
                  type="date"
                  required
                  value={entryAppDate}
                  onChange={(e) => setEntryAppDate(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                />
              </div>

              {selectedEntryMembership?.task.type === 'DSA' && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[var(--text-secondary)] mb-1">Question #</label>
                      <input
                        type="number"
                        min={1}
                        value={entryQNum}
                        onChange={(e) => setEntryQNum(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-[var(--text-secondary)] mb-1">
                        Points (blank = auto)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={entryPoints}
                        onChange={(e) => setEntryPoints(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[var(--text-secondary)] mb-1">Difficulty</label>
                      <select
                        value={entryDifficulty}
                        onChange={(e) =>
                          setEntryDifficulty(e.target.value as 'EASY' | 'MEDIUM' | 'HARD')
                        }
                        className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                      >
                        <option value="EASY">EASY</option>
                        <option value="MEDIUM">MEDIUM</option>
                        <option value="HARD">HARD</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[var(--text-secondary)] mb-1">Status</label>
                      <select
                        value={entryStatus}
                        onChange={(e) => setEntryStatus(e.target.value as 'OPTIMAL' | 'SOLVED')}
                        className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                      >
                        <option value="OPTIMAL">OPTIMAL</option>
                        <option value="SOLVED">SOLVED</option>
                      </select>
                    </div>
                  </div>
                </>
              )}

              {selectedEntryMembership?.task.type === 'TIME' && (
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">Minutes</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={entryMinutes}
                    onChange={(e) => setEntryMinutes(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                  />
                </div>
              )}

              {selectedEntryMembership?.task.type === 'NUMBER' && (
                <div>
                  <label className="block text-[var(--text-secondary)] mb-1">Count</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={entryCount}
                    onChange={(e) => setEntryCount(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                  />
                </div>
              )}

              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Notes</label>
                <input
                  type="text"
                  value={entryNotes}
                  onChange={(e) => setEntryNotes(e.target.value)}
                  placeholder="Optional notes"
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={entrySyncDayResult}
                  onChange={(e) => setEntrySyncDayResult(e.target.checked)}
                />
                <span>Also update that date&apos;s streak status (COMPLETED / MISSED)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setShowEntryModal(false)}>
                  Cancel
                </Button>
                <Button type="submit">Save Entry</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Override Compensation Modal */}
      {editingComp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-sm rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] p-6 space-y-4">
            <h2 className="text-base font-bold">Override Compensation</h2>
            <form onSubmit={handleSaveCompOverride} className="space-y-3 text-xs">
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">State</label>
                <select
                  value={compState}
                  onChange={(e) =>
                    setCompState(
                      e.target.value as 'OFFERED' | 'ACTIVE' | 'SUCCEEDED' | 'FAILED',
                    )
                  }
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)]"
                >
                  <option value="OFFERED">OFFERED</option>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="SUCCEEDED">SUCCEEDED</option>
                  <option value="FAILED">FAILED</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--text-secondary)] mb-1">Streak Before</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={compStreakBefore}
                  onChange={(e) => setCompStreakBefore(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] font-mono-tabular"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setEditingComp(null)}>
                  Cancel
                </Button>
                <Button type="submit">Save</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {deleteUserTarget && (
        <ConfirmModal
          title={`Delete user "${deleteUserTarget.username}"?`}
          description="This permanently deletes this account, its sessions, memberships, and activity history."
          confirmLabel="Delete User"
          onCancel={() => setDeleteUserTarget(null)}
          onConfirm={() => void handleDeleteUser()}
        />
      )}

      {deleteTaskTarget && (
        <ConfirmModal
          title={`Delete task "${deleteTaskTarget.name}"?`}
          description="This permanently deletes the task and all entries, streaks, and results for every member."
          confirmLabel="Delete Task"
          onCancel={() => setDeleteTaskTarget(null)}
          onConfirm={() => void handleDeleteTask()}
        />
      )}

      {deleteEntryTarget && (
        <ConfirmModal
          title="Delete this entry?"
          description={`Remove ${deleteEntryTarget.membership.user.username}'s entry on ${deleteEntryTarget.appDate}.`}
          confirmLabel="Delete Entry"
          onCancel={() => setDeleteEntryTarget(null)}
          onConfirm={() => void handleDeleteEntry()}
        />
      )}
    </div>
  );
}
