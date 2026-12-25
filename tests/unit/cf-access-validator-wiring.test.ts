import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as jose from 'jose';

/**
 * Production wiring of the `AUTH_MODE=cf_access_jwt` validator: the module-level config
 * snapshot in `src/http/cf-access-validate.ts` must report itself ENABLED when the resolved
 * auth mode is cf_access_jwt. A snapshot that stayed `enabled:false` makes every real request
 * fail with "cf_access_jwt mode not active", so this suite loads the REAL module tree — no
 * mock of `src/config.js`, `src/config/cf-access.js`, or `src/config/cf-access-env.js` — with
 * env set before the first import (config constants resolve once per module instance).
 */

const ISS = 'https://squadrules.cloudflareaccess.com';
const AUD = '09a4c64a37c935640152d37ff96d93b96e4396d1fbdd6178f1144ad5229f65f0';
const HEADER = 'Cf-Access-Jwt-Assertion';

const MANAGED = [
  'AUTH_MODE',
  'AUTH_ENABLED',
  'AUTH_CF_TEAM_DOMAIN',
  'AUTH_CF_AUD',
  'AUTH_CF_JWKS_URL',
  'TRANSPORT_TYPE',
  'QDRANT_URL',
  'KEYCLOAK_URL',
  'KEYCLOAK_REALM',
  'KEYCLOAK_CLIENT_ID',
  'AUTH_CALLBACK_BASE_URL',
  'SESSION_SECRET'
] as const;

let saved: Record<string, string | undefined> = {};
let jwksServer: Server;
let jwksUrl = '';
let secret: jose.KeyLike;

/** Sign an Access-shaped app token against the local JWKS (kid matches the served key). */
async function signApp(claims: Record<string, unknown>): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new jose.SignJWT({ type: 'app', iat: now, nbf: now - 5, exp: now + 300, ...claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'wiring-key-1' })
    .sign(secret);
}

function reqWith(token: string): { get: (n: string) => string | undefined; headers: Record<string, string> } {
  const headers: Record<string, string> = { [HEADER.toLowerCase()]: token };
  return { get: (n: string) => headers[n.toLowerCase()], headers };
}

beforeAll(async () => {
  const kp = await jose.generateKeyPair('RS256');
  secret = kp.privateKey;
  const publicJwk = await jose.exportJWK(kp.publicKey);
  jwksServer = createServer((_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ keys: [{ ...publicJwk, kid: 'wiring-key-1', alg: 'RS256', use: 'sig' }] }));
  });
  await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));
  jwksUrl = `http://127.0.0.1:${(jwksServer.address() as AddressInfo).port}/cdn-cgi/access/certs`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
  for (const key of MANAGED) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  jest.resetModules();
});

/** Fresh module graph with the given env, loading the real validator (no config mocking). */
async function loadRealValidator(env: Record<string, string>) {
  saved = {};
  for (const key of MANAGED) saved[key] = process.env[key];
  for (const key of MANAGED) delete process.env[key];
  Object.assign(process.env, env);
  jest.resetModules();
  return (await import('../../src/http/cf-access-validate.js')) as unknown as {
    validateCfAccessToken: (req: unknown) => Promise<Record<string, unknown> | null>;
  };
}

describe('cf-access-validate production wiring', () => {
  it('accepts a valid RS256 assertion when AUTH_MODE=cf_access_jwt (enabled comes from the resolved mode)', async () => {
    const { validateCfAccessToken } = await loadRealValidator({
      AUTH_MODE: 'cf_access_jwt',
      AUTH_ENABLED: 'true',
      TRANSPORT_TYPE: 'http',
      QDRANT_URL: '',
      AUTH_CF_TEAM_DOMAIN: ISS,
      AUTH_CF_AUD: AUD,
      AUTH_CF_JWKS_URL: jwksUrl
    });
    const token = await signApp({ iss: ISS, sub: 'ae10bea2-wired', aud: AUD, email: 'kuba@xpl.pl' });
    const auth = await validateCfAccessToken(reqWith(token));
    expect(auth).not.toBeNull();
    expect(auth?.['sub']).toBe('ae10bea2-wired');
    expect(auth?.['realm']).toBe('squadrules.cloudflareaccess.com');
  });

  it('maps a service token through the same production wiring', async () => {
    const { validateCfAccessToken } = await loadRealValidator({
      AUTH_MODE: 'cf_access_jwt',
      AUTH_ENABLED: 'true',
      TRANSPORT_TYPE: 'http',
      QDRANT_URL: '',
      AUTH_CF_TEAM_DOMAIN: ISS,
      AUTH_CF_AUD: AUD,
      AUTH_CF_JWKS_URL: jwksUrl
    });
    const token = await signApp({ iss: ISS, sub: '', aud: AUD, common_name: 'chatgpt-sync' });
    const auth = await validateCfAccessToken(reqWith(token));
    expect(auth?.['sub']).toBe('service:chatgpt-sync');
  });

  it('stays disabled outside cf_access_jwt: the same token is rejected in oidc_bearer mode', async () => {
    // Keycloak vars are supplied because AUTH_ENABLED=true with an explicit non-cf mode is a
    // legitimate config that src/config.ts validates at startup; only the mode differs here.
    const { validateCfAccessToken } = await loadRealValidator({
      AUTH_MODE: 'oidc_bearer',
      AUTH_ENABLED: 'true',
      TRANSPORT_TYPE: 'http',
      QDRANT_URL: '',
      KEYCLOAK_URL: 'http://keycloak.local:8180',
      KEYCLOAK_REALM: 'squadrules-dev',
      KEYCLOAK_CLIENT_ID: 'squadrules-mcp',
      AUTH_CALLBACK_BASE_URL: 'http://origin.local:3300',
      SESSION_SECRET: 'test-session-secret',
      AUTH_CF_TEAM_DOMAIN: ISS,
      AUTH_CF_AUD: AUD,
      AUTH_CF_JWKS_URL: jwksUrl
    });
    const token = await signApp({ iss: ISS, sub: 'ae10bea2-wired', aud: AUD });
    expect(await validateCfAccessToken(reqWith(token))).toBeNull();
  });
});
