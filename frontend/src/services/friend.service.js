import { apiDelete, apiGet, apiPost, apiPut } from './api.js';

export const friendService = {
  list: () => apiGet('/api/friends'),

  // Friend requests
  incomingRequests: () => apiGet('/api/friend-requests/incoming'),
  outgoingRequests: () => apiGet('/api/friend-requests/outgoing'),
  sendRequest: (userId) => apiPost('/api/friend-requests', { userId }),
  acceptRequest: (requestId) => apiPost(`/api/friend-requests/${requestId}/accept`),
  declineRequest: (requestId) => apiPost(`/api/friend-requests/${requestId}/decline`),
  cancelRequest: (requestId) => apiDelete(`/api/friend-requests/${requestId}`),

  // Friendship management
  removeFriend: (userId) => apiDelete(`/api/friends/${userId}`),
  setNickname: (userId, nickname) => apiPut(`/api/friends/${userId}/nickname`, { nickname }),

  // User discovery
  search: (query) => apiGet(`/api/users/search?q=${encodeURIComponent(query)}`),
  discover: () => apiGet('/api/users/discover'),

  // Blocks
  listBlocked: () => apiGet('/api/blocks'),
  block: (userId) => apiPost('/api/blocks', { userId }),
  unblock: (userId) => apiDelete(`/api/blocks/${userId}`),

  // Back-compat aliases used by older call sites
  request: (userId) => apiPost('/api/friend-requests', { userId }),
  accept: (requestId) => apiPost(`/api/friend-requests/${requestId}/accept`),
  reject: (requestId) => apiPost(`/api/friend-requests/${requestId}/decline`)
};

export default friendService;
