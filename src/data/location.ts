// Where we are right now. Stays on this phone: never sent to the server or saved.
import { useCallback, useEffect, useRef, useState } from 'react';

export interface Here { lat: number; lng: number; accuracy: number }

export function useLocation() {
  const [here, setHere] = useState<Here | null>(null);
  const [asking, setAsking] = useState(false);
  const watch = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  /** Asks for the position (the phone shows its permission prompt the first time), then keeps following it. */
  const locate = useCallback((): Promise<Here> => new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) return reject(new Error('This phone can’t share its location.'));
    setAsking(true);
    navigator.geolocation.getCurrentPosition(pos => {
      const h = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
      setHere(h); setAsking(false); resolve(h);
      if (watch.current == null) {
        watch.current = navigator.geolocation.watchPosition(
          p => setHere({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
          () => stop(),
          { enableHighAccuracy: true, maximumAge: 15_000 },
        );
      }
    }, err => {
      setAsking(false);
      reject(new Error(err.code === err.PERMISSION_DENIED
        ? 'Location is off for Two Pins. Turn it on in Settings › Privacy › Location Services.'
        : 'Couldn’t find your location. Try again outside or near a window.'));
    }, { enableHighAccuracy: true, timeout: 15_000, maximumAge: 30_000 });
  }), [stop]);

  return { here, asking, locate, stop };
}

/** Straight-line distance in metres (haversine). */
export function metresBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180, R = 6_371_000;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const distanceText = (m: number) => (m < 950 ? Math.max(50, Math.round(m / 50) * 50) + ' m' : (m / 1000).toFixed(m < 9_950 ? 1 : 0) + ' km');

/** The places to frame when the map opens: those around where we are, or else those around Hong Kong,
 *  or else all of them. So a trip list in Tokyo doesn't zoom the map out to half of Asia. */
export function nearHome<T extends { lat?: number; lng?: number }>(list: T[], here: { lat: number; lng: number } | null): T[] {
  const around = (c: { lat: number; lng: number }) => list.filter(p => p.lat != null && metresBetween(c, { lat: p.lat, lng: p.lng! }) < HOME_RADIUS);
  const mine = here ? around(here) : [];
  if (mine.length) return mine;
  const hk = around(HONG_KONG);
  return hk.length ? hk : list;
}
const HONG_KONG = { lat: 22.32, lng: 114.17 }, HOME_RADIUS = 80_000;
