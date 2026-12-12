import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router-dom';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useAuthStore } from '../store/authStore.js';
import { checkAdminSession } from '../services/admin.service.js';
import AuthLayout from '../layouts/AuthLayout.jsx';
import AppLayout from '../layouts/AppLayout.jsx';
import Spinner from '../components/ui/Spinner.jsx';

const LoginPage = lazy(() => import('../pages/auth/LoginPage.jsx'));
const SignupPage = lazy(() => import('../pages/auth/SignupPage.jsx'));
const ForgotPasswordPage = lazy(() => import('../pages/auth/ForgotPasswordPage.jsx'));
const ResetPasswordPage = lazy(() => import('../pages/auth/ResetPasswordPage.jsx'));
const VerifyEmailPage = lazy(() => import('../pages/auth/VerifyEmailPage.jsx'));
const OnboardingPage = lazy(() => import('../pages/onboarding/OnboardingPage.jsx'));
const HomePage = lazy(() => import('../pages/home/HomePage.jsx'));
const CallsPage = lazy(() => import('../pages/CallsPage.jsx'));
const SettingsPage = lazy(() => import('../pages/SettingsPage.jsx'));
const AdminPage = lazy(() => import('../pages/AdminPage.jsx'));
const ProfilePage = lazy(() => import('../pages/ProfilePage.jsx'));
const JoinPage = lazy(() => import('../pages/JoinPage.jsx'));
const MeetingJoinPage = lazy(() => import('../pages/MeetingJoinPage.jsx'));
const ChatInvitePage = lazy(() => import('../pages/ChatInvitePage.jsx'));
const PublicProfilePage = lazy(() => import('../pages/PublicProfilePage.jsx'));

function PageFallback() {
  return (
    <div className="flex h-full items-center justify-center bg-background">
      <Spinner />
    </div>
  );
}

const lazyEl = (el) => <Suspense fallback={<PageFallback />}>{el}</Suspense>;

function RequireAuth() {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();
  if (status !== 'authed') {
    const dest = location.pathname + location.search;
    const target = dest && dest !== '/' ? `/login?returnTo=${encodeURIComponent(dest)}` : '/login';
    return <Navigate to={target} replace />;
  }
  return <Outlet />;
}

function GuestOnly() {
  const status = useAuthStore((s) => s.status);
  const location = useLocation();
  const isDesktopHandoff = new URLSearchParams(location.search).get('desktop_auth') === '1';
  if (status === 'authed' && !isDesktopHandoff) return <Navigate to="/" replace />;
  return <Outlet />;
}

/**
 * Hides the admin console from ordinary users: unless an admin session cookie
 * is present, the route behaves as if it does not exist. This is UI hygiene —
 * every /api/admin/* endpoint still enforces admin auth server-side.
 */
function RequireAdmin() {
  const [status, setStatus] = useState('checking');

  useEffect(() => {
    let alive = true;
    checkAdminSession().then((isAdmin) => {
      if (alive) setStatus(isAdmin ? 'admin' : 'denied');
    });
    return () => {
      alive = false;
    };
  }, []);

  if (status === 'checking') return <PageFallback />;
  if (status === 'denied') return <Navigate to="/" replace />;
  return <Outlet />;
}

export const router = createBrowserRouter([
  { path: '/meeting/:token', element: lazyEl(<MeetingJoinPage />) },
  { path: '/chat-invite/:token', element: lazyEl(<ChatInvitePage />) },
  {
    element: <GuestOnly />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: '/login', element: lazyEl(<LoginPage />) },
          { path: '/signup', element: lazyEl(<SignupPage />) },
          { path: '/forgot-password', element: lazyEl(<ForgotPasswordPage />) },
          { path: '/reset-password', element: lazyEl(<ResetPasswordPage />) },
          { path: '/verify-email', element: lazyEl(<VerifyEmailPage />) }
        ]
      }
    ]
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: '/', element: lazyEl(<HomePage />) },
          { path: '/calls', element: lazyEl(<CallsPage />) },
          { path: '/settings', element: lazyEl(<SettingsPage />) },
          { path: '/profile', element: lazyEl(<ProfilePage />) },
          { path: '/onboarding', element: lazyEl(<OnboardingPage />) },
          { path: '/join', element: lazyEl(<JoinPage />) },
          { path: '/u/:username', element: lazyEl(<PublicProfilePage />) },
          {
            element: <RequireAdmin />,
            children: [{ path: '/admin', element: lazyEl(<AdminPage />) }]
          }
        ]
      }
    ]
  },
  { path: '*', element: <Navigate to="/" replace /> }
]);
