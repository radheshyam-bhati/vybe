import { create } from 'zustand';
import { friendService } from '../services/friend.service.js';

export const useFriendStore = create((set) => ({
  friends: [],
  incoming: [], // friend requests sent TO me
  outgoing: [], // friend requests I sent
  blocked: [],
  loading: false,

  load: async () => {
    set({ loading: true });
    try {
      const [friends, incoming, outgoing, blocked] = await Promise.allSettled([
        friendService.list(),
        friendService.incomingRequests(),
        friendService.outgoingRequests(),
        friendService.listBlocked()
      ]);
      set({
        friends: friends.status === 'fulfilled' ? friends.value || [] : [],
        incoming: incoming.status === 'fulfilled' ? incoming.value || [] : [],
        outgoing: outgoing.status === 'fulfilled' ? outgoing.value || [] : [],
        blocked: blocked.status === 'fulfilled' ? blocked.value || [] : [],
        loading: false
      });
    } catch {
      set({ loading: false });
    }
  },

  // Back-compat: some older components read `requests`
  get requests() {
    return [...useFriendStore.getState().incoming, ...useFriendStore.getState().outgoing];
  },

  setFriends: (friends) => set({ friends }),
  reset: () => set({ friends: [], incoming: [], outgoing: [], blocked: [], loading: false })
}));
