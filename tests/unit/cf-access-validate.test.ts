import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import * as jose from 'jose';

/**
 * Unit tests for the `AUTH_MODE=cf_access_jwt` trust path. Tokens are REAL RS256 JWTs
 * signed by a generated keypair and verified through a local JWKS listener — signature
 * verification is never mocked away (algorithm pinning and kid matching must fail closed).
 */

const ISS = 'https://squadrules.cloudflareaccess.com';
const AUD = '09a4c64a37c935640152d37ff96d93b96e4396d1fbdd6178f1144ad5229f65f0';
const HEADER = 'Cf-Access-Jwt-Assertion';

let jwksServer: Server;
let jwksUrl = '';
let secret: jose.KeyLike;
let otherSecret: jose.KeyLike;

/** Sign an Access-shaped app token with the test key (kid matches the served JWKS). */
async function signApp(claims: Record<string, unknown>, opts?: { alg?: string; key?: jose.KeyLike }): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new jose.SignJWT({ type: 'app', iat: now, nbf: now - 5, exp: now + 300, ...claims })
    .setProtectedHeader({ alg: opts?.alg ?? 'RS256', kid: 'test-key-1' })
    .sign(opts?.key ?? secret);
}

beforeAll(async () => {
  const kp = await jose.generateKeyPair('RS256');
  secret = kp.privateKey;
  otherSecret = (await jose.generateKeyPair('RS256')).privateKey;
  const publicJwk = await jose.exportJWK(kp.publicKey);
  jwksServer = createServer((_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ keys: [{ ...publicJwk, kid: 'test-key-1', alg: 'RS256', use: 'sig' }] }));
  });
  await new Promise<void>((resolve) => jwksServer.listen(0, '127.0.0.1', resolve));
  jwksUrl = `http://127.0.0.1:${(jwksServer.address() as AddressInfo).port}/cdn-cgi/access/certs`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
});

function cfConfig(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { enabled: true, teamDomain: ISS, aud: AUD, jwksUrl, allowedEmails: [], allowedSubs: [], allowedServiceNames: [], clockTolerance: 60, ...extra };
}

function reqWith(headerValue: string | undefined): { get: (n: string) => string | undefined; headers: Record<string, string> } {
  const headers: Record<string, string> = {};
  if (headerValue !== undefined) headers[HEADER.toLowerCase()] = headerValue;
  return { get: (n: string) => headers[n.toLowerCase()], headers };
}

describe('validateCfAccessToken — refusing fixtures', () => {
  let validateCfAccessToken: typeof import('../../src/http/cf-access-validate.js').validateCfAccessToken;
  let withCfAccessConfig: typeof import('../../src/http/cf-access-validate.js').withCfAccessConfig;

  beforeAll(async () => {
    ({ validateCfAccessToken, withCfAccessConfig } = await import('../../src/http/cf-access-validate.js'));
  });

  it('rejects a wrong issuer', async () => {
    const token = await signApp({ iss: 'https://evil.cloudflareaccess.com', sub: 'u1', aud: AUD });
    await withCfAccessConfig(cfConfig(), async () => {
      expect(await validateCfAccessToken(reqWith(token))).toBeNull();
    });
  });

  it('rejects a wrong audience', async () => {
    const token = await signApp({ iss: ISS, sub: 'u1', aud: 'other-aud' });
    await withCfAccessConfig(cfConfig(), async () => {
      expect(await validateCfAccessToken(reqWith(token))).toBeNull();
    });
  });

  it('rejects an expired token beyond clock tolerance', async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = await signApp({ iss: ISS, sub: 'u1', aud: AUD, iat: now - 7200, nbf: now - 7200, exp: now - 3600 });
    await withCfAccessConfig(cfConfig(), async () => {
      expect(await validateCfAccessToken(reqWith(token))).toBeNull();
    });
  });

  it('rejects a not-yet-valid token beyond clock tolerance', async () => {
    const now = Math.floor(Date.now() / 1000);
    const token = await signApp({ iss: ISS, sub: 'u1', aud: AUD, iat: now, nbf: now + 3600, exp: now + 7200 });
    await withCfAccessConfig(cfConfig(), async () => {
      expect(await validateCfAccessToken(reqWith(token))).toBeNull();
    });
  });

  it('rejects an HS256 (alg-confusion) token', async () => {
    const now = Math.floor(Date.now() / 1000);
    // Whatever the shared secret bytes, RS256 pinning must reject any HS256-signed token.
    const hsSecret = new Uint8Array(64).fill(7);
    const token = await new jose.SignJWT({ type: 'app', iss: ISS, sub: 'u1', aud: AUD, exp: now + 300 })
      .setProtectedHeader({ alg: 'HS256', kid: 'test-key-1' })
      .sign(hsSecret);
    await withCfAccessConfig(cfConfig(), async () => {
      expect(await validateCfAccessToken(reqWith(token))).toBeNull();
    });
  });

  it('rejects a validly-signed token from a key the JWKS does not list', async () => {
    const token = await signApp({ iss: ISS, sub: 'u1', aud: AUD }, { key: otherSecret });
    await withCfAccessConfig(cfConfig(), async () => {
      expect(await validateCfAccessToken(reqWith(token))).toBeNull();
    });
  });

  it('rejects type:"meta" tokens (browser redirect state, never origin-facing)', async () => {
    const token = await new jose.SignJWT({ type: 'meta', iss: ISS, aud: AUD, hostname: 'mcp.example' })
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key-1' })
      .sign(secret);
    await withCfAccessConfig(cfConfig(), async () => {
      expect(await validateCfAccessToken(reqWith(token))).toBeNull();
    });
  });

  it('rejects missing, empty, and malformed headers', async () => {
    await withCfAccessConfig(cfConfig(), async () => {
      expect(await validateCfAccessToken(reqWith(undefined))).toBeNull();
      expect(await validateCfAccessToken(reqWith('   '))).toBeNull();
      expect(await validateCfAccessToken(reqWith('not-a-jwt'))).toBeNull();
      expect(await validateCfAccessToken(reqWith('aaa.bbb.ccc'))).toBeNull();
    });
  });

  it('rejects when issuer/audience config is absent (fail closed)', async () => {
    const token = await signApp({ iss: ISS, sub: 'u1', aud: AUD });
    await withCfAccessConfig(cfConfig({ teamDomain: '', aud: '' }), async () => {
      expect(await validateCfAccessToken(reqWith(token))).toBeNull();
    });
  });

  it('rejects when the mode is not active (validator used outside cf_access_jwt)', async () => {
    const token = await signApp({ iss: ISS, sub: 'u1', aud: AUD });
    await withCfAccessConfig(cfConfig({ enabled: false }), async () => {
      expect(await validateCfAccessToken(reqWith(token))).toBeNull();
    });
  });

  it('enforces the email allowlist on user tokens', async () => {
    const good = await signApp({ iss: ISS, sub: 'u1', aud: AUD, email: 'dev@xpl.pl' });
    const bad = await signApp({ iss: ISS, sub: 'u2', aud: AUD, email: 'intruder@example.com' });
    await withCfAccessConfig(cfConfig({ allowedEmails: ['Dev@XPL.pl'] }), async () => {
      expect(await validateCfAccessToken(reqWith(good))).not.toBeNull();
      expect(await validateCfAccessToken(reqWith(bad))).toBeNull();
    });
  });

  it('enforces the sub allowlist on user tokens', async () => {
    const good = await signApp({ iss: ISS, sub: 'allowed-sub', aud: AUD });
    const bad = await signApp({ iss: ISS, sub: 'other-sub', aud: AUD });
    await withCfAccessConfig(cfConfig({ allowedSubs: ['allowed-sub'] }), async () => {
      expect(await validateCfAccessToken(reqWith(good))).not.toBeNull();
      expect(await validateCfAccessToken(reqWith(bad))).toBeNull();
    });
  });

  it('enforces the service-name allowlist on service tokens', async () => {
    const good = await signApp({ iss: ISS, sub: '', aud: AUD, common_name: 'ci-runner' });
    const bad = await signApp({ iss: ISS, sub: '', aud: AUD, common_name: 'rogot' });
    await withCfAccessConfig(cfConfig({ allowedServiceNames: ['ci-runner'] }), async () => {
      expect(await validateCfAccessToken(reqWith(good))).not.toBeNull();
      expect(await validateCfAccessToken(reqWith(bad))).toBeNull();
    });
  });
});

