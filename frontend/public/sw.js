/**
 * Vybe Service Worker
 * Handles PWA offline support, push notifications, and background call handling
 */

// Bumping the version purges older caches on activate. This matters here:
// during an earlier bug the backend corrupted /assets/index-*.js, and this SW
// caches assets cache-first, so a stale corrupted bundle could be served
// forever. A new cache name makes every client fetch a clean copy.
const CACHE_NAME = 'vybe-v7';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  // Add other critical assets
];

const CACHE_STRATEGIES = {
  // Cache first for static assets
  static: 'cache-first',
  // Network first for API calls
  api: 'network-first',
  // Stale while revalidate for media
  media: 'stale-while-revalidate',
};

// Install event - cache static assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    })
  );
  self.skipWaiting();
});

// Activate event - clean old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

// Fetch event - implement caching strategies
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') return;

  // Skip chrome-extension, blob, data URLs
  if (!url.protocol.startsWith('http')) return;

  // Skip cross-origin requests (Google Fonts, LiveKit Cloud, Google GSI, etc.)
  if (url.origin !== self.location.origin) return;

  // Never intercept API or WebSocket requests in the service worker
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws/')) return;

  // Never intercept Vite dev server modules or HMR requests
  if (
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/@') ||
    url.searchParams.has('v') ||
    url.searchParams.has('t')
  ) {
    return;
  }

  // Determine strategy based on URL
  let strategy = 'network-first';
  if (url.pathname.startsWith('/assets/') || url.pathname.match(/\.(png|jpg|svg|woff2?)$/)) {
    strategy = 'cache-first';
  } else if (url.pathname.startsWith('/api/')) {
    strategy = 'network-first';
  }

  event.respondWith(handleRequest(request, strategy));
});

async function handleRequest(request, strategy) {
  const cache = await caches.open(CACHE_NAME);

  switch (strategy) {
    case 'cache-first': {
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      } catch {
        return new Response('Offline', { status: 503 });
      }
    }
    case 'network-first': {
      try {
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      } catch {
        const cached = await cache.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          const fallback = await cache.match('/index.html');
          if (fallback) return fallback;
        }
        return new Response(JSON.stringify({ error: 'Offline' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }
    case 'stale-while-revalidate': {
      const cached = await cache.match(request);
      const fetchPromise = fetch(request).then((response) => {
        if (response.ok) cache.put(request, response.clone());
        return response;
      }).catch(() => cached);
      return cached || fetchPromise;
    }
    default:
      return fetch(request);
  }
}

// Push notification event
self.addEventListener('push', (event) => {
  if (!event.data) return;

  try {
    const data = event.data.json();
    const { title, body, icon, badge, tag, data: payload, actions, requireInteraction, vibrate } = data;

    const options = {
      body,
      icon: icon || '/icons/icon-192x192.png',
      badge: badge || '/icons/badge-72x72.png',
      tag: tag || 'vybe-notification',
      data: payload || {},
      actions: actions || [
        { action: 'answer', title: 'Answer' },
        { action: 'decline', title: 'Decline' },
      ],
      requireInteraction: requireInteraction !== false,
      vibrate: vibrate || [200, 100, 200],
      timestamp: Date.now(),
    };

    event.waitUntil(
      self.registration.showNotification(title, options)
    );
  } catch (err) {
    console.error('[SW] Push notification error:', err);
  }
});

// Notification click event
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const { action, data } = event.notification;
  const callId = data?.callId;
  const conversationId = data?.conversationId;

  let targetUrl = '/';

  switch (action) {
    case 'answer':
      if (callId) targetUrl = `/call/${callId}?autoAnswer=true`;
      break;
    case 'decline':
      // Send decline via background sync
      if (callId) {
        sendDeclineCall(callId);
      }
      return;
    case 'view':
      if (conversationId) targetUrl = `/?conversation=${conversationId}`;
      break;
    default:
      if (callId) targetUrl = `/call/${callId}`;
      else if (conversationId) targetUrl = `/?conversation=${conversationId}`;
  }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Try to focus existing window
      for (const client of clientList) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.postMessage({ type: 'NAVIGATE', url: targetUrl });
          return client.focus();
        }
      }
      // Open new window
      return clients.openWindow(targetUrl);
    })
  );
});

