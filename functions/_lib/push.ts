// Web Push: phone notifications for the home-screen app, with no extra service.
// Each message is end-to-end encrypted for the one phone (RFC 8291, aes128gcm), so Apple's and
// Google's push servers carry it but can't read it. We sign each request with our VAPID key
// (RFC 8292) so the push servers know it's us. Everything here is plain Web Crypto.
import type { Env } from './auth';

/** One notification. `from` (a user key or 'muse') never gets their own; `to` sends to just that phone. */
export interface Ping { from: string; title: string; body: string; url?: string; to?: string }
interface Sub { endpoint: string; user_key: string; p256dh: string; auth: string }

// Only the real push services, so a stored "endpoint" can't make us call anywhere else.
const PUSH_HOSTS = /^(?:[a-z0-9-]+\.)*(?:push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export function validEndpoint(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > 1000) return false;
  try { const u = new URL(v); return u.protocol === 'https:' && PUSH_HOSTS.test(u.hostname); } catch { return false; }
}
export const validKey = (v: unknown, bytes: number) => typeof v === 'string' && /^[A-Za-z0-9_-]+={0,2}$/.test(v) && fromB64(v).length === bytes;

const enc = new TextEncoder();
function fromB64(s: string) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '') + '==='.slice((s.replace(/=+$/, '').length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
function b64(bytes: ArrayBuffer | Uint8Array) {
  let s = ''; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const join = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; };

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** Encrypts `text` for one subscription (RFC 8291 + RFC 8188, a single record). */
export async function encrypt(text: string, p256dh: string, auth: string) {
  const uaPublic = fromB64(p256dh), secret = fromB64(auth);
  const mine = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey) as ArrayBuffer);
  const theirs = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs } as unknown as SubtleCryptoDeriveKeyAlgorithm, mine.privateKey, 256));
  const ikm = await hkdf(secret, shared, join(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, join(enc.encode(text), new Uint8Array([2]))));
  const header = new Uint8Array(21); header.set(salt); new DataView(header.buffer).setUint32(16, 4096); header[20] = 65;
  return join(header, asPublic, sealed);
}

/** "vapid t=…, k=…" for one push service. Our private key is the VAPID_PRIVATE secret (base64url). */
async function vapid(env: Env, endpoint: string) {
  const pub = fromB64(env.VAPID_PUBLIC!);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64(pub.slice(1, 33)), y: b64(pub.slice(33, 65)), d: env.VAPID_PRIVATE! };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (o: object) => b64(enc.encode(JSON.stringify(o)));
  const unsigned = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://twopins.jonathanandika.com' });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64(sig)}, k=${env.VAPID_PUBLIC}`;
}

async function sendOne(env: Env, sub: Sub, ping: Ping) {
  const body = await encrypt(JSON.stringify({ title: ping.title, body: ping.body, url: ping.url ?? '/' }), sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: 'POST', body,
    headers: { Authorization: await vapid(env, sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal' },
  });
  // Gone: the phone turned notifications off or removed the app. Forget it.
  if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ?').bind(sub.endpoint).run();
  else if (!res.ok) console.warn('push failed', res.status, new URL(sub.endpoint).hostname, (await res.text()).slice(0, 200));
}

/** Sends each ping to every phone except the sender's own (Muse's pings go to both of us). */
export async function deliver(env: Env, pings: Ping[]) {
  if (!pings.length || !env.VAPID_PUBLIC || !env.VAPID_PRIVATE) return;
  const { results } = await env.DB.prepare('SELECT endpoint, user_key, p256dh, auth FROM push_subs').all<Sub>();
  const jobs = pings.flatMap(p => results.filter(s => (p.to ? s.endpoint === p.to : s.user_key !== p.from)).map(s => sendOne(env, s, p).catch(e => console.warn('push error', e))));
  await Promise.all(jobs);
}
