// The custom-mood emoji list (loaded on demand) and the recent picks kept on this phone.
const RECENT_KEY = 'two-pins.recent-emoji';

let emojiData: Promise<Record<string, string[]>> | null = null;
/** Start loading the emoji list (a separate small file) before the picker opens. */
export const preloadEmoji = () => (emojiData ??= import('./emoji').then(({ EMOJI }) =>
  Object.fromEntries(Object.entries(EMOJI).map(([k, v]) => [k, v.split(' ')]))));

export function recent(): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter(e => typeof e === 'string').slice(0, 16) : []; }
  catch { return []; }
}
export function remember(e: string) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recent().filter(x => x !== e)].slice(0, 16))); } catch { /* private mode */ }
}

