import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AppShell, type NavTab } from './components/layout/AppShell';
import { Card } from './components/ui/Card';
import { ActivityPage } from './pages/ActivityPage';
import { AdminPage } from './pages/AdminPage';
import { HomePage } from './pages/HomePage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LoginPage } from './pages/LoginPage';
import { TaskDetailPage } from './pages/TaskDetailPage';
import { TasksPage } from './pages/TasksPage';
import { ThemeProvider } from './theme/ThemeContext';

const tabRoutes: Record<NavTab, string> = {
  home: '/',
  tasks: '/tasks',
  leaderboard: '/leaderboard',
  activity: '/activity',
  admin: '/admin',
  profile: '/leaderboard',
};

function pathToTab(pathname: string): NavTab {
  if (pathname.startsWith('/admin')) return 'admin';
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
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/tasks/:id" element={<TaskDetailPage />} />
        <Route path="/activity" element={<ActivityPage />} />
        <Route
          path="/admin"
          element={user.role === 'ADMIN' ? <AdminPage /> : <Navigate to="/" replace />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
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

  return <LoginPage mode={mode} />;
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
