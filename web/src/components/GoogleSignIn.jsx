import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';

const GIS_SRC = 'https://accounts.google.com/gsi/client';
let loading = null;

function loadGis() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GIS_SRC; s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { loading = null; reject(new Error('Could not load Google sign-in')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/**
 * Google sign-in button. The browser gets an ID token from Google and sends it to /api/auth/google,
 * where the server verifies it. Renders nothing when GOOGLE_CLIENT_ID is not configured.
 */
export function GoogleSignIn({ clientId, onSuccess, onError }) {
  const ref = useRef(null);
  const [state, setState] = useState('idle');

  useEffect(() => {
    if (!clientId) return undefined;
    let alive = true;
    loadGis().then(() => {
      if (!alive || !ref.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async ({ credential }) => {
          try {
            const data = await api('/auth/google', { method: 'POST', body: { credential } });
            onSuccess?.(data);
          } catch (e) {
            onError?.(e.message || 'Google sign-in failed');
          }
        },
      });
      window.google.accounts.id.renderButton(ref.current, { theme: 'filled_black', size: 'large', width: 320, text: 'continue_with' });
      setState('ready');
    }).catch(() => { if (alive) setState('unavailable'); });
    return () => { alive = false; };
  }, [clientId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!clientId) return null;
  return (
    <div className="google-wrap">
      <div ref={ref} className="google-btn" aria-label="Sign in with Google" />
      {state === 'unavailable' && <p className="small muted" style={{ textAlign: 'center' }}>Google sign-in can't load right now. Use your email instead.</p>}
    </div>
  );
}
