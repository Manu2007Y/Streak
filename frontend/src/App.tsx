import { MotionConfig } from 'framer-motion';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AppShell, type NavTab } from './components/layout/AppShell';
import { HomePage } from './pages/HomePage';
import { ThemeProvider } from './theme/ThemeContext';

const ActivityPage = lazy(() => import('./pages/ActivityPage').then((m) => ({ default: m.ActivityPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const ApprovalsPage = lazy(() => import('./pages/ApprovalsPage').then((m) => ({ default: m.ApprovalsPage })));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const TaskDetailPage = lazy(() => import('./pages/TaskDetailPage').then((m) => ({ default: m.TaskDetailPage })));
const TasksPage = lazy(() => import('./pages/TasksPage').then((m) => ({ default: m.TasksPage })));

function RouteFallback() {
  return (
    <div className="py-10 text-xs text-[var(--text-muted)]">
      Loading page...
    </div>
  );
}

const tabRoutes: Record<NavTab, string> = {
  home: '/',
  tasks: '/tasks',
  leaderboard: '/leaderboard',
  activity: '/activity',
  approvals: '/approvals',
  admin: '/admin',
  profile: '/leaderboard',
};

function pathToTab(pathname: string): NavTab {
  if (pathname.startsWith('/admin')) return 'admin';
  if (pathname.startsWith('/approvals')) return 'approvals';
  if (pathname.startsWith('/tasks')) return 'tasks';
  if (pathname.startsWith('/leaderboard')) return 'leaderboard';
  if (pathname.startsWith('/activity')) return 'activity';
  return 'home';
}

function ProtectedShell() {
  const { user, loading, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
        Loading...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const activeTab = pathToTab(location.pathname);

  return (
    <AppShell
      user={user}
      activeTab={activeTab}
      onSelectTab={(tab) => navigate(tabRoutes[tab])}
      onQuickLog={() => navigate('/?log=1')}
      onLogout={() => {
        void logout().then(() => navigate('/login', { replace: true }));
      }}
    >
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/tasks" element={<TasksPage />} />
          <Route path="/tasks/:id" element={<TaskDetailPage />} />
          <Route path="/activity" element={<ActivityPage />} />
          <Route path="/approvals" element={<ApprovalsPage />} />
          <Route
            path="/admin"
            element={user.role === 'ADMIN' ? <AdminPage /> : <Navigate to="/" replace />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}

function PublicLoginRoute({ mode }: { mode: 'user' | 'admin' }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--bg-canvas)] text-xs text-[var(--text-muted)]">
        Loading...
      </div>
    );
  }

  if (user) {
    return <Navigate to={user.role === 'ADMIN' && mode === 'admin' ? '/admin' : '/'} replace />;
  }

  return (
    <Suspense fallback={<RouteFallback />}>
      <LoginPage mode={mode} />
    </Suspense>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<PublicLoginRoute mode="user" />} />
              <Route path="/admin/login" element={<PublicLoginRoute mode="admin" />} />
              <Route path="/*" element={<ProtectedShell />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
