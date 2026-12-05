import { createBrowserRouter, Navigate, Outlet } from 'react-router-dom';
import { useAuthStore } from '../store/authStore.js';
import AuthLayout from '../layouts/AuthLayout.jsx';
import AppLayout from '../layouts/AppLayout.jsx';
import LoginPage from '../pages/auth/LoginPage.jsx';
import SignupPage from '../pages/auth/SignupPage.jsx';
import ForgotPasswordPage from '../pages/auth/ForgotPasswordPage.jsx';
import ResetPasswordPage from '../pages/auth/ResetPasswordPage.jsx';
import VerifyEmailPage from '../pages/auth/VerifyEmailPage.jsx';
import OnboardingPage from '../pages/onboarding/OnboardingPage.jsx';
import HomePage from '../pages/home/HomePage.jsx';
import CallsPage from '../pages/CallsPage.jsx';
import SettingsPage from '../pages/SettingsPage.jsx';
import AdminPage from '../pages/AdminPage.jsx';
import ProfilePage from '../pages/ProfilePage.jsx';

function RequireAuth() {
  const status = useAuthStore((s) => s.status);
  if (status !== 'authed') return <Navigate to="/login" replace />;
  return <Outlet />;
}

function GuestOnly() {
  const status = useAuthStore((s) => s.status);
  if (status === 'authed') return <Navigate to="/" replace />;
  return <Outlet />;
}

export const router = createBrowserRouter([
  {
    element: <GuestOnly />,
    children: [
      {
        element: <AuthLayout />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/signup', element: <SignupPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
          { path: '/reset-password', element: <ResetPasswordPage /> },
          { path: '/verify-email', element: <VerifyEmailPage /> }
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
          { path: '/', element: <HomePage /> },
          { path: '/calls', element: <CallsPage /> },
          { path: '/settings', element: <SettingsPage /> },
          { path: '/admin', element: <AdminPage /> },
          { path: '/profile', element: <ProfilePage /> },
          { path: '/onboarding', element: <OnboardingPage /> }
        ]
      }
    ]
  },
  { path: '*', element: <Navigate to="/" replace /> }
]);
