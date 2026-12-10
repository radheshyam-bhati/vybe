import { apiDelete, apiGet, apiPost, apiPut } from './api.js';

export const messageService = {
  send: (data) => apiPost('/api/messages', data),
  update: (id, data) => apiPut(`/api/messages/${id}`, data),
  delete: (id) => apiDelete(`/api/messages/${id}`),
  react: (id, emoji) => apiPost(`/api/messages/${id}/reactions`, { reaction: emoji }),
  unreact: (id) => apiDelete(`/api/messages/${id}/reactions`),
  threads: (rootId) => apiGet(`/api/threads/${rootId}`),
  linkPreview: (url) => apiPost('/api/link-preview', { url }),
};

export default messageService;
