import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/lib/auth';
import { useTranslation } from 'react-i18next';
import { Layout } from '@/components/Layout';
import { LoginPage } from '@/pages/LoginPage';
import { SetupPage } from '@/pages/SetupPage';
import { JoinPage } from '@/pages/JoinPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { BooksPage } from '@/pages/BooksPage';
import { BookDetailPage } from '@/pages/BookDetailPage';
import { MeetsPage } from '@/pages/MeetsPage';
import { MeetDetailPage } from '@/pages/MeetDetailPage';
import { MembersPage } from '@/pages/MembersPage';
import { AdminPage } from '@/pages/AdminPage';
import { MemberProfilePage } from '@/pages/MemberProfilePage';
import { StatsPage } from '@/pages/StatsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage';
import { Loading } from '@/components/ui';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { HelpPage } from '@/pages/HelpPage';
import { TechnicalPage } from '@/pages/TechnicalPage';

/** Where to go once logged in: the page that sent the visitor to /login (e.g. a link in an email), or home. */
function AfterLogin() {
  const from = (useLocation().state as { from?: unknown } | null)?.from;
  return <Navigate to={typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') ? from : '/'} replace />;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { t } = useTranslation();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <Loading>{t('common.loading')}</Loading>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (user.isTemporary) return <Navigate to="/setup" replace />;

  return <>{children}</>;
}

export default function App() {
  const { user, loading } = useAuth();
  const { t } = useTranslation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas">
        <Loading>{t('common.loading')}</Loading>
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={!user ? <LoginPage /> : user.isTemporary ? <Navigate to="/setup" replace /> : <AfterLogin />} />
      {/* Opened with a backup code, whoever is logged in */}
      <Route path="/technical" element={<TechnicalPage />} />
      <Route path="/setup" element={user?.isTemporary ? <SetupPage /> : <Navigate to="/" replace />} />
      <Route path="/join/:token" element={<JoinPage />} />
      <Route path="/forgot-password" element={!user ? <ForgotPasswordPage /> : <Navigate to="/" replace />} />
      <Route path="/reset-password/:token" element={!user ? <ResetPasswordPage /> : <Navigate to="/" replace />} />

      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/books" element={<BooksPage />} />
        <Route path="/books/:id" element={<BookDetailPage />} />
        <Route path="/meets" element={<MeetsPage />} />
        <Route path="/meets/:id" element={<MeetDetailPage />} />
        <Route path="/members" element={<MembersPage />} />
        <Route path="/members/:id" element={<MemberProfilePage />} />
        <Route path="/stats" element={<StatsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/help" element={<HelpPage />} />
        {/* Inside the layout: a visitor who is not logged in is first sent to the login page */}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
