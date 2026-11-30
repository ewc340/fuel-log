import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface Env {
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

/** Who is calling? Verifies the Cloudflare Access JWT; fails closed when Access isn't configured. */
async function identify(req: Request, env: Env): Promise<string | Response> {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
    if (env.DEV_USER_EMAIL) return env.DEV_USER_EMAIL;
    return json({ error: 'not_configured', message: 'Sign-in is not set up for this deployment yet.' }, 503);
  }
  const token = req.headers.get('cf-access-jwt-assertion');
  if (!token) return json({ error: 'unauthenticated' }, 401);
  const team = env.ACCESS_TEAM_DOMAIN.replace(/\/$/, '');
  jwks ??= createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`));
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: team, audience: env.ACCESS_AUD });
    const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : undefined;
    return email ?? json({ error: 'unauthenticated' }, 401);
  } catch {
    return json({ error: 'unauthenticated' }, 401);
  }
}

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

    const user = await identify(req, env);
    if (user instanceof Response) return user;

    if (url.pathname === '/api/me' && req.method === 'GET') return json({ email: user });
    // Reached only after the Access login page; send the person back to the app.
    if (url.pathname === '/api/login' && req.method === 'GET') {
      // Only a same-app screen like #log; anything else goes to the start screen.
      const to = url.searchParams.get('to') ?? '';
      return Response.redirect(new URL('/' + (/^#[a-z-]+$/.test(to) ? to : ''), url).toString(), 302);
    }

    if (url.pathname === '/api/sync' && req.method === 'POST') {
      let raw: unknown;
      try { raw = await req.json(); } catch { return json({ error: 'bad_request', message: 'invalid JSON' }, 400); }
      const body = parseBody(raw);
      if (typeof body === 'string') return json({ error: 'bad_request', message: body }, 400);
      return json(await sync(user, body, env));
    }
    return json({ error: 'not_found' }, 404);
  },
} satisfies ExportedHandler<Env>;
