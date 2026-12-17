// The custom-mood emoji list (loaded on demand) and the recent picks kept on this phone.
const RECENT_KEY = 'two-pins.recent-emoji';

let emojiData: Promise<Record<string, string[]>> | null = null;
/** Start loading the emoji list (a separate small file) before the picker opens. Emoji this phone can't draw yet are left out. */
export const preloadEmoji = () => (emojiData ??= import('./emoji').then(({ EMOJI, NEWER }) => {
  const missing = new Set(NEWER.split(' ').filter(e => !canDraw(e)));
  return Object.fromEntries(Object.entries(EMOJI).map(([k, v]) => [k, v.split(' ').filter(e => !missing.has(e))]));
}));

let ctx: CanvasRenderingContext2D | null | undefined, faceWidth = 0;
/**
 * Whether this phone draws the emoji as one colour picture: an unknown emoji comes out as a grey box,
 * and an unknown combination falls apart into two pictures side by side (twice as wide).
 */
function canDraw(e: string) {
  if (ctx === undefined) {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    ctx = c.getContext('2d', { willReadFrequently: true });
    if (ctx) { ctx.font = '24px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; ctx.textBaseline = 'top'; faceWidth = ctx.measureText('😀').width; }
  }
  if (!ctx) return true;
  if (ctx.measureText(e).width > faceWidth * 1.4) return false;
  ctx.clearRect(0, 0, 32, 32);
  ctx.fillText(e, 0, 0);
  const px = ctx.getImageData(0, 0, 32, 32).data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] > 128 && (Math.abs(px[i] - px[i + 1]) > 24 || Math.abs(px[i + 1] - px[i + 2]) > 24)) return true;
  }
  return false;
}

export function recent(): string[] {
  try { const v: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(v) ? v.filter(e => typeof e === 'string').slice(0, 16) : []; }
  catch { return []; }
}
export function remember(e: string) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recent().filter(x => x !== e)].slice(0, 16))); } catch { /* private mode */ }
}

