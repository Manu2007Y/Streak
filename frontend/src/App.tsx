import { MotionConfig } from 'framer-motion';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AppShell, type NavTab } from './components/layout/AppShell';
import { Card } from './components/ui/Card';
import { AdminPage } from './pages/AdminPage';
import { HomePage } from './pages/HomePage';
import { LeaderboardPage } from './pages/LeaderboardPage';
import { LoginPage } from './pages/LoginPage';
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
      onLogout={() => {
        void logout().then(() => navigate('/login', { replace: true }));
      }}
    >
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/leaderboard" element={<LeaderboardPage />} />
        <Route
          path="/tasks"
          element={
            <Card className="text-center py-12 space-y-2">
              <h1 className="text-lg font-semibold">Tasks</h1>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                Tasks management will be built in Phase 2.
              </p>
            </Card>
          }
        />
        <Route
          path="/activity"
          element={
            <Card className="text-center py-12 space-y-2">
              <h1 className="text-lg font-semibold">My Activity</h1>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                Activity history &amp; Excel export will be built in Phase 8.
              </p>
            </Card>
          }
        />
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
