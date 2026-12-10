import { create } from 'zustand';

export const useMessageStore = create((set, get) => ({
  byConversation: {}, // convId -> Message[]
  loaded: {}, // convId -> boolean

  messagesFor: (convId) => get().byConversation[convId] || [],

  setMessages: (convId, msgs) =>
    set((state) => ({
      byConversation: { ...state.byConversation, [convId]: msgs || [] },
      loaded: { ...state.loaded, [convId]: true }
    })),

  prepend: (convId, msgs) =>
    set((state) => {
      const existing = state.byConversation[convId] || [];
      const ids = new Set(existing.map((m) => m.id));
      const fresh = (msgs || []).filter((m) => !ids.has(m.id));
      return { byConversation: { ...state.byConversation, [convId]: [...fresh, ...existing] } };
    }),

  append: (convId, msg) =>
    set((state) => {
      const existing = state.byConversation[convId] || [];
      if (existing.some((m) => m.id === msg.id)) return {};
      return { byConversation: { ...state.byConversation, [convId]: [...existing, msg] } };
    }),

  update: (convId, msgId, patch) =>
    set((state) => {
      const existing = state.byConversation[convId] || [];
      return {
        byConversation: {
          ...state.byConversation,
          [convId]: existing.map((m) => (m.id === msgId ? { ...m, ...patch } : m))
        }
      };
    }),

  // Mark all of the current user's outgoing messages in a conversation as read.
  markOwnRead: (convId) =>
    set((state) => {
      const existing = state.byConversation[convId];
      if (!existing) return {};
      return {
        byConversation: {
          ...state.byConversation,
          [convId]: existing.map((m) => (m.isOwn && m.status !== 'read' ? { ...m, status: 'read' } : m))
        }
      };
    }),

  // Mark all outgoing messages as delivered (conversation-level ack).
  markOwnDelivered: (convId) =>
    set((state) => {
      const existing = state.byConversation[convId];
      if (!existing) return {};
      return {
        byConversation: {
          ...state.byConversation,
          [convId]: existing.map((m) =>
            m.isOwn && (m.status === 'sent' || m.status === 'pending') ? { ...m, status: 'delivered' } : m
          )
        }
      };
    }),

  remove: (convId, msgId) =>
    set((state) => {
      const existing = state.byConversation[convId] || [];
      return {
        byConversation: {
          ...state.byConversation,
          [convId]: existing.filter((m) => m.id !== msgId)
        }
      };
    }),

  clear: () => set({ byConversation: {}, loaded: {} })
}));
