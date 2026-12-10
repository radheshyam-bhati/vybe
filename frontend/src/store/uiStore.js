import { create } from 'zustand';

export const useUiStore = create((set, get) => ({
  connected: false,
  typing: {}, // conversationId -> { names: [], expiresAt }
  toasts: [], // { id, type, message }
  globalSearchOpen: false,
  contextPanelOpen: true,

  setConnected: (connected) => set({ connected }),
  setGlobalSearchOpen: (open) => set({ globalSearchOpen: open }),
  setContextPanelOpen: (open) => set({ contextPanelOpen: open }),

  setTyping: (conversationId, fromName, isTyping) =>
    set((state) => {
      const current = state.typing[conversationId] || { names: [] };
      if (!isTyping) {
        const names = current.names.filter((n) => n !== fromName);
        const typing = { ...state.typing };
        if (names.length === 0) delete typing[conversationId];
        else typing[conversationId] = { ...current, names };
        return { typing };
      }
      if (current.names.includes(fromName)) return {};
      return {
        typing: {
          ...state.typing,
          [conversationId]: { names: [...current.names, fromName], expiresAt: Date.now() + 4000 }
        }
      };
    }),

  toast: (message, type = 'info') => {
    const id = crypto.randomUUID();
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id, type, message }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3500);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
}));
