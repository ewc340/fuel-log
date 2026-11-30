import { createRemoteJWKSet, jwtVerify } from 'jose';
import { authConfigured, finishGoogle, logout, sessionUser, startGoogle, type AuthEnv } from './auth';

export interface Env extends AuthEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  /** e.g. https://yourteam.cloudflareaccess.com */
  ACCESS_TEAM_DOMAIN?: string;
  /** Application Audience (AUD) tag of the Access application. */
  ACCESS_AUD?: string;
  /** Local development only (.dev.vars): skip Access and act as this user. */
  DEV_USER_EMAIL?: string;
}

const MAX_CHANGES = 200;
const MAX_RECORD_BYTES = 16_384;
const PULL_LIMIT = 500;
const COLLECTION_RE = /^[a-z0-9_-]{1,40}$/;
const UID_RE = /^[A-Za-z0-9_-]{8,64}$/;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

interface User { email: string; name?: string; renew?: string }

/**
 * Who is calling? In order: an in-app session cookie (Sign in with Google), then a Cloudflare Access
 * JWT (kept while Access is being retired), then the local-dev user. Fails closed otherwise.
 */
async function identify(req: Request, env: Env): Promise<User | Response> {
  const session = await sessionUser(req, env);
  if (session) return session;

  const token = req.headers.get('cf-access-jwt-assertion');
  if (token && env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD) {
    const team = env.ACCESS_TEAM_DOMAIN.replace(/\/$/, '');
    jwks ??= createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`));
    try {
      const { payload } = await jwtVerify(token, jwks, { issuer: team, audience: env.ACCESS_AUD });
      if (typeof payload.email === 'string') return { email: payload.email.toLowerCase() };
    } catch { /* fall through */ }
  }
  if (env.DEV_USER_EMAIL && !authConfigured(env) && !env.ACCESS_AUD) return { email: env.DEV_USER_EMAIL };
  if (!authConfigured(env) && !(env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD)) {
    return json({ error: 'not_configured', message: 'Sign-in is not set up for this deployment yet.' }, 503);
  }
  return json({ error: 'unauthenticated' }, 401);
}

/** State-changing requests must come from this app (blocks cross-site form/fetch tricks). */
const sameOrigin = (req: Request, url: URL) => {
  const origin = req.headers.get('origin');
  return !origin || origin === url.origin;
};

interface Change { uid: string; data: unknown; updatedAt: number; deleted?: boolean }
interface SyncBody { collection: string; since: number; changes: Change[] }

function parseBody(b: unknown): SyncBody | string {
  if (!b || typeof b !== 'object') return 'body must be an object';
  const { collection, since, changes } = b as Record<string, unknown>;
  if (typeof collection !== 'string' || !COLLECTION_RE.test(collection)) return 'bad collection';
  if (typeof since !== 'number' || !Number.isInteger(since) || since < 0) return 'bad since';
  if (!Array.isArray(changes) || changes.length > MAX_CHANGES) return `changes must be an array of at most ${MAX_CHANGES}`;
  for (const c of changes) {
    if (!c || typeof c !== 'object') return 'bad change';
    if (typeof c.uid !== 'string' || !UID_RE.test(c.uid)) return 'bad uid';
    if (typeof c.updatedAt !== 'number' || !Number.isFinite(c.updatedAt)) return 'bad updatedAt';
    if (JSON.stringify(c.data ?? null).length > MAX_RECORD_BYTES) return 'record too large';
  }
  return { collection, since, changes: changes as Change[] };
}

/** Push local changes, then pull everything newer than `since`. Last write (by updatedAt) wins. */
async function sync(user: string, body: SyncBody, env: Env) {
  if (body.changes.length) {
    const stmts: D1PreparedStatement[] = [];
    for (const c of body.changes) {
      stmts.push(
        env.DB.prepare('INSERT INTO counters (user_id, v) VALUES (?1, 1) ON CONFLICT (user_id) DO UPDATE SET v = v + 1').bind(user),
        env.DB.prepare(
          `INSERT INTO records (user_id, collection, uid, data, updated_at, deleted, version)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, (SELECT v FROM counters WHERE user_id = ?1))
           ON CONFLICT (user_id, collection, uid) DO UPDATE SET
             data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted, version = excluded.version
           WHERE excluded.updated_at >= records.updated_at`,
        ).bind(user, body.collection, c.uid, JSON.stringify(c.data ?? null), Math.round(c.updatedAt), c.deleted ? 1 : 0),
      );
    }
    await env.DB.batch(stmts); // one transaction: versions are assigned in commit order
  }
  const { results } = await env.DB.prepare(
    'SELECT uid, data, updated_at, deleted, version FROM records WHERE user_id = ?1 AND collection = ?2 AND version > ?3 ORDER BY version LIMIT ?4',
  ).bind(user, body.collection, body.since, PULL_LIMIT + 1).all<{ uid: string; data: string; updated_at: number; deleted: number; version: number }>();
  const more = results.length > PULL_LIMIT;
  const rows = results.slice(0, PULL_LIMIT);
  return {
    changes: rows.map((r) => ({ uid: r.uid, data: JSON.parse(r.data), updatedAt: r.updated_at, deleted: !!r.deleted })),
    version: rows.length ? rows[rows.length - 1].version : body.since,
    more,
  };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);

    // Sign-in routes work without a session.
    if (url.pathname === '/api/auth/google' && req.method === 'GET') return startGoogle(req, env);
    if (url.pathname === '/api/auth/callback' && req.method === 'GET') return finishGoogle(req, env);
    if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
      return sameOrigin(req, url) ? logout(req, env) : json({ error: 'forbidden' }, 403);
    }
    // Older links: start sign-in (or, behind Access, just go back to the app).
    if (url.pathname === '/api/login' && req.method === 'GET') {
      const to = url.searchParams.get('to') ?? '';
      const target = authConfigured(env) ? `/api/auth/google?to=${encodeURIComponent(to)}` : '/' + (/^#[a-z-]+$/.test(to) ? to : '');
      return Response.redirect(new URL(target, url).toString(), 302);
    }

    const user = await identify(req, env);
    if (user instanceof Response) return user;
    const send = (res: Response) => { if (user.renew) res.headers.append('set-cookie', user.renew); return res; };

    if (url.pathname === '/api/me' && req.method === 'GET') return send(json({ email: user.email, name: user.name }));

    if (url.pathname === '/api/sync' && req.method === 'POST') {
      if (!sameOrigin(req, url)) return json({ error: 'forbidden' }, 403);
      let raw: unknown;
      try { raw = await req.json(); } catch { return json({ error: 'bad_request', message: 'invalid JSON' }, 400); }
      const body = parseBody(raw);
      if (typeof body === 'string') return json({ error: 'bad_request', message: body }, 400);
      return send(json(await sync(user.email, body, env)));
    }
    return json({ error: 'not_found' }, 404);
  },
} satisfies ExportedHandler<Env>;
