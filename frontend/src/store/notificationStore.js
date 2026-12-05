import { create } from 'zustand';
import { apiGet } from '../services/api.js';

export const useNotificationStore = create((set, get) => ({
  notifications: [],
  unreadCount: 0,

  load: async () => {
    try {
      const [list, count] = await Promise.allSettled([
        apiGet('/api/notifications'),
        apiGet('/api/notifications/unread-count')
      ]);
      if (list.status === 'fulfilled') {
        const data = list.value;
        set({ notifications: Array.isArray(data) ? data : data?.notifications || [] });
      }
      if (count.status === 'fulfilled') {
        const data = count.value;
        set({ unreadCount: typeof data === 'number' ? data : data?.count || 0 });
      }
    } catch {
      // notifications are non-critical
    }
  },

  add: (notification) =>
    set((state) => ({
      notifications: [notification, ...state.notifications].slice(0, 200)
    })),

  incrementUnread: () => set((s) => ({ unreadCount: s.unreadCount + 1 })),
  markAllRead: async () => {
    try {
      await apiGet('/api/notifications/read-all');
    } catch {}
    set({ unreadCount: 0 });
  },
  reset: () => set({ notifications: [], unreadCount: 0 })
}));
