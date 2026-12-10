/**
 * Push Notification Service
 * Handles service worker registration, push subscription, and call notifications
 */

import { apiGet, apiPost } from './api.js';
import { useAuthStore } from '../store/authStore.js';
import { useUiStore } from '../store/uiStore.js';

let swRegistration = null;
let vapidPublicKey = null;

/**
 * Initialize push notifications
 * @param {string} publicKey - VAPID public key from backend
 */
export async function initPushNotifications(publicKey) {
  // Fall back to the backend's VAPID public key when none was injected.
  if (!publicKey) {
    try {
      const res = await apiGet('/api/push/notification/vapid-key');
      publicKey = res?.publicKey || res?.data?.publicKey || null;
    } catch {
      try {
        const res = await apiGet('/api/push/vapid-public-key');
        publicKey = res?.data?.publicKey || res?.publicKey || null;
      } catch {
        publicKey = null;
      }
    }
  }
  vapidPublicKey = publicKey || null;

  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    console.warn('[Push] Service Worker or Push API not supported');
    return { supported: false };
  }

  try {
    // Register service worker
    swRegistration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
    });

    console.log('[Push] Service Worker registered:', swRegistration.scope);

    // Handle updates
    swRegistration.addEventListener('updatefound', () => {
      const newWorker = swRegistration.installing;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          // New version available
          useUiStore.getState().toast('New version available. Refresh to update.', 'info', {
            action: { label: 'Refresh', onClick: () => window.location.reload() },
          });
        }
      });
    });

    // Get existing subscription
    const subscription = await swRegistration.pushManager.getSubscription();
    if (subscription) {
      console.log('[Push] Existing subscription found');
      await sendSubscriptionToServer(subscription);
      return { supported: true, subscribed: true, subscription };
    }

    return { supported: true, subscribed: false };
  } catch (err) {
    console.error('[Push] Registration failed:', err);
    return { supported: true, error: err.message };
  }
}

/**
 * Subscribe to push notifications
 * Should be called after user grants permission
 */
export async function subscribeToPush() {
  if (!swRegistration) {
    throw new Error('Service Worker not registered');
  }

  if (!vapidPublicKey) {
    // Lazy-fetch the VAPID key if init didn't run or the key wasn't injected.
    try {
      const res = await apiGet('/api/push/notification/vapid-key');
      vapidPublicKey = res?.publicKey || res?.data?.publicKey || null;
    } catch {
      /* fall through to the error below */
    }
    if (!vapidPublicKey) {
      throw new Error('Push notifications are not configured on this server');
    }
  }

  try {
    // Request notification permission
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      throw new Error('Notification permission denied');
    }

    // Subscribe
    const subscription = await swRegistration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
    });

    console.log('[Push] Subscribed:', subscription.endpoint);

    // Send to backend
    await sendSubscriptionToServer(subscription);

    return { success: true, subscription };
  } catch (err) {
    console.error('[Push] Subscription failed:', err);
    throw err;
  }
}

/**
 * Unsubscribe from push notifications
 */
