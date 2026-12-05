import React from 'react';
import ReactDOM from 'react-dom/client';
// Config first: installs window shims the E2EE stack needs at import time.
import './config.js';
import './index.css';
import App from './App.jsx';
import { initPushNotifications } from './services/pushNotifications.js';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Register Service Worker & Initialize Push Notifications
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      // Get VAPID public key from config
      const vapidKey = window.VYBE_CONFIG?.vapidPublicKey ||
                       import.meta.env.VITE_VAPID_PUBLIC_KEY ||
                       '';

      if (vapidKey) {
        await initPushNotifications(vapidKey);
      }

      // Register SW regardless
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      console.log('[SW] Registered:', reg.scope);
    } catch (err) {
      console.warn('[SW] Registration failed:', err);
    }
  });
}
