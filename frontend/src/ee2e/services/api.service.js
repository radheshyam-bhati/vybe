import { API_BASE } from '../config/config.js';

function csrfTokenStorage() {
    const KEY = 'vybe-csrf-token';
    const HDR = 'vybe-csrf-header';
    return {
        get: () => sessionStorage.getItem(KEY),
        set: (t) => { if (t) sessionStorage.setItem(KEY, t); },
        clear: () => sessionStorage.removeItem(KEY),
        getHeader: () => sessionStorage.getItem(HDR) || 'X-CSRF-TOKEN',
        setHeader: (h) => { if (h) sessionStorage.setItem(HDR, h); }
    };
}

async function fetchCsrfToken() {
    try {
        const res = await fetch(`${API_BASE}/api/csrf`, { credentials: 'include' });
        if (!res.ok) return null;
        const data = await res.json();
        if (data?.token) {
            csrfStore.set(data.token);
            if (data.headerName) csrfStore.setHeader(data.headerName);
        }
        return data?.token || null;
    } catch {
        return null;
    }
}

const csrfStore = csrfTokenStorage();

class ApiService {
    async ensureCsrfToken() {
        if (!csrfStore.get()) {
            const token = await fetchCsrfToken();
            if (token) csrfStore.set(token);
        }
        return csrfStore.get();
    }

    async request(method, path, options = {}) {
        const { body, headers = {}, credentials = 'include' } = options;
        const config = {
            method,
            credentials,
            headers: { ...headers }
        };
        if (body && !(body instanceof FormData)) {
            config.headers['Content-Type'] = 'application/json';
            config.body = JSON.stringify(body);
        } else if (body instanceof FormData) {
            config.body = body;
        }

        // Attach CSRF token for mutating requests
        if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase())) {
            const token = csrfStore.get() || await this.ensureCsrfToken();
            if (token) {
                config.headers[csrfStore.getHeader()] = token;
            }
        }

        const res = await fetch(`${API_BASE}${path}`, config);

        // If 403 CSRF failure, retry once with fresh token
        if (res.status === 403) {
            csrfStore.clear();
            const newToken = await fetchCsrfToken();
            if (newToken) {
                csrfStore.set(newToken);
                config.headers[csrfStore.getHeader()] = newToken;
                const retryRes = await fetch(`${API_BASE}${path}`, config);
                const retryText = await retryRes.text();
                try {
                    return { res: retryRes, data: JSON.parse(retryText) };
                } catch {
                    return { res: retryRes, data: retryText };
                }
            }
        }

        const text = await res.text();
        try {
            return { res, data: JSON.parse(text) };
        } catch {
            return { res, data: text };
        }
    }

    get(path, options = {}) { return this.request('GET', path, options); }
    post(path, body, options = {}) { return this.request('POST', path, { ...options, body }); }
    put(path, body, options = {}) { return this.request('PUT', path, { ...options, body }); }
    delete(path, options = {}) { return this.request('DELETE', path, options); }
    upload(path, formData, onProgress) {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('POST', `${API_BASE}${path}`, true);
            xhr.withCredentials = true;
            if (onProgress) {
                xhr.upload.addEventListener('progress', (e) => {
                    if (e.lengthComputable) {
                        onProgress(Math.round((e.loaded / e.total) * 100));
                    }
                });
            }
            xhr.addEventListener('load', () => {
                if (xhr.status >= 200 && xhr.status < 300) {
                    try { resolve(JSON.parse(xhr.responseText)); }
                    catch { reject(new Error('Invalid response')); }
                } else {
                    try {
                        const err = JSON.parse(xhr.responseText);
                        reject(new Error(err.message || 'Upload failed'));
                    } catch { reject(new Error('Upload failed (' + xhr.status + ')')); }
                }
            });
            xhr.addEventListener('error', () => reject(new Error('Network error')));
            xhr.addEventListener('abort', () => reject(new Error('Upload cancelled')));
            xhr.send(formData);
        });
    }
}

export const apiService = new ApiService();
export default apiService;
