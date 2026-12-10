import { apiGet, apiPost, apiPut, apiDelete } from './api.js';
import { getDeviceUuid } from '../config.js';

export const settingsService = {
  me: () => apiGet('/api/users/me'),
  updateProfile: (payload) => apiPut('/api/users/me', payload),
  uploadAvatar: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiPost('/api/users/me/avatar', null, { formData });
  },
  changePassword: (currentPassword, newPassword) =>
    apiPut('/api/users/me/password', { currentPassword, newPassword }),
  deleteAccount: (confirmation) =>
    apiDelete('/api/users/me', { body: { confirmation } }),

  getSettings: () => apiGet('/api/users/me/settings'),
  updateSettings: (payload) => apiPut('/api/users/me/settings', payload),

  mfaStatus: () => apiGet('/api/auth/mfa/status'),
  mfaSetup: () => apiPost('/api/auth/mfa/setup', {}),
  mfaEnable: (code) => apiPost('/api/auth/mfa/enable', { code }),
  mfaDisable: (code) => apiPost('/api/auth/mfa/disable', { code }),
  mfaBackupCodes: (code) => apiPost('/api/auth/mfa/backup-codes', { code }),
  mfaVerify: (code) => apiPost('/api/auth/mfa/verify', { code }),

  devices: () => apiGet('/api/devices', { headers: { 'X-Device-Uuid': getDeviceUuid() } }),
  updateDevice: (id, payload) => apiPut(`/api/devices/${id}`, payload),
  removeDevice: (id) => apiDelete(`/api/devices/${id}`),
  revokeOtherDevices: () =>
    apiPost('/api/devices/revoke-others', {}, { headers: { 'X-Device-Uuid': getDeviceUuid() } }),
};

export default settingsService;
