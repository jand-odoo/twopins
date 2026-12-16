// Photo files live in the private R2 bucket (key = photo id); D1 keeps one row per
// photo for ownership and links. Every upload is shrunk and turned into WebP by the
// twopins-images Worker (Cloudflare Images); if that fails, JPEG/PNG/WebP files are
// kept as they are.
import type { Env } from './auth';

export const MAX_UPLOAD = 15_000_000;      // what we accept in
const MAX_STORED = 10_000_000;             // biggest file we keep
const KEEP_AS_IS = ['image/jpeg', 'image/png', 'image/webp'];

export type Saved = { id: string; mime: string; width: number | null; height: number | null; size: number };
export type Failed = { status: number; error: string };

/** What the bytes really are, from their first bytes (never trust the label). */
export function sniff(b: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  if (ascii(0, 4) === 'GIF8') return 'image/gif';
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (/^(heic|heix|hevc|heim|heis|mif1|msf1)$/.test(brand)) return 'image/heic';
    if (/^avi[fs]$/.test(brand)) return 'image/avif';
  }
  return null;
}

/** Shrink to at most `maxSide` px, convert to WebP, store. Returns the new photo or why it failed. */
export async function savePhoto(env: Env, bytes: Uint8Array, by: string, maxSide = 1600): Promise<Saved | Failed> {
  if (!bytes.length) return { status: 400, error: 'The image is empty' };
  if (bytes.length > MAX_UPLOAD) return { status: 413, error: 'Image must be under 15 MB' };
  const type = sniff(bytes);
  if (!type) return { status: 415, error: 'Send a JPEG, PNG, WebP, GIF, HEIC or AVIF image' };

  let out = bytes, mime = type, width: number | null = null, height: number | null = null;
  if (env.IMAGER) {
    try {
      const res = await env.IMAGER.fetch(`https://twopins-images/convert?max=${maxSide}`, { method: 'POST', body: bytes });
      if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
      out = new Uint8Array(await res.arrayBuffer());
      mime = 'image/webp';
      width = Number(res.headers.get('x-width')) || null;
      height = Number(res.headers.get('x-height')) || null;
    } catch (e) {
      console.warn('WebP conversion failed, keeping the original', e);
      out = bytes; mime = type;
    }
  }
  if (mime !== 'image/webp' && !KEEP_AS_IS.includes(mime)) return { status: 415, error: 'Could not convert this image; send a JPEG, PNG or WebP' };
  if (out.length > MAX_STORED) return { status: 413, error: 'Image is too large to store; send one under 10 MB' };

  const id = 'photo-' + crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  await env.PHOTOS.put(id, out, { httpMetadata: { contentType: mime } });
  await env.DB.prepare('INSERT INTO photos (id, mime, created_by) VALUES (?, ?, ?)').bind(id, mime, by).run();
  return { id, mime, width, height, size: out.length };
}

/** Download an image from a public https link (for Muse, e.g. a reel's cover). */
export async function fetchImage(link: string): Promise<Uint8Array | Failed> {
  let url: URL;
  try { url = new URL(link); } catch { return { status: 400, error: 'url must be a full https link' }; }
  if (url.protocol !== 'https:') return { status: 400, error: 'url must be a full https link' };
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: 'image/*', 'user-agent': 'TwoPins/1.0 (image fetch)' }, redirect: 'follow', signal: AbortSignal.timeout(15_000) });
  } catch {
    return { status: 502, error: 'Could not download the image' };
  }
  if (!res.ok) return { status: 502, error: `Could not download the image (HTTP ${res.status})` };
  if (Number(res.headers.get('content-length') || 0) > MAX_UPLOAD) return { status: 413, error: 'Image must be under 15 MB' };
  const bytes = new Uint8Array(await res.arrayBuffer());
  return bytes.length > MAX_UPLOAD ? { status: 413, error: 'Image must be under 15 MB' } : bytes;
}

/** Remove a photo's file and its row. */
export async function removePhoto(env: Env, id: string | null) {
  if (!id) return;
  await env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(id).run();
  await env.PHOTOS.delete(id);
}

export const photoPath = (id: string) => `/api/photos/${id}`;
export const photoIdOf = (url: string | null) => url?.match(/^\/api\/photos\/([\w-]+)$/)?.[1] ?? null;
