// Photo files live in the private R2 bucket (key = photo id); D1 keeps one row per
// photo for ownership and links. Every upload is shrunk and turned into WebP by the
// twopins-images Worker (Cloudflare Images); if that fails, JPEG/PNG/WebP files are
// kept as they are.
import type { Env } from './auth';
import { newId, readJson } from './common';

const MAX_UPLOAD = 15_000_000;   // what we accept in
const MAX_STORED = 10_000_000;   // biggest file we keep
const MAX_SIDE = 1600;           // px, longest side of the stored photo
const KEEP_AS_IS = ['image/jpeg', 'image/png', 'image/webp'];

export type Saved = { id: string; mime: string; width: number | null; height: number | null; size: number };
export type Failed = { status: number; error: string };

/** What the bytes really are, from their first bytes (never trust the label). */
function sniff(b: Uint8Array): string | null {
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

/** Shrink, convert to WebP, store. Returns the new photo or why it failed. */
export async function savePhoto(env: Env, bytes: Uint8Array, by: string): Promise<Saved | Failed> {
  if (!bytes.length) return { status: 400, error: 'The image is empty' };
  if (bytes.length > MAX_UPLOAD) return { status: 413, error: 'Image must be under 15 MB' };
  const type = sniff(bytes);
  if (!type) return { status: 415, error: 'Send a JPEG, PNG, WebP, GIF, HEIC or AVIF image' };

  let out = bytes, mime = type, width: number | null = null, height: number | null = null;
  try {
    const webp = await toWebp(env, bytes, MAX_SIDE);
    if (webp) { ({ out, width, height } = webp); mime = 'image/webp'; }
  } catch (e) {
    console.warn('WebP conversion failed, keeping the original', e);
  }
  if (mime !== 'image/webp' && !KEEP_AS_IS.includes(mime)) return { status: 415, error: 'Could not convert this image; send a JPEG, PNG or WebP' };
  if (out.length > MAX_STORED) return { status: 413, error: 'Image is too large to store; send one under 10 MB' };

  const id = newId('photo');
  await env.PHOTOS.put(id, out, { httpMetadata: { contentType: mime } });
  await makeSmall(env, id, out).catch(e => console.warn('Small copy failed; made on first view instead', e));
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

/** An image Muse sends: the bytes (Content-Type image/*), or JSON {"url": "https://…", "alt": "…"} to download. Stored, with its alt text. */
export async function receiveImage(request: Request, env: Env, by: string): Promise<{ saved: Saved; alt: string | null } | Failed> {
  const type = (request.headers.get('content-type') || '').split(';')[0].trim();
  let bytes: Uint8Array, alt: unknown = new URL(request.url).searchParams.get('alt');
  if (type === 'application/json') {
    const body = await readJson(request);
    if (!body || typeof body.url !== 'string') return { status: 400, error: 'Send {"url": "https://…"} or the image bytes' };
    if (body.alt != null) alt = body.alt;
    const got = await fetchImage(body.url);
    if ('error' in got) return got;
    bytes = got;
  } else if (type.startsWith('image/') || type === 'application/octet-stream') {
    bytes = new Uint8Array(await request.arrayBuffer());
  } else return { status: 415, error: 'Send the image bytes with Content-Type image/…, or JSON {"url": …}' };
  if (alt != null && (typeof alt !== 'string' || alt.length > 200)) return { status: 400, error: 'alt must be text (max 200 characters)' };
  const saved = await savePhoto(env, bytes, by);
  return 'error' in saved ? saved : { saved, alt: alt || null };
}

/** Shrink to at most `max` px as WebP with the twopins-images Worker; null when it isn't bound. */
async function toWebp(env: Env, bytes: Uint8Array | ArrayBuffer, max: number) {
  if (!env.IMAGER) return null;
  const res = await env.IMAGER.fetch(`https://twopins-images/convert?max=${max}`, { method: 'POST', body: bytes });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const h = (k: string) => Number(res.headers.get(k)) || null;
  return { out: new Uint8Array(await res.arrayBuffer()), width: h('x-width'), height: h('x-height') };
}

// Lists and cards never show a photo wider than ~170 px, so they load this copy.
const SMALL_SIDE = 512;
const smallKey = (id: string) => 'small/' + id;

async function makeSmall(env: Env, id: string, bytes: Uint8Array | ArrayBuffer) {
  const webp = await toWebp(env, bytes, SMALL_SIDE);
  if (webp) await env.PHOTOS.put(smallKey(id), webp.out, { httpMetadata: { contentType: 'image/webp' } });
  return !!webp;
}

/** The photo file, or its small copy (made and kept the first time it's asked for). */
export async function readPhoto(env: Env, id: string, small: boolean): Promise<R2ObjectBody | null> {
  if (!small) return env.PHOTOS.get(id);
  const hit = await env.PHOTOS.get(smallKey(id));
  if (hit) return hit;
  const full = await env.PHOTOS.get(id);
  if (!full) return null;
  const made = await makeSmall(env, id, await full.arrayBuffer()).catch(e => (console.warn('Small copy failed', e), false));
  return env.PHOTOS.get(made ? smallKey(id) : id);
}

/** Remove a photo's files and its row. */
export async function removePhoto(env: Env, id: string | null) {
  if (!id) return;
  await env.DB.prepare('DELETE FROM photos WHERE id = ?').bind(id).run();
  await env.PHOTOS.delete([id, smallKey(id)]);
}

const PATH = '/api/photos/';
export const photoPath = (id: string) => PATH + id;
export const photoIdOf = (url: string | null) => (url?.startsWith(PATH) && /^[\w-]+$/.test(url.slice(PATH.length)) ? url.slice(PATH.length) : null);

export const MAX_PHOTOS = 10; // on one memory, plan or place
/** A list of photos as stored: the cover in its own column, the rest as a JSON list of ids. */
export const photoList = (cover: string | null, more: string | null): string[] => [...(cover ? [cover] : []), ...(more ? JSON.parse(more) as string[] : [])];

/** Checks a list of photo ids the app sent and splits it for storing. `were` is the list it started from and `now` what's
 *  stored: photos the other phone added in between are kept, at the end. */
export async function cleanPhotos(db: D1Database, v: unknown, were: unknown = undefined, now: string[] = []): Promise<{ cover: string | null; more: string | null } | { error: string }> {
  if (!Array.isArray(v) || !v.every(id => typeof id === 'string' && id)) return { error: 'photos must be a list of photo ids' };
  const added = Array.isArray(were) ? now.filter(id => !were.includes(id)) : [];
  const ids = [...new Set([...v as string[], ...added])];
  if (ids.length > MAX_PHOTOS) return { error: `At most ${MAX_PHOTOS} photos` };
  const found = await db.prepare('SELECT COUNT(*) AS n FROM photos WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).first<{ n: number }>();
  if (found?.n !== ids.length) return { error: 'No such photo' };
  return { cover: ids[0] ?? null, more: ids.length > 1 ? JSON.stringify(ids.slice(1)) : null };
}

/** Delete photos nothing shows any more (replaced, removed, or picked and never saved) once they're a day old.
 *  Photos are linked from exactly four places: a profile, a plan, a memory, and a place (its cover and our photos). */
export async function sweepPhotos(env: Env) {
  const { results } = await env.DB.prepare(`SELECT id FROM photos WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-1 day')
      AND id NOT IN (SELECT photo FROM users WHERE photo IS NOT NULL)
      AND id NOT IN (SELECT photo FROM events WHERE photo IS NOT NULL)
      AND id NOT IN (SELECT memory_photo FROM events WHERE memory_photo IS NOT NULL)
      AND id NOT IN (SELECT j.value FROM events, json_each(events.memory_more) j WHERE events.memory_more IS NOT NULL)
      AND id NOT IN (SELECT j.value FROM events, json_each(events.photo_more) j WHERE events.photo_more IS NOT NULL)
      AND id NOT IN (SELECT j.value FROM places, json_each(places.photos) j WHERE places.photos IS NOT NULL)
      AND ? || id NOT IN (SELECT image_url FROM places WHERE image_url IS NOT NULL)`).bind(PATH).all<{ id: string }>();
  for (const { id } of results) await removePhoto(env, id);
}
