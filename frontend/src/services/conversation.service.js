import { apiDelete, apiGet, apiPost, apiPut } from './api.js';

export const conversationService = {
  list: () => apiGet('/api/conversations'),
  get: (id) => apiGet(`/api/conversations/${id}`),
  create: (userId) => apiPost('/api/conversations', { userId, isGroup: false }),
  createGroup: ({ name, memberIds }) =>
    apiPost('/api/conversations', { isGroup: true, name, memberIds }),
  // pin/archive are server-side toggles — there are no separate un* routes.
  pin: (id) => apiPut(`/api/conversations/${id}/pin`),
  unpin: (id) => apiPut(`/api/conversations/${id}/pin`),
  archive: (id) => apiPut(`/api/conversations/${id}/archive`),
  unarchive: (id) => apiPut(`/api/conversations/${id}/archive`),
  setDisappearTimer: (id, timer) =>
    apiPut(`/api/conversations/${id}/disappear-timer`, { timer }),
  addMember: (id, userId) => apiPost(`/api/conversations/${id}/members`, { userId }),
  removeMember: (id, userId) => apiDelete(`/api/conversations/${id}/members/${userId}`),
  invite: (id) => apiPost(`/api/conversations/${id}/invite`),
  joinByCode: (token) => apiPost(`/api/conversations/join/${encodeURIComponent(token)}`, {}),
  messages: (id, { before, limit = 50 } = {}) => {
    const params = new URLSearchParams();
    if (before) params.set('before', before);
    params.set('limit', String(limit));
    return apiGet(`/api/conversations/${id}/messages?${params}`);
  }
};

export default conversationService;
