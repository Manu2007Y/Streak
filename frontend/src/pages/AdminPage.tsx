import { AlertCircle, CheckCircle2, KeyRound, Shield, UserPlus } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, apiFetch } from '../api/client';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

interface AdminUserRow {
  id: string;
  username: string;
  role: 'USER' | 'ADMIN';
  createdAt: string;
}

export function AdminPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create user form
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'USER' | 'ADMIN'>('USER');
  const [creating, setCreating] = useState(false);

  // Reset password modal/inline state
  const [resetTarget, setResetTarget] = useState<AdminUserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ users: AdminUserRow[] }>('/admin/users');
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreating(true);

    try {
      const res = await apiFetch<{ user: AdminUserRow }>('/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          username: newUsername,
          password: newPassword,
          role: newRole,
        }),
      });
      setUsers((prev) => [...prev, res.user]);
      setNewUsername('');
      setNewPassword('');
      setNewRole('USER');
      setNotice(`Created user "${res.user.username}".`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create user');
    } finally {
      setCreating(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setError(null);
    setNotice(null);
    setResetting(true);

    try {
      await apiFetch<{ ok: boolean }>(`/admin/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password: resetPassword }),
      });
      setNotice(`Password reset for "${resetTarget.username}". Active sessions cleared.`);
      setResetTarget(null);
      setResetPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reset password');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-ochre-text)]">
          <Shield className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Admin Workspace</span>
        </div>
        <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight">Users &amp; Accounts</h1>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
          Create friend accounts and reset passwords. Usernames are unique ignoring case.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-4 py-3 flex items-center gap-2 text-xs sm:text-sm text-[var(--accent-danger)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-[10px] border border-[var(--accent-jade)]/35 bg-[var(--accent-jade-soft)] px-4 py-3 flex items-center gap-2 text-xs sm:text-sm text-[var(--accent-jade-text)]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-6 items-start">
        {/* Create User Form */}
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[var(--accent-jade-text)]" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-sm font-semibold">Create Account</h2>
          </div>

          <form onSubmit={handleCreateUser} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="new-username" className="block text-xs font-medium text-[var(--text-secondary)]">
                Username
              </label>
              <input
                id="new-username"
                type="text"
                required
                minLength={2}
                maxLength={32}
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                placeholder="e.g. arnav"
                className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-jade)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="new-password" className="block text-xs font-medium text-[var(--text-secondary)]">
                Initial Password
              </label>
              <input
                id="new-password"
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-jade)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="new-role" className="block text-xs font-medium text-[var(--text-secondary)]">
                Role
              </label>
              <select
                id="new-role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as 'USER' | 'ADMIN')}
                className="w-full min-h-[44px] px-3 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-jade)]"
              >
                <option value="USER">Member (USER)</option>
                <option value="ADMIN">Admin (ADMIN)</option>
              </select>
            </div>

            <Button type="submit" variant="primary" fullWidth disabled={creating}>
              <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{creating ? 'Creating...' : 'Create User'}</span>
            </Button>
          </form>
        </Card>

        {/* Users List */}
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">All Accounts</h2>
            <span className="text-xs font-mono-tabular text-[var(--text-muted)]">
              {users.length} total
            </span>
          </div>

          {loading ? (
            <p className="text-xs text-[var(--text-muted)] py-6">Loading accounts...</p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {users.map((u) => (
                <div
                  key={u.id}
                  className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold truncate">{u.username}</span>
                      <span
                        className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${
                          u.role === 'ADMIN'
                            ? 'bg-[var(--accent-ochre-soft)] text-[var(--accent-ochre-text)] border-[var(--accent-ochre-border)]'
                            : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]'
                        }`}
                      >
                        {u.role}
                      </span>
                    </div>
                    <p className="text-xs font-mono-tabular text-[var(--text-muted)] mt-0.5">
                      Created {new Date(u.createdAt).toLocaleDateString('en-IN')}
                    </p>
                  </div>

                  <Button
                    variant="outline"
                    onClick={() => {
                      setResetTarget(u);
                      setResetPassword('');
                    }}
                    className="self-start sm:self-auto"
                  >
                    <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>Reset Password</span>
                  </Button>
                </div>
              ))}
            </div>
          )}

          {resetTarget && (
            <form
              onSubmit={handleResetPassword}
              className="mt-4 p-4 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold">
                  Reset password for <span className="text-[var(--accent-jade-text)]">{resetTarget.username}</span>
                </p>
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  required
                  minLength={6}
                  autoFocus
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="New password (min 6 chars)"
                  className="flex-1 min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent-jade)]"
                />
                <Button type="submit" variant="ochre" disabled={resetting}>
                  {resetting ? 'Saving...' : 'Save Password'}
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
