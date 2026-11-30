/**
 * In-app "Sign in with Google" (OpenID Connect authorization code flow with PKCE) and cookie sessions.
 *
 * GET  /api/auth/google?to=#log  → redirect to Google (state + PKCE verifier kept in a short-lived cookie)
 * GET  /api/auth/callback        → exchange the code, verify Google's ID token, create a session, back to the app
 * POST /api/auth/logout          → delete the session server-side and clear the cookie
 *
 * Secrets: GOOGLE_CLIENT_SECRET is a Worker secret (never in the repo). GOOGLE_CLIENT_ID is public config.
 */
import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface AuthEnv {
  DB: D1Database;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Optional comma-separated allow-list of emails; empty = any verified Google account. */
  ALLOWED_EMAILS?: string;
  /** Overrides for tests only (a local mock of Google's endpoints). */
  GOOGLE_AUTH_URL?: string;
  GOOGLE_TOKEN_URL?: string;
  GOOGLE_JWKS_URL?: string;
  GOOGLE_ISSUER?: string;
}

const SESSION_COOKIE = 'fl_session';
const OAUTH_COOKIE = 'fl_oauth';
const SESSION_DAYS = 60;
const RENEW_WITHIN_DAYS = 30;
const DAY = 86_400_000;

const googleAuthUrl = (env: AuthEnv) => env.GOOGLE_AUTH_URL ?? 'https://accounts.google.com/o/oauth2/v2/auth';
const googleTokenUrl = (env: AuthEnv) => env.GOOGLE_TOKEN_URL ?? 'https://oauth2.googleapis.com/token';
const issuers = (env: AuthEnv) => (env.GOOGLE_ISSUER ? [env.GOOGLE_ISSUER] : ['https://accounts.google.com', 'accounts.google.com']);
let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
let jwksUrl: string | undefined;
function googleKeys(env: AuthEnv) {
  const url = env.GOOGLE_JWKS_URL ?? 'https://www.googleapis.com/oauth2/v3/certs';
  if (!jwks || jwksUrl !== url) { jwks = createRemoteJWKSet(new URL(url)); jwksUrl = url; }
  return jwks;
}

// ---------- small helpers ----------
const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomToken = (n = 32) => b64url(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async (s: string) => b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

function readCookie(req: Request, name: string): string | undefined {
  for (const part of (req.headers.get('cookie') ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
}
function cookie(name: string, value: string, maxAgeSec: number, path = '/') {
  return `${name}=${encodeURIComponent(value)}; Path=${path}; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=Lax`;
}
const safeReturn = (to: string | null | undefined) => (to && /^#[a-z-]+$/.test(to) ? to : '');
function redirect(location: string, cookies: string[] = []) {
  const h = new Headers({ location, 'cache-control': 'no-store' });
  for (const c of cookies) h.append('set-cookie', c);
  return new Response(null, { status: 302, headers: h });
}
const errorPage = (url: URL, reason: string) => redirect(new URL(`/?signin=${encodeURIComponent(reason)}`, url).toString(), [cookie(OAUTH_COOKIE, '', 0, '/api/auth')]);

export const authConfigured = (env: AuthEnv) => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

// ---------- routes ----------
export async function startGoogle(req: Request, env: AuthEnv): Promise<Response> {
  const url = new URL(req.url);
  if (!authConfigured(env)) return errorPage(url, 'not_configured');
  const state = randomToken(16);
  const verifier = randomToken(32);
  const challenge = await sha256(verifier);
  const to = safeReturn(url.searchParams.get('to'));
  const auth = new URL(googleAuthUrl(env));
  auth.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!,
    redirect_uri: new URL('/api/auth/callback', url).toString(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  // 10 minutes to finish signing in; only sent back to /api/auth/*.
  return redirect(auth.toString(), [cookie(OAUTH_COOKIE, JSON.stringify({ state, verifier, to }), 600, '/api/auth')]);
}

export async function finishGoogle(req: Request, env: AuthEnv): Promise<Response> {
  const url = new URL(req.url);
  if (!authConfigured(env)) return errorPage(url, 'not_configured');
  if (url.searchParams.get('error')) return errorPage(url, 'cancelled');
  let saved: { state: string; verifier: string; to: string };
  try { saved = JSON.parse(readCookie(req, OAUTH_COOKIE) ?? ''); } catch { return errorPage(url, 'expired'); }
  const code = url.searchParams.get('code');
  if (!code || !saved?.state || url.searchParams.get('state') !== saved.state) return errorPage(url, 'expired');

  const tokenRes = await fetch(googleTokenUrl(env), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: new URL('/api/auth/callback', url).toString(),
      grant_type: 'authorization_code',
      code_verifier: saved.verifier,
    }),
  });
  if (!tokenRes.ok) return errorPage(url, 'google_error');
  const { id_token } = (await tokenRes.json()) as { id_token?: string };
  if (!id_token) return errorPage(url, 'google_error');

  let email: string, name: string | undefined;
  try {
    const { payload } = await jwtVerify(id_token, googleKeys(env), { issuer: issuers(env), audience: env.GOOGLE_CLIENT_ID });
    if (typeof payload.email !== 'string' || payload.email_verified !== true) return errorPage(url, 'unverified');
    email = payload.email.toLowerCase();
    name = typeof payload.name === 'string' ? payload.name.slice(0, 120) : undefined;
  } catch {
    return errorPage(url, 'google_error');
  }
  const allowed = (env.ALLOWED_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (allowed.length && !allowed.includes(email)) return errorPage(url, 'not_allowed');

  const token = randomToken(32);
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE email = ?1 AND expires_at < ?2').bind(email, now),
    env.DB.prepare('INSERT INTO sessions (id_hash, email, name, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(await sha256(token), email, name ?? null, now, now + SESSION_DAYS * DAY),
  ]);
  return redirect(new URL('/' + saved.to, url).toString(), [
    cookie(SESSION_COOKIE, token, SESSION_DAYS * 86_400),
    cookie(OAUTH_COOKIE, '', 0, '/api/auth'),
  ]);
}

export interface SessionUser { email: string; name?: string; renew?: string }

/** The signed-in user from the session cookie, if any. Sliding expiry: renewed when under 30 days left. */
export async function sessionUser(req: Request, env: AuthEnv): Promise<SessionUser | undefined> {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token || token.length > 200) return undefined;
  const idHash = await sha256(token);
  const row = await env.DB.prepare('SELECT email, name, expires_at FROM sessions WHERE id_hash = ?1')
    .bind(idHash).first<{ email: string; name: string | null; expires_at: number }>();
  if (!row || row.expires_at < Date.now()) return undefined;
  const user: SessionUser = { email: row.email, name: row.name ?? undefined };
  if (row.expires_at - Date.now() < RENEW_WITHIN_DAYS * DAY) {
    await env.DB.prepare('UPDATE sessions SET expires_at = ?2 WHERE id_hash = ?1').bind(idHash, Date.now() + SESSION_DAYS * DAY).run();
    user.renew = cookie(SESSION_COOKIE, token, SESSION_DAYS * 86_400);
  }
  return user;
}

export async function logout(req: Request, env: AuthEnv): Promise<Response> {
  const token = readCookie(req, SESSION_COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?1').bind(await sha256(token)).run();
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'set-cookie': cookie(SESSION_COOKIE, '', 0) },
  });
}
