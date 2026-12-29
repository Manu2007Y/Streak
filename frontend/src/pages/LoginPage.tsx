import { AlertCircle, Eye, EyeOff, Flame, Lock, Moon, Shield, Sun, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useTheme } from '../theme/ThemeContext';

interface LoginPageProps {
  mode: 'user' | 'admin';
}

export function LoginPage({ mode }: LoginPageProps) {
  const navigate = useNavigate();
  const { login, signup, adminLogin } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [isSignup, setIsSignup] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isAdmin = mode === 'admin';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (isAdmin) {
        await adminLogin(username, password);
        navigate('/admin', { replace: true });
      } else if (isSignup) {
        await signup(username, password);
        navigate('/', { replace: true });
      } else {
        await login(username, password);
        navigate('/', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to reach server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] px-4 py-6">
      <div className="flex items-center justify-between max-w-sm w-full mx-auto">
        <div className="flex items-center gap-2">
          <Flame
            className="w-5 h-5 text-[var(--accent-jade)] fill-[var(--accent-jade)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="text-base font-bold tracking-tight">Streak</span>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="inline-flex items-center justify-center w-11 h-11 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Moon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center py-8">
        <Card className="w-full max-w-sm space-y-5">
          {!isAdmin && (
            <div
              className="grid grid-cols-2 p-1 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
              role="tablist"
              aria-label="Account mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!isSignup}
                onClick={() => {
                  setIsSignup(false);
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  !isSignup
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isSignup}
                onClick={() => {
                  setIsSignup(true);
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                  isSignup
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Create account
              </button>
            </div>
          )}

          <div className="space-y-1.5">
            {isAdmin && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-[var(--accent-ochre-soft)] text-[var(--accent-ochre-text)] border border-[var(--accent-ochre-border)]">
                <Shield className="w-3 h-3" strokeWidth={1.75} aria-hidden="true" />
                <span>Admin Access</span>
              </span>
            )}
            <h1 className="text-xl font-bold tracking-tight">
              {isAdmin
                ? 'Admin sign in'
                : isSignup
                  ? 'Create your account'
                  : 'Sign in to Streak'}
            </h1>
            <p className="text-xs text-[var(--text-secondary)]">
              {isAdmin
                ? 'Manage users, tasks, entries, and locked results.'
                : isSignup
                  ? 'Pick a unique username and password to join the group.'
                  : 'Sign in with your username and password.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[10px] border border-[var(--accent-danger)]/35 bg-[var(--accent-danger-soft)] px-3.5 py-2.5 flex items-start gap-2 text-xs text-[var(--accent-danger)]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="username" className="block text-xs font-medium text-[var(--text-secondary)]">
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                autoFocus
                required
                minLength={isSignup ? 2 : 1}
                maxLength={32}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={isAdmin ? 'admin' : 'rohit'}
                className="w-full min-h-[44px] px-3.5 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-jade)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-xs font-medium text-[var(--text-secondary)]">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  required
                  minLength={isSignup ? 6 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSignup ? 'Min 6 characters' : '••••••••'}
                  className="w-full min-h-[44px] pl-3.5 pr-11 rounded-[var(--radius-control)] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-jade)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <Button type="submit" variant="primary" fullWidth disabled={submitting}>
              {isSignup ? (
                <UserPlus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Lock className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
              <span>
                {submitting
                  ? isSignup
                    ? 'Creating account...'
                    : 'Signing in...'
                  : isAdmin
                    ? 'Sign in as Admin'
                    : isSignup
                      ? 'Create account'
                      : 'Sign in'}
              </span>
            </Button>
          </form>

          <div className="pt-3 border-t border-[var(--border-subtle)] text-center text-xs text-[var(--text-muted)]">
            {isAdmin ? (
              <Link to="/login" className="hover:text-[var(--text-primary)] underline-offset-4 hover:underline">
                Member sign in
              </Link>
            ) : (
              <Link to="/admin/login" className="hover:text-[var(--text-primary)] underline-offset-4 hover:underline">
                Admin sign in
              </Link>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
