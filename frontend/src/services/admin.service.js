import { apiGet, apiPost, apiPut, apiDelete } from './api.js';

/**
 * Admin console API. The admin session is cookie-based (httpOnly), so these
 * calls ride along with the existing credentials: 'include' handling in api.js.
 */
export const adminService = {
  login: (username, password) => apiPost('/api/admin/login', { username, password }),
  logout: () => apiPost('/api/admin/logout', {}),
  me: () => apiGet('/api/admin/me'),
  updateMe: (email) => apiPut('/api/admin/me', { email }),
  changePassword: (currentPassword, newPassword) =>
    apiPost('/api/admin/change-password', { currentPassword, newPassword }),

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

  listMessageReports: ({ status = '', page = 0, size = 20 } = {}) =>
    apiGet(`/api/admin/message-reports?${status ? `status=${status}&` : ''}page=${page}&size=${size}`),
  resolveMessageReport: (id, status, resolution = '') =>
    apiPut(`/api/admin/message-reports/${id}/resolve`, { status, resolution }),

  logs: ({ filter = 'week', page = 0, size = 20 } = {}) =>
    apiGet(`/api/admin/logs?filter=${filter}&page=${page}&size=${size}`)
};

/**
 * Cached probe of the current admin session (cookie-based). `GET /api/admin/me`
 * returns 401 for ordinary users, so this must never surface as an error — it
 * only decides whether the admin entry points are shown in the UI.
 *
 * Not a security boundary: the server authorizes every /api/admin/* call
 * independently.
 */
let adminProbe = null;

export function checkAdminSession() {
  if (!adminProbe) {
    adminProbe = apiGet('/api/admin/me').then(
      () => true,
      () => false
    );
  }
  return adminProbe;
}

export function clearAdminSession() {
  adminProbe = null;
}

export default adminService;
