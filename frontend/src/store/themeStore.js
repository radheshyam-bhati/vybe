import { create } from 'zustand';

/**
 * Theme store — 'light' | 'dark'. Persisted to localStorage; falls back to
 * the OS preference when nothing is saved. The `.light` class on <html>
 * switches the token palette defined in index.css.
 */
const KEY = 'vybe-theme';

function systemTheme() {
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function apply(theme) {
  const root = document.documentElement;
  root.classList.toggle('light', theme === 'light');
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
}

export const useThemeStore = create((set, get) => {
  const saved = localStorage.getItem(KEY);
  const initial = saved === 'light' || saved === 'dark' ? saved : systemTheme();
  // Apply immediately on module load so the first paint is correct.
  if (typeof document !== 'undefined') apply(initial);

  return {
    theme: initial,

    setTheme: (theme) => {
      localStorage.setItem(KEY, theme);
      apply(theme);
      set({ theme });
    },

    toggle: () => {
      const next = get().theme === 'dark' ? 'light' : 'dark';
      get().setTheme(next);
    }
  };
});

export default useThemeStore;
