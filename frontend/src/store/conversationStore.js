import { create } from 'zustand';
import { conversationService } from '../services/conversation.service.js';

export const useConversationStore = create((set, get) => ({
  conversations: [],
  activeConversationId: null,
  loading: false,
  error: null,

  load: async () => {
    set({ loading: true, error: null });
    try {
      const list = await conversationService.list();
      set({ conversations: list || [], loading: false });
      return list || [];
    } catch (e) {
      set({ loading: false, error: e.message });
      return [];
    }
  },

  setActive: (id) => set({ activeConversationId: id }),

  upsert: (conv) =>
    set((state) => {
      const idx = state.conversations.findIndex((c) => c.id === conv.id);
      const conversations = [...state.conversations];
      if (idx >= 0) conversations[idx] = { ...conversations[idx], ...conv };
      else conversations.unshift(conv);
      return { conversations };
    }),

  remove: (id) =>
    set((state) => ({
      conversations: state.conversations.filter((c) => c.id !== id),
      activeConversationId: state.activeConversationId === id ? null : state.activeConversationId
    })),

  bump: (convId, patch) =>
    set((state) => {
      const conversations = [...state.conversations];
      const idx = conversations.findIndex((c) => c.id === convId);
      if (idx === -1) return {};
      conversations[idx] = { ...conversations[idx], ...patch };
      // Move to top when a new message arrives
      const [moved] = conversations.splice(idx, 1);
      conversations.unshift(moved);
      return { conversations };
    }),

  setOnlineUsers: (onlineUserIds) =>
    set((state) => ({
      conversations: state.conversations.map((c) => ({
        ...c,
        members: c.members?.map((m) => ({
          ...m,
          online: onlineUserIds.includes(m.id)
        }))
      }))
    })),

  reset: () => set({ conversations: [], activeConversationId: null, loading: false, error: null })
}));

export function activeConversation(state) {
  return state.conversations.find((c) => c.id === state.activeConversationId) || null;
}
