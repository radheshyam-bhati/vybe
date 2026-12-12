import { authService } from '../services/auth.service.js';

/**
 * Completes browser-to-desktop authentication handoff when ?desktop_auth=1 is active.
 * Mints a single-use handoff code and returns the vybe://auth?code=... deep link.
 */
export async function completeDesktopBrowserAuth() {
  const res = await authService.createDesktopCode();
  const code = res?.data?.code;
  if (!code) {
    throw new Error('Could not generate desktop sign-in code.');
  }
  const deepLink = `vybe://auth?code=${encodeURIComponent(code)}`;
  window.location.href = deepLink;
  return deepLink;
}
