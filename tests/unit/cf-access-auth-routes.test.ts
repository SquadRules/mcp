import { afterAll, describe, expect, it, jest } from '@jest/globals';
import express from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * `/auth/*` behaviour in `AUTH_MODE=cf_access_jwt`: the Cloudflare Access edge owns login and the
 * authorization-code exchange, so the origin must not serve a callback (404 JSON, never the 503
 * "KEYCLOAK_URL ... required" hint) and must not run a Keycloak RP-initiated logout. Modules are
 * loaded fresh with env set before import so `src/config.ts` resolves AUTH_MODE itself — no config
 * mock, which would test the mock instead of the wiring.
 */

const ISS = 'https://squadrules.cloudflareaccess.com';

const MANAGED = [
  'AUTH_MODE',
  'AUTH_ENABLED',
  'AUTH_CF_TEAM_DOMAIN',
  'AUTH_CF_AUD',
  'TRANSPORT_TYPE',
  'QDRANT_URL',
  'KEYCLOAK_URL',
  'KEYCLOAK_REALM',
  'KEYCLOAK_CLIENT_ID',
  'AUTH_CALLBACK_BASE_URL',
  'SESSION_SECRET'
] as const;

async function listen(app: express.Express): Promise<{ server: Server; baseUrl: string }> {
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  return { server, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function loadCfCallbackApp(): Promise<{ server: Server; baseUrl: string }> {
  for (const key of MANAGED) delete process.env[key];
  Object.assign(process.env, {
    AUTH_MODE: 'cf_access_jwt',
    AUTH_ENABLED: 'true',
    TRANSPORT_TYPE: 'http',
    QDRANT_URL: '',
    AUTH_CF_TEAM_DOMAIN: ISS,
    AUTH_CF_AUD: 'test-aud',
    // Deliberately left unset: a cf-mode callback must not reach the 503 that missing Keycloak
    // env produces.
    AUTH_CALLBACK_BASE_URL: '',
    SESSION_SECRET: ''
  });
  jest.resetModules();
  const { setupAuthCallback } = (await import('../../src/http/http-auth-callback.js')) as unknown as {
    setupAuthCallback: (app: express.Express) => void;
  };
  const app = express();
  setupAuthCallback(app);
  app.get('/ui/', (_req, res) => res.status(200).send('ui'));
  return listen(app);
}

describe('cf_access_jwt /auth routes', () => {
  const servers: Server[] = [];

  afterAll(async () => {
    for (const s of servers) await new Promise<void>((resolve) => s.close(() => resolve()));
    for (const key of MANAGED) delete process.env[key];
    jest.resetModules();
  });

  it('GET /auth/callback → 404 not_found JSON naming Cloudflare Access, no 503 and no Keycloak hint', async () => {
    const { server, baseUrl } = await loadCfCallbackApp();
    servers.push(server);
    const res = await fetch(`${baseUrl}/auth/callback?code=c&state=s`, { redirect: 'manual' });
    expect(res.status).toBe(404);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body['error']).toBe('not_found');
    expect(body['message']).toContain('Cloudflare Access');
    expect(body['message']).toContain('AUTH_MODE=cf_access_jwt');
    expect(JSON.stringify(body)).not.toContain('docs/keycloak');
    expect(JSON.stringify(body)).not.toContain('KEYCLOAK_URL');
  });

  it('GET /auth/logout clears the session cookie and redirects to /ui/ without a Keycloak URL', async () => {
    const { server, baseUrl } = await loadCfCallbackApp();
    servers.push(server);
    const res = await fetch(`${baseUrl}/auth/logout`, {
      redirect: 'manual',
      headers: { Cookie: 'squadrules_session=cGF5bG9hZA.c2ln' }
    });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/ui/');
    const cookie = res.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('squadrules_session=');
    expect(cookie).toContain('Expires=Thu, 01 Jan 1970');
    expect(res.headers.get('location') ?? '').not.toContain('/protocol/openid-connect');
  });
});
