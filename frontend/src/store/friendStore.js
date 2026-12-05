import { create } from 'zustand';
import { friendService } from '../services/friend.service.js';

export const useFriendStore = create((set) => ({
  friends: [],
  requests: [],
  loading: false,

  load: async () => {
    set({ loading: true });
    try {
      const data = await friendService.list();
      // Backend returns { friends, requests } or a flat list — normalize defensively.
      const friends = Array.isArray(data) ? data : data?.friends || [];
      const requests = Array.isArray(data) ? [] : data?.requests || [];
      set({ friends, requests, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  setFriends: (friends) => set({ friends }),
  setRequests: (requests) => set({ requests }),
  reset: () => set({ friends: [], requests: [], loading: false })
}));
