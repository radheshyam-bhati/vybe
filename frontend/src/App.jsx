import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from './routes/index.jsx';
import { BootGate } from './components/ui/BootGate.jsx';
import ToastHost from './components/ui/ToastHost.jsx';
import CallOverlays from './components/calls/CallOverlays.jsx';
import { authService } from './services/auth.service.js';
import { useAuthStore } from './store/authStore.js';
import { useUiStore } from './store/uiStore.js';

export default function App() {
  useEffect(() => {
    const onAuthCode = window.vybeDesktop?.onAuthCode;
    if (!onAuthCode) return;
    return onAuthCode(async (code) => {
      try {
        const res = await authService.exchangeDesktopCode(code);
        const user = res?.data?.user;
        if (user) {
          useAuthStore.setState({ user, status: 'authed', mfa: null });
          useUiStore.getState().toast('Signed in to Vybe Desktop', 'success');
          router.navigate('/', { replace: true });
        }
      } catch (e) {
        useUiStore.getState().toast(e?.message || 'Desktop sign-in failed', 'error');
      }
    });
  }, []);

  return (
    <BootGate>
      <RouterProvider router={router} />
      <CallOverlays />
      <ToastHost />
    </BootGate>
  );
}
