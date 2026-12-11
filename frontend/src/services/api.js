import { API_BASE } from '../config.js';

const CSRF_KEY = 'vybe-csrf-token';
const CSRF_HDR_KEY = 'vybe-csrf-header';

function csrfStore() {
  return {
    get: () => sessionStorage.getItem(CSRF_KEY),
    set: (t) => t && sessionStorage.setItem(CSRF_KEY, t),
    clear: () => sessionStorage.removeItem(CSRF_KEY),
    getHeader: () => sessionStorage.getItem(CSRF_HDR_KEY) || 'X-CSRF-TOKEN',
    setHeader: (h) => h && sessionStorage.setItem(CSRF_HDR_KEY, h)
  };
}

let csrfInFlight = null;

async function fetchCsrfToken() {
  if (csrfInFlight) return csrfInFlight;
  csrfInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/csrf`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data?.token) {
        csrfStore().set(data.token);
        if (data.headerName) csrfStore().setHeader(data.headerName);
      }
      return data?.token || null;
    } catch {
      return null;
    } finally {
      csrfInFlight = null;
    }
  })();
  return csrfInFlight;
}

function readXsrfCookie() {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export async function ensureCsrfToken() {
  const cookieToken = readXsrfCookie();
  if (cookieToken) {
    csrfStore().set(cookieToken);
    return cookieToken;
  }
  if (!csrfStore().get()) await fetchCsrfToken();
  return readXsrfCookie() || csrfStore().get();
}

/**
 * Unified request helper. Returns the parsed JSON body; throws ApiError with
 * a user-friendly message on non-2xx responses (after one CSRF retry).
 */
export async function api(method, path, { body, headers = {}, formData, raw = false } = {}) {
  await ensureCsrfToken();

  const config = { method, credentials: 'include', headers: { ...headers } };
  if (formData) {
    config.body = formData;
  } else if (body !== undefined) {
    config.headers['Content-Type'] = 'application/json';
    config.body = JSON.stringify(body);
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase())) {
    const token = readXsrfCookie() || csrfStore().get();
    if (token) config.headers[csrfStore().getHeader()] = token;
  }

  let res = await fetch(`${API_BASE}${path}`, config);

  // One CSRF retry with a fresh token
  if (res.status === 403 && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase())) {
    csrfStore().clear();
    const fresh = await fetchCsrfToken();
    const retryToken = readXsrfCookie() || fresh;
    if (retryToken) {
      config.headers[csrfStore().getHeader()] = retryToken;
      res = await fetch(`${API_BASE}${path}`, config);
    }
  }

  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const err = new Error(data?.message || data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  if (res.ok && /^\/api\/auth\/(login|google|signup|logout)/.test(path)) {
    csrfStore().clear();
  }

  if (raw) return { res, data };
  return data?.data !== undefined && data?.success !== undefined ? data.data : data;
}

export const apiGet = (path, opts) => api('GET', path, opts);
export const apiPost = (path, body, opts) => api('POST', path, { ...opts, body });
export const apiPut = (path, body, opts) => api('PUT', path, { ...opts, body });
export const apiPatch = (path, body, opts) => api('PATCH', path, { ...opts, body });
export const apiDelete = (path, opts) => api('DELETE', path, opts);

export default { get: apiGet, post: apiPost, put: apiPut, patch: apiPatch, delete: apiDelete, ensureCsrfToken };
