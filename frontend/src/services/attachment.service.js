import { apiDelete, apiGet, apiPost } from './api.js';
import { API_BASE } from '../config.js';

export const attachmentService = {
  upload: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiPost('/api/attachments/upload', null, { formData });
  },

  // Authenticated download URL — same-origin cookie auth means <img>/<a> can
  // use this directly when API_BASE === origin; cross-origin setups should go
  // through fetchBlob() instead.
  url: (id) => `${API_BASE}/api/attachments/${id}`,

  fetchBlob: async (id) => {
    const res = await fetch(`${API_BASE}/api/attachments/${id}`, { credentials: 'include' });
    if (!res.ok) throw new Error(`Download failed (${res.status})`);
    return res.blob();
  },

  remove: (id) => apiDelete(`/api/attachments/${id}`)
};

export default attachmentService;
