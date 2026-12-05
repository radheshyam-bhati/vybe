import { apiGet, apiPost, apiPut, apiDelete } from './api.js';

/**
 * Admin console API. The admin session is cookie-based (httpOnly), so these
 * calls ride along with the existing credentials: 'include' handling in api.js.
 */
export const adminService = {
  login: (username, password) => apiPost('/api/admin/login', { username, password }),
  logout: () => apiPost('/api/admin/logout', {}),
  me: () => apiGet('/api/admin/me'),

  dashboard: () => apiGet('/api/admin/dashboard'),
  activity: (filter = 'week') => apiGet(`/api/admin/activity?filter=${filter}`),

  listUsers: ({ q = '', page = 0, size = 20, sort = 'createdAt', dir = 'desc' } = {}) =>
    apiGet(`/api/admin/users?q=${encodeURIComponent(q)}&page=${page}&size=${size}&sort=${sort}&dir=${dir}`),
  suspendUser: (id) => apiPut(`/api/admin/users/${id}/suspend`, {}),
  deleteUser: (id) => apiDelete(`/api/admin/users/${id}`),

  listDevices: ({ page = 0, size = 20, sort = 'createdAt', dir = 'desc' } = {}) =>
    apiGet(`/api/admin/devices?page=${page}&size=${size}&sort=${sort}&dir=${dir}`),
  forceRemoveDevice: (id) => apiDelete(`/api/admin/devices/${id}`),

  listReports: ({ status = '', page = 0, size = 20 } = {}) =>
    apiGet(`/api/admin/reports?${status ? `status=${status}&` : ''}page=${page}&size=${size}`),
  reviewReport: (id, status) => apiPut(`/api/admin/reports/${id}/review`, { status }),

  logs: ({ filter = 'week', page = 0, size = 20 } = {}) =>
    apiGet(`/api/admin/logs?filter=${filter}&page=${page}&size=${size}`)
};

export default adminService;
