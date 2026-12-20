// Who is calling? Fails closed: no valid Cloudflare Access token -> no data.
//
// Production: Cloudflare Access sits in front of the site and adds a signed JWT
// (Cf-Access-Jwt-Assertion). We verify its signature, audience, issuer and
// expiry ourselves, so data stays private even if Access were misconfigured.
// Local dev: DEV_EMAIL from .dev.vars, honoured only on localhost.

export interface Env {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN?: string; // e.g. "twopins.cloudflareaccess.com"
  ACCESS_AUD?: string;         // Access application audience tag
  VAPID_PUBLIC?: string;       // Web Push key pair (both are Pages secrets)
  VAPID_PRIVATE?: string;
  DEV_EMAIL?: string;          // local only
  MUSE_API_KEY?: string;       // service key for Muse (/api/muse/*)
  GOOGLE_PLACES_KEY?: string;  // place search (functions/_lib/google.ts)
  IMAGER?: Fetcher;            // twopins-images Worker (WebP conversion)
  PHOTOS: R2Bucket;            // private bucket with the photo files (key = photo id)
  LIVE?: DurableObjectNamespace; // twopins-live room: open apps' WebSockets (live updates)
}

interface Jwk extends JsonWebKey { kid: string }
let certCache: { at: number; keys: Jwk[] } | null = null;

async function accessKeys(team: string): Promise<Jwk[]> {
  if (certCache && Date.now() - certCache.at < 10 * 60_000) return certCache.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error('certs ' + res.status);
  const { keys } = (await res.json()) as { keys: Jwk[] };
  certCache = { at: Date.now(), keys };
  return keys;
}

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
const json = (s: string) => JSON.parse(new TextDecoder().decode(b64url(s)));

async function verifyAccessJwt(token: string, env: Env): Promise<string | null> {
  const [h, p, sig] = token.split('.');
  if (!h || !p || !sig) return null;
  const header = json(h), payload = json(p);
  if (header.alg !== 'RS256') return null;
  const jwk = (await accessKeys(env.ACCESS_TEAM_DOMAIN!)).find(k => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  const now = Date.now() / 1000;
  if (!aud.includes(env.ACCESS_AUD) || payload.iss !== `https://${env.ACCESS_TEAM_DOMAIN}` || !(payload.exp > now)) return null;
  return typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
}

/** Returns the caller's email, or null if they are not signed in through Access. */
export async function callerEmail(request: Request, env: Env): Promise<string | null> {
  const host = new URL(request.url).hostname;
  if (env.DEV_EMAIL && (host === 'localhost' || host === '127.0.0.1')) return env.DEV_EMAIL.toLowerCase();
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  try { return await verifyAccessJwt(token, env); } catch { return null; }
}

/** Compares a given secret with the real one as SHA-256 digests, in constant time. Short or missing secrets never match. */
async function sameSecret(given: string, secret: string | undefined): Promise<boolean> {
  if (!secret || secret.length < 32 || !given) return false;
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([digest(given), digest(secret)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** True when the request carries Muse's service key. */
export const museAllowed = (request: Request, env: Env) =>
  sameSecret((request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, ''), env.MUSE_API_KEY);
