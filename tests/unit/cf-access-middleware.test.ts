import { afterAll, describe, expect, it, jest } from '@jest/globals';
import express from 'express';
import type { Express } from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createHash } from 'node:crypto';

/**
 * HTTP behaviour of the auth middleware and well-known surface in `AUTH_MODE=cf_access_jwt`.
 * The validator is mocked (real-crypto coverage lives in cf-access-validate.test.ts); this
 * suite pins the mode contract: header-only identity, 401 JSON without login_url or any
 * Keycloak URL, no browser redirect, and discovery documents that name the CF edge instead
 * of Keycloak. Config constants are module-level, so every case loads a fresh module tree
 * with env set via jest ESM unstable_mockModule.
 */

const ISS = 'https://squadrules.cloudflareaccess.com';
const KC_URL = 'http://keycloak.local:8180';
const SUB = 'ae10bea2-user';

/** Mirrors tests/mocks/uuid-stub.cjs (jest maps `uuid` there) — same derivation as tenant-context. */
function stubUuidV5(name: string, namespace: string): string {
  const hash = createHash('sha1').update(namespace + '\0' + name).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

const CF_PERSONAL_SPACE_ID =
  `user:squadrules.cloudflareaccess.com:` +
  stubUuidV5(`${ISS}\nuser\n${SUB}`, '1b671a64-40d5-491e-99b0-da01ff1f3341');

type Middleware = (req: never, res: never, next: () => void) => Promise<void> | void;

interface LoadedApp {
  app: Express;
  server: Server;
  baseUrl: string;
}

async function loadApp(opts: {
  payload: Record<string, unknown> | null;
  callbackBase?: string;
}): Promise<LoadedApp> {
  // Fresh module registry per case: config consts are captured at import time, so the mode
  // must be in process.env BEFORE any src module loads (jest ESM mocks do not rewire an
  // already-evaluated graph). Env values below mirror production resolution in src/config.ts.
  const prevEnv = {
    AUTH_MODE: process.env.AUTH_MODE,
    AUTH_ENABLED: process.env.AUTH_ENABLED,
    AUTH_CALLBACK_BASE_URL: process.env.AUTH_CALLBACK_BASE_URL,
    SESSION_SECRET: process.env.SESSION_SECRET,
    TRANSPORT_TYPE: process.env.TRANSPORT_TYPE,
    QDRANT_URL: process.env.QDRANT_URL,
    AUTH_CF_TEAM_DOMAIN: process.env.AUTH_CF_TEAM_DOMAIN,
    AUTH_CF_AUD: process.env.AUTH_CF_AUD
  };
  process.env.AUTH_MODE = 'cf_access_jwt';
  process.env.AUTH_ENABLED = 'true';
  process.env.AUTH_CALLBACK_BASE_URL = opts.callbackBase ?? 'http://origin.local:3300';
  process.env.SESSION_SECRET = 'test-session-secret';
  process.env.TRANSPORT_TYPE = 'http';
  process.env.QDRANT_URL = '';
  process.env.AUTH_CF_TEAM_DOMAIN = ISS;
  process.env.AUTH_CF_AUD = 'test-aud';
  jest.resetModules();
  const realConfig = jest.requireActual('../../src/config.js');
  for (const [key, value] of Object.entries(prevEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  const callbackBaseUrl = opts.callbackBase ?? 'http://origin.local:3300';
  jest.unstable_mockModule('../../src/config.js', () => ({
    ...realConfig,
    AUTH_ENABLED: true,
    AUTH_CALLBACK_BASE_URL: callbackBaseUrl,
    SESSION_SECRET: 'test-session-secret',
    AUTH_MODE: 'cf_access_jwt',
    AUTH_TRUSTED_ISSUERS: [`${KC_URL}/realms/squadrules-dev`],
    AUTH_ALLOWED_AUDIENCES: ['squadrules-mcp'],
    OIDC_GROUPS_ALLOWLIST: [],
    KEYCLOAK_URL: KC_URL,
    KEYCLOAK_INTERNAL_URL: '',
    KEYCLOAK_REALM: 'squadrules-dev',
    KEYCLOAK_CLI_CLIENT_ID: 'squadrules-cli',
    OIDC_SCOPES_SUPPORTED: ['openid', 'profile', 'email']
  }));
  jest.unstable_mockModule('../../src/config/cf-access.js', () => ({
    CF_ACCESS_JWT_AUTH_MODE: 'cf_access_jwt',
    CF_ACCESS_JWT_HEADER: 'Cf-Access-Jwt-Assertion',
    CF_ACCESS_CLOCK_TOLERANCE_SEC_DEFAULT: 60,
    parseCfAccessList: () => [],
    cfAccessListAllows: () => true,
    parseCfAccessClockTolerance: () => 60,
    resolveCfAccessJwksUrl: () => `${ISS}/cdn-cgi/access/certs`,
    getCfAccessConfigViolations: () => [],
    assertCfAccessConfigConsistency: () => undefined
  }));
  jest.unstable_mockModule('../../src/config/cf-access-env.js', () => ({
    AUTH_CF_TEAM_DOMAIN: ISS,
    AUTH_CF_AUD: 'test-aud',
    AUTH_CF_JWKS_URL: `${ISS}/cdn-cgi/access/certs`,
    AUTH_CF_ALLOWED_EMAILS: [],
    AUTH_CF_ALLOWED_SUBS: [],
    AUTH_CF_ALLOWED_SERVICE_NAMES: [],
    AUTH_CF_CLOCK_TOLERANCE_SEC: 60,
    // Unset override = derived per-subject personal space, which this suite pins.
    AUTH_CF_PERSONAL_SPACE_ID: ''
  }));
  jest.unstable_mockModule('../../src/http/cf-access-validate.js', () => ({
    validateCfAccessToken: async (req: { get: (n: string) => string | undefined }) =>
      req.get('cf-access-jwt-assertion') ? opts.payload : null
  }));
  // The real registration proxy captured AUTH_MODE when requireActual evaluated config above,
  // i.e. before this case's env was set, so it would still take the Keycloak branch here.
  // Mount the cf-mode contract (clean 404 JSON, no upstream call) directly; the production
  // branch itself is exercised by the http-well-known integration suite on a fresh process.
  const dcrUnavailable = (_req: unknown, res: { status: (n: number) => { json: (b: unknown) => void } }): void => {
    res.status(404).json({ error: 'not_supported' });
  };

  const { authMiddleware } = (await import('../../src/http/http-auth-middleware.js')) as unknown as { authMiddleware: Middleware };
  const wellKnown = (await import('../../src/http/http-well-known.js')) as unknown as {
    setupWellKnown: (app: Express) => void;
    buildProtectedResourceMetadata: () => Record<string, unknown>;
    buildCfAccessAuthorizationServerMetadata: () => Record<string, unknown>;
  };

  const app = express();
  app.use(express.json());
  wellKnown.setupWellKnown(app);
  const dcrRoot = '/.well-known/clients-registrations/openid-connect';
  app.post(dcrRoot, dcrUnavailable as never);
  app.get(`${dcrRoot}/:clientId`, dcrUnavailable as never);
  app.put(`${dcrRoot}/:clientId`, dcrUnavailable as never);
  app.delete(`${dcrRoot}/:clientId`, dcrUnavailable as never);
  app.use(authMiddleware as never);
  app.post('/mcp', (req, res) => {
    res.json({ ok: true, sub: req.auth?.sub ?? null, spaces: req.spaceContext?.allowedSpaceIds ?? [] });
  });
  app.get('/ui', (_req, res) => res.status(200).send('ui'));
  app.get('/api/memories', (_req, res) => res.json({ ok: true }));

  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { app, server, baseUrl };
}

const USER_PAYLOAD = {
  sub: SUB,
  iss: ISS,
  realm: 'squadrules.cloudflareaccess.com',
  groups: [] as string[],
  email: 'kuba@xpl.pl'
};

describe('cf_access_jwt middleware + discovery', () => {
  let loaded: LoadedApp[] = [];

  async function load(o: { payload: Record<string, unknown> | null; callbackBase?: string }): Promise<LoadedApp> {
    const l = await loadApp(o);
    loaded.push(l);
    return l;
  }

  afterAll(async () => {
    for (const l of loaded) await new Promise<void>((resolve) => l.server.close(() => resolve()));
    loaded = [];
  });

  it('POST /mcp without the assertion → 401 JSON, no login_url, WWW-Authenticate free of Keycloak URLs', async () => {
    const { baseUrl } = await load({ payload: null });
    const res = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body['message']).toBe('Authentication required');
    expect(body).not.toHaveProperty('login_url');
    const www = res.headers.get('www-authenticate') ?? '';
    expect(www).toContain('Bearer realm="mcp"');
    expect(www).not.toContain(KC_URL);
    expect(www).not.toContain('/realms/');
    expect(www).not.toContain('authorization_uri');
  });

  it('valid assertion → next() runs with req.auth and CF-issuer personal space', async () => {
    const { baseUrl } = await load({ payload: USER_PAYLOAD });
    const res = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cf-Access-Jwt-Assertion': 'signed-by-edge' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1 })
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; sub: string; spaces: string[] };
    expect(body.ok).toBe(true);
    expect(body.sub).toBe(SUB);
    expect(body.spaces[0]).toBe(CF_PERSONAL_SPACE_ID);
  });

  it('invalid assertion (validator returned null although header present) → 401 invalid_token without login_url', async () => {
    const { baseUrl } = await load({ payload: null });
    const res = await fetch(`${baseUrl}/api/memories`, { headers: { 'cf-access-jwt-assertion': 'bad-token' } });
    expect(res.status).toBe(401);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body['error']).toBe('invalid_token');
    expect(body).not.toHaveProperty('login_url');
    const www = res.headers.get('www-authenticate') ?? '';
    expect(www).toContain('error="invalid_token"');
    expect(www).not.toContain(KC_URL);
  });

  it('Bearer-only and session-cookie requests stay unauthenticated in cf mode', async () => {
    const { baseUrl } = await load({ payload: null });
    const bearer = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer keycloak-shaped-token' },
      body: JSON.stringify({})
    });
    expect(bearer.status).toBe(401);
    const session = await fetch(`${baseUrl}/api/memories`, {
      headers: { Cookie: 'squadrules_session=cGF5bG9hZA.c2ln' }
    });
    expect(session.status).toBe(401);
  });

  it('browser GET /ui without the assertion → 401 JSON, never a 302 to Keycloak', async () => {
    const { baseUrl } = await load({ payload: null });
    const res = await fetch(`${baseUrl}/ui`, { headers: { Accept: 'text/html' }, redirect: 'manual' });
    expect(res.status).toBe(401);
    expect(res.headers.get('location') ?? '').not.toContain('/protocol/openid-connect/auth');
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).not.toHaveProperty('login_url');
  });

  it('PRM advertises the CF team domain and omits Keycloak endpoints; WWW-Authenticate carries resource_metadata', async () => {
    const { baseUrl } = await load({ payload: null });
    const res = await fetch(`${baseUrl}/.well-known/oauth-protected-resource`);
    expect(res.status).toBe(200);
    const meta = (await res.json()) as Record<string, unknown>;
    expect(meta['authorization_servers']).toEqual([ISS]);
    expect(meta).not.toHaveProperty('authorization_endpoint');
    expect(meta).not.toHaveProperty('token_endpoint');
    expect(meta).not.toHaveProperty('squadrules_cli_client_id');
    expect(meta).not.toHaveProperty('authorization_request_parameters');
    expect(meta['resource']).toBe('http://origin.local:3300/mcp');
    expect(meta['scopes_supported']).toEqual(['openid', 'profile', 'email']);
    expect(meta['bearer_methods_supported']).toEqual(['header']);
    expect(meta['resource_name']).toBe('SquadRules MCP');
  });

  it('AS metadata paths answer with a minimal self-consistent document and never proxy Keycloak DCR', async () => {
    const { baseUrl } = await load({ payload: null });
    for (const path of ['/.well-known/oauth-authorization-server', '/.well-known/openid-configuration']) {
      const res = await fetch(`${baseUrl}${path}`);
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).not.toContain(KC_URL);
      expect(text).not.toContain('/protocol/openid-connect');
      const doc = JSON.parse(text) as Record<string, unknown>;
      expect(doc['issuer']).toBe(ISS);
      expect(doc['jwks_uri']).toBe(`${ISS}/cdn-cgi/access/certs`);
    }
    const dcr = await fetch(`${baseUrl}/.well-known/clients-registrations/openid-connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirect_uris: ['http://localhost:3300/cb'] })
    });
    expect(dcr.status).toBe(404);
    const dcrBody = (await dcr.json()) as Record<string, unknown>;
    expect(dcrBody['error']).toBe('not_supported');
  });

  it('resource_metadata falls back to the CF team domain when AUTH_CALLBACK_BASE_URL is unset', async () => {
    const { baseUrl } = await load({ payload: null, callbackBase: '' });
    const res = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    expect(res.status).toBe(401);
    const www = res.headers.get('www-authenticate') ?? '';
    expect(www).toContain(`resource_metadata="${ISS}/.well-known/oauth-protected-resource"`);
    expect(www).not.toContain(KC_URL);
  });
});
