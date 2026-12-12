import { apiGet, apiPost } from './api.js';
import { getDeviceUuid } from '../config.js';

function browserInfo() {
  const ua = navigator.userAgent;
  let browserName = 'Unknown';
  let browserVersion = '';
  let os = 'Unknown';
  if (ua.includes('Chrome') && !ua.includes('Edg')) {
    browserName = 'Chrome';
    browserVersion = ua.match(/Chrome\/([\d.]+)/)?.[1] || '';
  } else if (ua.includes('Edg')) {
    browserName = 'Edge';
    browserVersion = ua.match(/Edg\/([\d.]+)/)?.[1] || '';
  } else if (ua.includes('Firefox')) {
    browserName = 'Firefox';
    browserVersion = ua.match(/Firefox\/([\d.]+)/)?.[1] || '';
  } else if (ua.includes('Safari') && !ua.includes('Chrome')) {
    browserName = 'Safari';
    browserVersion = ua.match(/Version\/([\d.]+)/)?.[1] || '';
  }
  if (ua.includes('Windows')) os = 'Windows';
  else if (ua.includes('Mac OS')) os = 'macOS';
  else if (ua.includes('Linux')) os = 'Linux';
  else if (ua.includes('Android')) os = 'Android';
  else if (ua.includes('iOS')) os = 'iOS';
  return { browserName, browserVersion, os };
}

export const authService = {
  me: () => apiGet('/api/auth/me'),
  login: (login, password) =>
    apiPost('/api/auth/login', {
      login,
      password,
      deviceUuid: getDeviceUuid(),
      browserInfo: browserInfo()
    }),
  google: (idToken) =>
    apiPost('/api/auth/google', {
      idToken,
      deviceUuid: getDeviceUuid(),
      browserInfo: browserInfo()
    }),
  mfa: (mfaToken, code, trustDevice = false) =>
    apiPost('/api/auth/login/mfa', { mfaToken, code, trustDevice }),
  signup: (payload) => apiPost('/api/auth/signup', payload),
  logout: () => apiPost('/api/auth/logout', {}),
  verifyEmail: (token) => apiPost('/api/auth/verify-email', { token }),
  resendVerification: (email) => apiPost('/api/auth/resend-verification', { email }),
  forgotPassword: (email) => apiPost('/api/auth/forgot-password', { email }),
  resetPassword: (data) => apiPost('/api/auth/reset-password', data),
  createDesktopCode: () => apiPost('/api/auth/desktop-code', {}),
  exchangeDesktopCode: (code) => apiPost('/api/auth/desktop-exchange', { code })
};

export default authService;
