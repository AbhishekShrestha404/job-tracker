import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import Landing from './pages/Landing';
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const LegalPage = lazy(() => import('./pages/LegalPage'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const Settings = lazy(() => import('./pages/Settings'));
const VerifyEmail = lazy(() => import('./pages/VerifyEmail'));
const Documents = lazy(() => import('./pages/Documents'));

const baseUrl = 'https://track-my-job-2026.vercel.app';
const publicMeta = {
  '/': ['JobTracker — Keep your job search in view', 'Keep every job application, deadline, and next step in one organized workspace.'],
  '/privacy': ['Privacy Policy | JobTracker', 'Learn how JobTracker handles your account and job search information.'],
  '/terms': ['Terms of Service | JobTracker', 'Read the terms for using JobTracker to organize your job applications.'],
};

function RouteMetadata() {
  const { pathname } = useLocation();
  useEffect(() => {
    const [title, description] = publicMeta[pathname] || ['JobTracker — Your workspace', 'Manage your job applications in JobTracker.'];
    document.title = title;
    document.querySelector('meta[name="description"]').content = description;
    document.querySelector('meta[name="robots"]').content = publicMeta[pathname] ? 'index, follow' : 'noindex, nofollow';
    document.querySelector('link[rel="canonical"]').href = `${baseUrl}${publicMeta[pathname] ? pathname : '/'}`;
    document.querySelector('meta[property="og:title"]').content = title;
    document.querySelector('meta[property="og:description"]').content = description;
    document.querySelector('meta[property="og:url"]').content = `${baseUrl}${publicMeta[pathname] ? pathname : '/'}`;
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <>
    <RouteMetadata />
    <Suspense fallback={<main className="center" role="status">Loading page…</main>}>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/privacy" element={<LegalPage type="privacy" />} />
      <Route path="/terms" element={<LegalPage type="terms" />} />
      <Route
        path="/app"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />
      <Route path="/app/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
      <Route path="/app/documents" element={<ProtectedRoute><Documents /></ProtectedRoute>} />
      <Route path="/app/career-profile" element={<Navigate to="/app/documents" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </Suspense>
    </>
  );
}
