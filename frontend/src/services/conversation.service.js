import { apiDelete, apiGet, apiPost, apiPut } from './api.js';

export const conversationService = {
  list: () => apiGet('/api/conversations'),
  get: (id) => apiGet(`/api/conversations/${id}`),
  create: (userId) => apiPost('/api/conversations', { userId, isGroup: false }),
  createGroup: (data) => apiPost('/api/conversations/group', data),
  pin: (id) => apiPut(`/api/conversations/${id}/pin`),
  unpin: (id) => apiPut(`/api/conversations/${id}/unpin`),
  archive: (id) => apiPut(`/api/conversations/${id}/archive`),
  unarchive: (id) => apiPut(`/api/conversations/${id}/unarchive`),
  setDisappearTimer: (id, timer) =>
    apiPut(`/api/conversations/${id}/disappear-timer`, { timer }),
  members: (id) => apiGet(`/api/conversations/${id}/members`),
  addMember: (id, userId) => apiPost(`/api/conversations/${id}/members`, { userId }),
  removeMember: (id, userId) => apiDelete(`/api/conversations/${id}/members/${userId}`),
  invite: (id) => apiPost(`/api/conversations/${id}/invite`),
  messages: (id, { before, limit = 50 } = {}) => {
    const params = new URLSearchParams();
    if (before) params.set('before', before);
    params.set('limit', String(limit));
    return apiGet(`/api/conversations/${id}/messages?${params}`);
  },
  searchMessages: (id, q) =>
    apiGet(`/api/conversations/${id}/messages/search?q=${encodeURIComponent(q)}`)
};

export default conversationService;
