import { create } from 'zustand';

/**
 * Centralized theme & appearance store.
 * Supports 'dark' | 'light' | 'system' (live OS preference tracking),
 * plus fontSize ('small' | 'medium' | 'large'), chatDensity, and language.
 * localStorage is used only as a fast-paint cache; the PostgreSQL user_settings
 * table is the source of truth and is hydrated on login/boot.
 */
const THEME_KEY = 'vybe-theme';
const FONT_KEY = 'vybe-font-size';
const DENSITY_KEY = 'vybe-density';

function getOsTheme() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function resolveTheme(pref) {
  if (pref === 'light' || pref === 'dark') return pref;
  return getOsTheme();
}

function applyThemeToDom(pref) {
  if (typeof document === 'undefined') return 'dark';
  const resolved = resolveTheme(pref);
  const root = document.documentElement;
  root.classList.toggle('light', resolved === 'light');
  root.classList.toggle('dark', resolved === 'dark');
  root.style.colorScheme = resolved;
  const meta = document.getElementById('meta-theme-color');
  if (meta) meta.setAttribute('content', resolved === 'light' ? '#f4f7fb' : '#0b1120');
  return resolved;
}

function applyAppearanceToDom({ fontSize, chatDensity, language }) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (fontSize) root.dataset.textSize = fontSize;
  if (chatDensity) root.dataset.density = chatDensity;
  if (language) root.lang = language;
}

export const useThemeStore = create((set, get) => {
  const savedTheme = typeof localStorage !== 'undefined' ? localStorage.getItem(THEME_KEY) : null;
  const initialTheme = ['dark', 'light', 'system'].includes(savedTheme) ? savedTheme : 'system';
  const initialFont = (typeof localStorage !== 'undefined' && localStorage.getItem(FONT_KEY)) || 'medium';
  const initialDensity = (typeof localStorage !== 'undefined' && localStorage.getItem(DENSITY_KEY)) || 'comfortable';

  const initialResolved = applyThemeToDom(initialTheme);
  applyAppearanceToDom({ fontSize: initialFont, chatDensity: initialDensity, language: 'en' });

  // Live OS theme change listener when preference is 'system'
  if (typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onOsChange = () => {
      if (get().theme === 'system') {
        const resolved = applyThemeToDom('system');
        set({ resolvedTheme: resolved });
      }
    };
    mq.addEventListener?.('change', onOsChange);
  }

  return {
    theme: initialTheme,
    resolvedTheme: initialResolved,
    fontSize: initialFont,
    chatDensity: initialDensity,
    language: 'en',

    setTheme: (theme) => {
      const next = ['dark', 'light', 'system'].includes(theme) ? theme : 'system';
      try { localStorage.setItem(THEME_KEY, next); } catch {}
      const resolved = applyThemeToDom(next);
      set({ theme: next, resolvedTheme: resolved });
    },

    setFontSize: (fontSize) => {
      const next = ['small', 'medium', 'large'].includes(fontSize) ? fontSize : 'medium';
      try { localStorage.setItem(FONT_KEY, next); } catch {}
      applyAppearanceToDom({ fontSize: next });
      set({ fontSize: next });
    },

    setChatDensity: (chatDensity) => {
      const next = ['compact', 'comfortable', 'spacious'].includes(chatDensity) ? chatDensity : 'comfortable';
      try { localStorage.setItem(DENSITY_KEY, next); } catch {}
      applyAppearanceToDom({ chatDensity: next });
      set({ chatDensity: next });
    },

    setLanguage: (language) => {
      const next = ['en', 'hi', 'es'].includes(language) ? language : 'en';
      applyAppearanceToDom({ language: next });
      set({ language: next });
    },

    hydrateFromSettings: (settings) => {
      if (!settings) return;
      if (settings.theme) get().setTheme(settings.theme);
      if (settings.fontSize) get().setFontSize(settings.fontSize);
      if (settings.chatDensity) get().setChatDensity(settings.chatDensity);
      if (settings.language) get().setLanguage(settings.language);
    },

    toggle: () => {
      const next = get().resolvedTheme === 'dark' ? 'light' : 'dark';
      get().setTheme(next);
    }
  };
});

export default useThemeStore;
