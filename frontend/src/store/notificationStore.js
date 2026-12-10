import { create } from 'zustand';
import { apiGet, apiPost } from '../services/api.js';

export const useNotificationStore = create((set) => ({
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
      notifications: [notification, ...state.notifications].slice(0, 200),
      unreadCount: notification?.isRead ?? notification?.read ? state.unreadCount : state.unreadCount + 1
    })),

  incrementUnread: () => set((s) => ({ unreadCount: s.unreadCount + 1 })),

  markRead: async (id) => {
    set((s) => ({
      notifications: s.notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
      unreadCount: Math.max(0, s.unreadCount - 1)
    }));
    try {
      await apiPost(`/api/notifications/${id}/read`, {});
    } catch {
      /* optimistic update already applied */
    }
  },

  markAllRead: async () => {
    set((s) => ({
      unreadCount: 0,
      notifications: s.notifications.map((n) => ({ ...n, isRead: true }))
    }));
    try {
      await apiPost('/api/notifications/read-all', {});
    } catch {
      /* ignore */
    }
  },

  reset: () => set({ notifications: [], unreadCount: 0 })
}));
