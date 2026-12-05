import { apiDelete, apiGet, apiPost, apiPut } from './api.js';

export const friendService = {
  list: () => apiGet('/api/friends'),
  update: (userId, data) => apiPut(`/api/friends/${userId}`, data),
  nickname: (userId, nickname) => apiPut(`/api/friends/${userId}/nickname`, { nickname }),
  search: (query) => apiGet(`/api/users/search?q=${encodeURIComponent(query)}`),
  request: (userId) => apiPost('/api/friend-requests', { userId }),
  accept: (requestId) => apiPost(`/api/friend-requests/${requestId}/accept`),
  reject: (requestId) => apiPost(`/api/friend-requests/${requestId}/reject`),
  block: (userId) => apiPost('/api/blocks', { userId }),
  unblock: (userId) => apiDelete(`/api/blocks/${userId}`)
};

export default friendService;
