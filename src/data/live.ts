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

/**
 * New app versions: look for one whenever the app comes to the front (and every 5 minutes while
 * it stays open), and once it has taken
 * over, reload straight away, unless you're typing or have a sheet or photo open; then reload
 * the next time the app goes to the background.
 */
export function useAppUpdates() {
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const hadOne = !!sw.controller; // the very first install isn't an update
    let pending = false;
    const busy = () => !!document.querySelector('.sheet, #photoViewer') || !!document.activeElement?.matches('input, textarea, select');
    const onTakeover = () => { if (!hadOne) return; if (busy()) pending = true; else location.reload(); };
    const onShow = async () => {
      if (document.visibilityState === 'hidden') { if (pending) location.reload(); return; }
      (await sw.getRegistration())?.update().catch(() => {});
    };
    sw.addEventListener('controllerchange', onTakeover);
    document.addEventListener('visibilitychange', onShow);
    // Left open on screen? Look again every 5 minutes.
    const every = window.setInterval(() => { if (document.visibilityState === 'visible') onShow(); }, 5 * 60_000);
    return () => {
      clearInterval(every);
      sw.removeEventListener('controllerchange', onTakeover);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, []);
}
