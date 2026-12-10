/**
 * Global configuration. Also installs the window shims the copied E2EE stack
 * (src/ee2e) expects: window.API_BASE / window.WS_BASE and the fetch prefix.
 * Must be imported before any ee2e module.
 */

export const API_BASE = import.meta.env.VITE_API_BASE || window.location.origin;
export const WS_BASE =
  import.meta.env.VITE_WS_BASE ||
  `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
export const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID || '859225432828-qpejpvvri30qhr54s2kqpu5epoagkrpe.apps.googleusercontent.com';
export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || '';

// ── window shims (used by src/ee2e/config/config.js and friends) ──
window.API_BASE = API_BASE;
window.WS_BASE = WS_BASE;
window.GOOGLE_CLIENT_ID = GOOGLE_CLIENT_ID;
window.VAPID_PUBLIC_KEY = VAPID_PUBLIC_KEY;

if (!window.__vybeFetchPatched) {
  window.__vybeFetchPatched = true;
  const origFetch = window.fetch.bind(window);
  window.fetch = (url, opts) => {
    if (typeof url === 'string' && url.startsWith('/api/')) {
      return origFetch(API_BASE + url, opts);
    }
    return origFetch(url, opts);
  };
}

export const DEVICE_UUID_KEY = 'vybe-device-uuid';

export function getDeviceUuid() {
  let uuid = localStorage.getItem(DEVICE_UUID_KEY);
  if (!uuid) {
    uuid = crypto.randomUUID();
    localStorage.setItem(DEVICE_UUID_KEY, uuid);
  }
  return uuid;
}
