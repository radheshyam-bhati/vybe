import { apiDelete, apiGet, apiPost } from './api.js';

export const messageService = {
  send: (data) => apiPost('/api/messages', data),
  delete: (id) => apiDelete(`/api/messages/${id}`),
  react: (id, emoji) => apiPost(`/api/messages/${id}/reactions`, { reaction: emoji }),
  unreact: (id) => apiDelete(`/api/messages/${id}/reactions`),
  threads: (parentId) => apiGet(`/api/threads/${parentId}`),
  reply: (data) => apiPost('/api/threads', data)
};

export default messageService;
