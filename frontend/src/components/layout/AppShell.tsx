import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  ClipboardList,
  Clock,
  Flame,
  GitCommit,
  Home,
  LogOut,
  Moon,
  PlusCircle,
  Sun,
  User,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { type AuthUser } from '../../auth/AuthContext';
import { useTheme } from '../../theme/ThemeContext';
import { useResetCountdown } from '../../utils/countdown';
import { ConfirmModal } from '../ui/ConfirmModal';

export type NavTab = 'home' | 'tasks' | 'leaderboard' | 'activity' | 'approvals' | 'admin' | 'profile';

interface AppShellProps {
  user: AuthUser;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onLogout: () => void;
  onQuickLog?: () => void;
  children: ReactNode;
}

export function AppShell({
  user,
  activeTab,
  onSelectTab,
  onLogout,
  onQuickLog,
  children,
}: AppShellProps) {
  const { theme, toggleTheme } = useTheme();
  const shouldReduceMotion = useReducedMotion();
  const countdown = useResetCountdown();
  const [confirmLogout, setConfirmLogout] = useState(false);

  const desktopTabs: { id: NavTab; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'tasks', label: 'Tasks' },
    { id: 'leaderboard', label: 'Leaderboard' },
    { id: 'activity', label: 'Activity' },
    { id: 'approvals', label: 'Approvals' },
    ...(user.role === 'ADMIN' ? [{ id: 'admin' as const, label: 'Admin' }] : []),
  ];

  const initials = user.username.slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop / Tablet Sticky Top Navbar */}
      <header className="hidden md:block sticky top-0 z-30 h-14 bg-[var(--bg-surface)]/95 backdrop-blur-md border-b border-[var(--border-subtle)]">
        <div className="max-w-[1560px] mx-auto h-full px-6 lg:px-10 flex items-center justify-between gap-4">
          {/* Left: Wordmark */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex items-center gap-2 cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--accent-jade)] rounded-lg"
          >
            <Flame
              className="w-5 h-5 text-[#F97316] fill-[#F97316]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="text-base font-bold tracking-tight">Streak</span>
          </button>

          {/* Center: Discrete Tabs */}
          <nav aria-label="Primary navigation" className="flex items-center gap-0.5 lg:gap-1 h-full">
            {desktopTabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`relative h-full px-2.5 lg:px-3.5 inline-flex items-center text-sm font-medium cursor-pointer transition-colors ${
                    active
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 inset-x-2 h-[2px] bg-[var(--accent-jade)] rounded-full"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Quiet Countdown Pill + Theme Toggle + User + Logout */}
          <div className="flex items-center gap-2 lg:gap-2.5 shrink-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] font-mono-tabular whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>
                Resets in {countdown.hhmmss}<span className="hidden lg:inline"> &bull; 05:30 AM IST</span>
              </span>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>

            <div className="hidden lg:flex items-center gap-2 pl-1">
              <div className="w-7 h-7 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] flex items-center justify-center text-xs font-semibold text-[var(--text-primary)]">
                {initials}
              </div>
              <span className="text-xs font-medium text-[var(--text-secondary)]">{user.username}</span>
            </div>

            <button
              type="button"
              onClick={() => setConfirmLogout(true)}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Top Bar */}
      <header className="md:hidden sticky top-0 z-30 h-[52px] bg-[var(--bg-surface)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] px-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onSelectTab('home')}
          className="flex items-center gap-2 cursor-pointer"
        >
          <Flame
            className="w-5 h-5 text-[var(--accent-jade)] fill-[var(--accent-jade)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="text-base font-bold tracking-tight">Streak</span>
        </button>

        <div className="flex items-center gap-1">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] font-mono-tabular">
            <Clock className="w-3 h-3 text-[var(--text-muted)]" strokeWidth={1.75} aria-hidden="true" />
            <span>{countdown.short}</span>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('approvals')}
            aria-label="Approvals"
            className={`inline-flex items-center justify-center w-10 h-10 rounded-lg cursor-pointer ${
              activeTab === 'approvals'
                ? 'text-[var(--accent-jade-text)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <GitCommit className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="inline-flex items-center justify-center w-11 h-11 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Moon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setConfirmLogout(true)}
            aria-label="Sign out"
            className="inline-flex items-center justify-center w-11 h-11 -mr-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <LogOut className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-24 md:pb-12">
        <div className="max-w-[1560px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--bg-surface)]/95 backdrop-blur-md border-t border-[var(--border-subtle)] px-2 py-1"
      >
        <div className="grid grid-cols-5 gap-1">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className={`flex flex-col items-center justify-center min-h-[48px] rounded-lg text-[10px] font-medium cursor-pointer ${
              activeTab === 'home' ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <Home className="w-5 h-5 mb-0.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('tasks')}
            className={`flex flex-col items-center justify-center min-h-[48px] rounded-lg text-[10px] font-medium cursor-pointer ${
              activeTab === 'tasks' ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <ClipboardList className="w-5 h-5 mb-0.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Tasks</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (onQuickLog) onQuickLog();
              else onSelectTab('home');
            }}
            className="flex flex-col items-center justify-center min-h-[48px] rounded-lg text-[10px] font-medium text-[var(--accent-jade-text)] cursor-pointer"
          >
            <PlusCircle className="w-5 h-5 mb-0.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Log +</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('activity')}
            className={`flex flex-col items-center justify-center min-h-[48px] rounded-lg text-[10px] font-medium cursor-pointer ${
              activeTab === 'activity' ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'
            }`}
          >
            <Activity className="w-5 h-5 mb-0.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Activity</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab(user.role === 'ADMIN' ? 'admin' : 'leaderboard')}
            className={`flex flex-col items-center justify-center min-h-[48px] rounded-lg text-[10px] font-medium cursor-pointer ${
              activeTab === 'leaderboard' || activeTab === 'admin'
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-muted)]'
            }`}
          >
            <User className="w-5 h-5 mb-0.5" strokeWidth={1.75} aria-hidden="true" />
            <span>{user.role === 'ADMIN' ? 'Admin' : 'Board'}</span>
          </button>
        </div>
      </nav>

      {confirmLogout && (
        <ConfirmModal
          title="Log out?"
          description="You will need to sign in again with your username and password."
          confirmLabel="Log out"
          onCancel={() => setConfirmLogout(false)}
          onConfirm={() => {
            setConfirmLogout(false);
            onLogout();
          }}
        />
      )}
    </div>
  );
}
