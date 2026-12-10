import { create } from 'zustand';
import { authService } from '../services/auth.service.js';
import { settingsService } from '../services/settings.service.js';
import { useThemeStore } from './themeStore.js';

function syncAppearanceFromServer() {
  settingsService.getSettings()
    .then((s) => useThemeStore.getState().hydrateFromSettings(s))
    .catch(() => {});
}

export const useAuthStore = create((set, get) => ({
  user: null,
  status: 'loading', // 'loading' | 'guest' | 'authed'
  mfa: null, // { mfaToken, ... } when MFA challenge is pending
  // In-flight boot request — dedupes /api/auth/me when React StrictMode
  // double-mounts BootGate (dev) or when multiple components call init().
  _initPromise: null,

  init: () => {
    if (get()._initPromise) return get()._initPromise;
    const promise = (async () => {
      try {
        const user = await authService.me();
        set({ user, status: 'authed', mfa: null });
        syncAppearanceFromServer();
        return user;
      } catch {
        set({ user: null, status: 'guest', mfa: null });
        return null;
      } finally {
        set((state) => ({ _initPromise: null }));
      }
    })();
    set({ _initPromise: promise });
    return promise;
  },

  // Refresh the current user from the server (after profile/settings edits).
  fetchMe: async () => {
    try {
      const user = await authService.me();
      set({ user });
      return user;
    } catch {
      return null;
    }
  },

  login: async (login, password) => {
    const data = await authService.login(login, password);
    if (data?.mfaRequired) {
      set({ mfa: data });
      return { mfaRequired: true };
    }
    const user = data?.user || data;
    set({ user, status: 'authed', mfa: null });
    syncAppearanceFromServer();
    return { user };
  },

  googleLogin: async (idToken) => {
    const data = await authService.google(idToken);
    const user = data?.user || data;
    set({ user, status: 'authed', mfa: null });
    syncAppearanceFromServer();
    return { user };
  },

  passkeyLogin: async (loginFn) => {
    const data = await loginFn();
    const user = data?.user || data;
    set({ user, status: 'authed', mfa: null });
    syncAppearanceFromServer();
    return { user };
  },

  submitMfa: async (code, trustDevice = false) => {
    const mfa = useAuthStore.getState().mfa;
    if (!mfa?.mfaToken) throw new Error('No MFA challenge in progress');
    const data = await authService.mfa(mfa.mfaToken, code, trustDevice);
    const user = data?.user || data;
    set({ user, status: 'authed', mfa: null });
    syncAppearanceFromServer();
    return { user };
  },

  logout: async () => {
    try {
      await authService.logout();
    } finally {
      set({ user: null, status: 'guest', mfa: null });
    }
  }
}));
