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
  const isDesktop = Boolean(window.vybeDesktop?.isDesktop && window.vybeDesktop?.openExternalAuth);

  useEffect(() => {
    if (isDesktop) return;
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
  }, [isDesktop, label]);

  if (isDesktop) {
    const targetPath = window.location.pathname.includes('signup') ? '/signup' : '/login';
    const externalUrl = `${window.location.origin}${targetPath}?desktop_auth=1`;
    return (
      <button
        type="button"
        onClick={() => window.vybeDesktop.openExternalAuth(externalUrl)}
        className="flex h-10 w-full cursor-pointer items-center justify-center gap-2.5 rounded-full border border-border bg-card px-4 text-sm font-medium text-foreground transition-colors hover:bg-accent"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
          <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
        </svg>
        <span>{label} in Browser</span>
      </button>
    );
  }

  return <div ref={holderRef} className="flex w-full items-center justify-center overflow-hidden" />;
}