describe('validateCfAccessToken — accepting fixtures', () => {
  let validateCfAccessToken: typeof import('../../src/http/cf-access-validate.js').validateCfAccessToken;
  let withCfAccessConfig: typeof import('../../src/http/cf-access-validate.js').withCfAccessConfig;

  beforeAll(async () => {
    ({ validateCfAccessToken, withCfAccessConfig } = await import('../../src/http/cf-access-validate.js'));
  });

  it('maps a user token to AuthPayload with realm from the CF issuer', async () => {
    const token = await signApp({ iss: ISS, sub: 'ae10bea2-user', aud: AUD, email: 'kuba@xpl.pl', email_verified: true });
    await withCfAccessConfig(cfConfig(), async () => {
      const auth = await validateCfAccessToken(reqWith(token));
      expect(auth).not.toBeNull();
      expect(auth?.sub).toBe('ae10bea2-user');
      expect(auth?.iss).toBe(ISS);
      expect(auth?.realm).toBe('squadrules.cloudflareaccess.com');
      expect(auth?.groups).toEqual([]);
      expect(auth?.email).toBe('kuba@xpl.pl');
      expect(auth?.email_verified).toBe(true);
      expect(auth?.preferred_username).toBe('kuba@xpl.pl');
    });
  });

  it('maps a service token (empty sub + common_name) to service:<common_name>', async () => {
    const token = await signApp({ iss: ISS, sub: '', aud: AUD, common_name: 'chatgpt-sync' });
    await withCfAccessConfig(cfConfig(), async () => {
      const auth = await validateCfAccessToken(reqWith(token));
      expect(auth).not.toBeNull();
      expect(auth?.sub).toBe('service:chatgpt-sync');
      expect(auth?.realm).toBe('squadrules.cloudflareaccess.com');
      expect(auth?.groups).toEqual([]);
      expect(auth?.email).toBeUndefined();
    });
  });

  it('accepts any valid signed user token when no allowlist is configured', async () => {
    const token = await signApp({ iss: ISS, sub: 'someone-new', aud: AUD, email: 'new@example.com' });
    await withCfAccessConfig(cfConfig(), async () => {
      expect(await validateCfAccessToken(reqWith(token))).not.toBeNull();
    });
  });

  it('reads the header case-insensitively and trims whitespace', async () => {
    const token = await signApp({ iss: ISS, sub: 'u1', aud: AUD });
    await withCfAccessConfig(cfConfig(), async () => {
      const req = { get: (n: string) => (n.toLowerCase() === HEADER.toLowerCase() ? `  ${token}  ` : undefined), headers: {} };
      expect(await validateCfAccessToken(req)).not.toBeNull();
    });
  });
});
