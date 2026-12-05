import { useEffect, useRef } from 'react';
import { GOOGLE_CLIENT_ID } from '../../config.js';

// google.accounts.id.initialize must only be called once per page load —
// re-initializing repeatedly (StrictMode double effects, re-renders, or
// navigating between login/signup) triggers GSI warnings and unpredictable
// behavior. renderButton() may still be called on every mount.
let gsiInitialized = false;

/**
 * Renders the Google Identity Services button. The GSI script is loaded from
 * index.html; we initialize it here with the app's client id.
 */
export default function GoogleButton({ onToken, label = 'Continue with Google' }) {
  const holderRef = useRef(null);
  const firedRef = useRef(false);
  // Keep the latest callback without re-running the effect on every render.
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    const gsi = window.google?.accounts?.id;
    if (!gsi) return;

    if (!gsiInitialized) {
      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          if (response?.credential && !firedRef.current) {
            firedRef.current = true;
            onTokenRef.current(response.credential);
          }
        },
        auto_select: false,
        cancel_on_tap_outside: true
      });
      gsiInitialized = true;
    }

    if (holderRef.current) {
      gsi.renderButton(holderRef.current, {
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text: label.includes('Google') ? 'signin_with' : 'continue_with',
        width: holderRef.current.clientWidth || 320
      });
    }
    return () => {
      firedRef.current = false;
    };
  }, [label]);

  return <div ref={holderRef} className="flex w-full items-center justify-center overflow-hidden" />;
}
