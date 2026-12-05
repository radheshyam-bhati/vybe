const API_BASE = window.API_BASE || '';
const WS_BASE = window.WS_BASE || `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;

const _origFetch = window.fetch.bind(window);
window.fetch = (url, opts) => {
    if (typeof url === 'string' && url.startsWith('/api/'))
        return _origFetch(API_BASE + url, opts);
    return _origFetch(url, opts);
};

export { API_BASE, WS_BASE };

export default { API_BASE, WS_BASE };
