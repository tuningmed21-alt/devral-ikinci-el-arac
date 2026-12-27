'use client';
import { useEffect } from 'react';

export function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const isLocal = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/i.test(location.hostname);
    if (process.env.NODE_ENV !== 'production' && !isLocal) return;
    const register = () => { void navigator.serviceWorker.register('/sw.js').catch(() => {}); };
    if (document.readyState === 'complete') register();
    else { addEventListener('load', register, { once: true }); return () => removeEventListener('load', register); }
  }, []);
  return null;
}
