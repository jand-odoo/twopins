import { useEffect, useRef } from 'react';

/**
 * Live updates: while the app is on screen it keeps a WebSocket to /api/live, and reloads
 * its data (`onChange`) whenever either of you changes something. Closes in the background,
 * reconnects with backoff, and catches up after a dropped connection.
 */
export function useLive(onChange: () => void, enabled: boolean) {
  const live = useRef(onChange);
  live.current = onChange;
  useEffect(() => {
    if (!enabled || typeof WebSocket === 'undefined') return;
    let ws: WebSocket | null = null, retry = 0, timer = 0, ping = 0, soon = 0, stopped = false;
    const reload = () => { clearTimeout(soon); soon = window.setTimeout(() => live.current(), 250); };
    const open = () => {
      if (stopped || ws || document.visibilityState !== 'visible') return;
      const s = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/live');
      ws = s;
      s.onopen = () => {
        if (retry > 0) reload(); // missed changes while we were cut off
        retry = 0;
        ping = window.setInterval(() => { if (s.readyState === WebSocket.OPEN) s.send('ping'); }, 25_000);
      };
      s.onmessage = e => {
        if (e.data === 'pong') return;
        try { if (JSON.parse(e.data).type === 'changed') reload(); } catch { /* not for us */ }
      };
      s.onclose = () => {
        clearInterval(ping);
        if (ws === s) ws = null;
        if (!stopped && document.visibilityState === 'visible') timer = window.setTimeout(open, Math.min(30_000, 1000 * 2 ** retry++));
      };
    };
    const close = () => { clearTimeout(timer); clearInterval(ping); const s = ws; ws = null; s?.close(1000); };
    const onShow = () => (document.visibilityState === 'visible' ? open() : close());
    document.addEventListener('visibilitychange', onShow);
    addEventListener('online', open);
    open();
    return () => {
      stopped = true;
      close();
      clearTimeout(soon);
      document.removeEventListener('visibilitychange', onShow);
      removeEventListener('online', open);
    };
  }, [enabled]);
}

// ---- New app versions ----------------------------------------------------------------
// The service worker normally swaps in a new version by itself, but iOS can cut that short when
// the app is closed quickly. So the app also asks the server which version is live
// (/version.json, never cached). If it's newer than the one running, it nudges the service
// worker; if that hasn't taken over within 20 seconds, it drops the saved copy and loads fresh.

export const APP_VERSION = __APP_VERSION__;
let pending = false;   // a new version is ready; reload when you're not in the middle of something
let forcing = 0;

const busy = () => !!document.querySelector('.sheet, #photoViewer') || !!document.activeElement?.matches('input, textarea, select');
function reloadWhenFree() { if (busy()) pending = true; else location.reload(); }

const dropWorker = async () => { for (const r of (await navigator.serviceWorker?.getRegistrations()) ?? []) await r.unregister(); };

async function hardRefresh() {
  // At most once every 2 minutes, so a half-finished deploy can't make it loop.
  const last = Number(sessionStorage.getItem('hardRefreshAt') || 0);
  if (Date.now() - last < 120_000) return;
  sessionStorage.setItem('hardRefreshAt', String(Date.now()));
  await dropWorker();
  for (const k of (await caches?.keys()) ?? []) await caches.delete(k);
  reloadWhenFree();
}

/** Sign in again. The saved app opens without asking Cloudflare Access, so step around it once: the reload
 *  goes to the network, Access shows its sign-in page, and the app saves itself again afterwards. */
export async function signInAgain() {
  await dropWorker().catch(() => {});
  location.reload();
}

/** Ask the server for the live version; update if ours is older. Safe to call often. */
export async function checkForUpdate() {
  if (import.meta.env.DEV) return;
  try {
    const res = await fetch('/version.json', { cache: 'no-store' });
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return; // e.g. signed out
    const { version } = await res.json() as { version?: string };
    if (!version || version === APP_VERSION) return;
    const reg = await navigator.serviceWorker?.getRegistration();
    await reg?.update().catch(() => {});
    clearTimeout(forcing);
    forcing = window.setTimeout(hardRefresh, reg ? 20_000 : 0);
  } catch { /* offline: try again later */ }
}

/**
 * Look for a new version when the app opens, comes to the front, and every 5 minutes while it
 * stays open (pull to refresh calls checkForUpdate too). Reloads once it's in, unless you're
 * typing or have a sheet or photo open; then the next time the app goes to the background.
 */
export function useAppUpdates() {
  useEffect(() => {
    const sw = navigator.serviceWorker;
    const hadOne = !!sw?.controller; // the very first install isn't an update
    const onTakeover = () => { if (!hadOne) return; clearTimeout(forcing); reloadWhenFree(); };
    const onShow = () => {
      if (document.visibilityState === 'hidden') { if (pending) location.reload(); return; }
      checkForUpdate();
    };
    sw?.addEventListener('controllerchange', onTakeover);
    document.addEventListener('visibilitychange', onShow);
    const every = window.setInterval(() => { if (document.visibilityState === 'visible') checkForUpdate(); }, 5 * 60_000);
    checkForUpdate();
    return () => {
      clearInterval(every);
      sw?.removeEventListener('controllerchange', onTakeover);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, []);
}