// Notification close event
self.addEventListener('notificationclose', (event) => {
  const { data } = event.notification;
  if (data?.callId) {
    // Track missed call
    sendMissedCall(data.callId);
  }
});

// Background sync for offline actions
self.addEventListener('sync', (event) => {
  if (event.tag === 'send-message') {
    event.waitUntil(sendQueuedMessages());
  } else if (event.tag === 'decline-call') {
    event.waitUntil(sendDeclineCall(event.tagData?.callId));
  } else if (event.tag === 'missed-call') {
    event.waitUntil(sendMissedCall(event.tagData?.callId));
  }
});

// Message event from main thread
self.addEventListener('message', (event) => {
  const { type, payload } = event.data;

  switch (type) {
    case 'SKIP_WAITING':
      self.skipWaiting();
      break;
    case 'SUBSCRIBE_PUSH':
      subscribeToPush(payload);
      break;
    case 'UNSUBSCRIBE_PUSH':
      unsubscribeFromPush();
      break;
    case 'GET_SUBSCRIPTION':
      getPushSubscription().then((sub) => {
        event.ports[0].postMessage({ subscription: sub });
      });
      break;
    case 'QUEUE_MESSAGE':
      queueMessage(payload);
      break;
  }
});

// Push subscription management
async function subscribeToPush(vapidPublicKey) {
  try {
    const registration = await self.registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });
    return registration;
  } catch (err) {
    console.error('[SW] Push subscription failed:', err);
    throw err;
  }
}

async function unsubscribeFromPush() {
  const subscription = await self.registration.pushManager.getSubscription();
  if (subscription) {
    await subscription.unsubscribe();
  }
}

async function getPushSubscription() {
  return self.registration.pushManager.getSubscription();
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

// Queue messages for background sync
async function queueMessage(message) {
  const db = await openDB();
  await db.put('messages', { ...message, timestamp: Date.now() });
  await self.registration.sync.register('send-message');
}

async function sendQueuedMessages() {
  const db = await openDB();
  const messages = await db.getAll('messages');
  for (const msg of messages) {
    try {
      await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(msg),
      });
      await db.delete('messages', msg.id);
    } catch (err) {
      console.error('[SW] Failed to send queued message:', err);
    }
  }
}

// Handle call actions
async function sendDeclineCall(callId) {
  try {
    await fetch(`/api/calls/${callId}/decline`, { method: 'POST' });
  } catch (err) {
    console.error('[SW] Failed to decline call:', err);
  }
}

async function sendMissedCall(callId) {
  try {
    await fetch(`/api/calls/${callId}/missed`, { method: 'POST' });
  } catch (err) {
    console.error('[SW] Failed to record missed call:', err);
  }
}

// IndexedDB for offline storage
function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('vybe-offline', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('messages')) {
        db.createObjectStore('messages', { keyPath: 'id', autoIncrement: true });
      }
    };
  });
}

// Periodic background sync (if supported)
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'check-messages') {
    event.waitUntil(checkForNewMessages());
  }
});

async function checkForNewMessages() {
  // Poll for new messages when app is in background
  try {
    const response = await fetch('/api/conversations/unread-count');
    const data = await response.json();
    if (data.count > 0) {
      // Show silent notification badge update
      await self.registration.showNotification('Vybe', {
        body: `${data.count} new message${data.count > 1 ? 's' : ''}`,
        tag: 'unread-count',
        silent: true,
        icon: '/icons/badge-72x72.png',
      });
    }
  } catch (err) {
    console.error('[SW] Periodic sync failed:', err);
  }
}

console.log('[SW] Vybe Service Worker loaded');