import { useEffect, useState } from 'react';
import { api } from './api';

// Notifications on this phone (Web Push). iPhones allow them only for the home-screen app
// (iOS 16.4+), and only after a tap on our switch.
export type PushState = 'checking' | 'on' | 'off' | 'install' | 'denied' | 'unsupported';

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
const iPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** The app's service worker, or null (none in dev, or not ready within 4 s). */
async function worker() {
  if (!('serviceWorker' in navigator)) return null;
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>(r => setTimeout(() => r(null), 4000))]);
}

async function current(): Promise<PushState> {
  if (!supported()) return iPhone() && !standalone() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await worker();
  if (!reg) return 'unsupported';
  return (await reg.pushManager.getSubscription()) ? 'on' : 'off';
}

const keyBytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4)), c => c.charCodeAt(0));

/** Turn on (asks iOS for permission; must run from a tap). The server sends a "they're on" message. */
async function enable(): Promise<PushState> {
  if ((await Notification.requestPermission()) !== 'granted') return current();
  const reg = await worker();
  const { key } = await api.pushKey();
  if (!reg || !key) throw new Error('Notifications aren’t set up yet');
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  await api.pushOn(sub.toJSON(), true);
  return 'on';
}

async function disable(): Promise<PushState> {
  const sub = await (await worker())?.pushManager.getSubscription();
  if (sub) { await api.pushOff(sub.endpoint).catch(() => {}); await sub.unsubscribe(); }
  return current();
}

/** On every start: if this phone has notifications on, make sure the server still knows it. */
export async function resyncPush() {
  if (!supported() || Notification.permission !== 'granted') return;
  const sub = await (await worker())?.pushManager.getSubscription();
  if (sub) await api.pushOn(sub.toJSON(), false).catch(() => {});
}

export function usePush() {
  const [state, setState] = useState<PushState>('checking');
  const [busy, setBusy] = useState(false);
  useEffect(() => { current().then(setState); }, []);
  const toggle = async (on: boolean) => {
    setBusy(true);
    try { setState(await (on ? enable() : disable())); }
    catch (e) { setState(await current()); throw e; }
    finally { setBusy(false); }
  };
  return { state, busy, toggle };
}