export async function unsubscribeFromPush() {
  if (!swRegistration) return { success: false };

  try {
    const subscription = await swRegistration.pushManager.getSubscription();
    if (subscription) {
      await subscription.unsubscribe();
      await sendUnsubscribeToServer(subscription);
      console.log('[Push] Unsubscribed');
      return { success: true };
    }
    return { success: true };
  } catch (err) {
    console.error('[Push] Unsubscribe failed:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Get current push subscription
 */
export async function getPushSubscription() {
  if (!swRegistration) return null;
  return swRegistration.pushManager.getSubscription();
}

/**
 * Check if user is subscribed
 */
export async function isSubscribed() {
  const subscription = await getPushSubscription();
  return !!subscription;
}

/**
 * Send subscription to backend
 */
async function sendSubscriptionToServer(subscription) {
  try {
    const user = useAuthStore.getState().user;
    if (!user) return;

    await apiPost('/api/push/notification/subscribe', {
      subscription: {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: arrayBufferToBase64(subscription.getKey('p256dh')),
          auth: arrayBufferToBase64(subscription.getKey('auth')),
        },
      },
      userAgent: navigator.userAgent,
    });
  } catch (err) {
    console.error('[Push] Failed to send subscription:', err);
  }
}

/**
 * Send unsubscribe to backend
 */
async function sendUnsubscribeToServer(subscription) {
  try {
    await apiPost('/api/push/notification/unsubscribe', {
      endpoint: subscription.endpoint,
    });
  } catch (err) {
    console.error('[Push] Failed to send unsubscribe:', err);
  }
}

/**
 * Convert ArrayBuffer to base64 string
 */
function arrayBufferToBase64(buffer) {
  if (!buffer) return '';
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Convert base64 string to Uint8Array (for VAPID key)
 */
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

/**
 * Show local notification (for testing or foreground)
 */
export function showLocalNotification(title, options = {}) {
  if (!('Notification' in window)) return;

  const defaultOptions = {
    icon: '/icons/icon-192x192.png',
    badge: '/icons/badge-72x72.png',
    vibrate: [200, 100, 200],
    requireInteraction: true,
    tag: 'vybe-local',
    ...options,
  };

  if (Notification.permission === 'granted') {
    new Notification(title, defaultOptions);
  } else if (Notification.permission !== 'denied') {
    Notification.requestPermission().then((permission) => {
      if (permission === 'granted') {
        new Notification(title, defaultOptions);
      }
    });
  }
}

/**
 * Handle incoming call notification
 * Called when push message received for incoming call
 */
export function handleIncomingCallNotification(data) {
  const { callId, conversationId, fromName, callType, withVideo } = data;

  const actions = [
    { action: 'answer', title: 'Answer' },
    { action: 'decline', title: 'Decline' },
  ];

  const notification = new Notification(`Incoming ${callType} call`, {
    body: `${fromName} is calling...`,
    icon: '/icons/icon-192x192.png',
    badge: '/icons/badge-72x72.png',
    vibrate: [200, 100, 200, 100, 200],
    requireInteraction: true,
    tag: `call-${callId}`,
    data: { callId, conversationId, callType, withVideo },
    actions,
  });

  notification.onclick = (event) => {
    event.preventDefault();
    window.focus();
    // Navigate to call screen
    window.location.href = `/call/${callId}?autoAnswer=true`;
    notification.close();
  };

  // Auto-close after 30 seconds (call timeout)
  setTimeout(() => notification.close(), 30000);

  return notification;
}

/**
 * Handle missed call notification
 */
export function handleMissedCallNotification(data) {
  const { callId, fromName, callType, duration } = data;

  const notification = new Notification('Missed Call', {
    body: `${fromName} • ${callType} call${duration ? ` • ${duration}` : ''}`,
    icon: '/icons/icon-192x192.png',
    badge: '/icons/badge-72x72.png',
    vibrate: [200, 100, 200],
    tag: `missed-${callId}`,
    data: { callId },
    actions: [
      { action: 'callback', title: 'Call Back' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  });

  notification.onclick = (event) => {
    event.preventDefault();
    window.focus();
    if (event.action === 'callback') {
      window.location.href = `/call/new?peer=${data.fromUserId}`;
    }
    notification.close();
  };

  return notification;
}

/**
 * Handle new message notification
 */
export function handleNewMessageNotification(data) {
  const { conversationId, fromName, content, messageId } = data;

  const notification = new Notification(fromName, {
    body: content,
    icon: '/icons/icon-192x192.png',
    badge: '/icons/badge-72x72.png',
    vibrate: [100, 50, 100],
    tag: `message-${conversationId}`,
    data: { conversationId, messageId },
    actions: [
      { action: 'reply', title: 'Reply' },
      { action: 'view', title: 'View' },
    ],
  });

  notification.onclick = (event) => {
    event.preventDefault();
    window.focus();
    window.location.href = `/?conversation=${conversationId}`;
    notification.close();
  };

  return notification;
}

/**
 * Request notification permission explicitly
 */
export async function requestNotificationPermission() {
  if (!('Notification' in window)) {
    return { granted: false, reason: 'not-supported' };
  }

  if (Notification.permission === 'granted') {
    return { granted: true };
  }

  if (Notification.permission === 'denied') {
    return { granted: false, reason: 'denied' };
  }

  const permission = await Notification.requestPermission();
  return { granted: permission === 'granted', permission };
}

/**
 * Get notification permission state
 */
export function getNotificationPermission() {
  if (!('Notification' in window)) return 'not-supported';
  return Notification.permission;
}

/**
 * Ask the backend to send a test push to the current user's subscriptions.
 */
export async function sendTestPush() {
  try {
    const res = await apiPost('/api/push/notification/test', {
      title: 'Vybe test',
      body: 'Push notifications are working.',
      tag: 'test'
    });
    return res?.data || res || { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export default {
  initPushNotifications,
  subscribeToPush,
  unsubscribeFromPush,
  sendTestPush,
  getPushSubscription,
  isSubscribed,
  showLocalNotification,
  handleIncomingCallNotification,
  handleMissedCallNotification,
  handleNewMessageNotification,
  requestNotificationPermission,
  getNotificationPermission,
};