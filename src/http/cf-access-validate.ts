/**
 * Cloudflare Access JWT validation for `AUTH_MODE=cf_access_jwt`.
 *
 * The origin trusts ONLY the signed `Cf-Access-Jwt-Assertion` header Cloudflare adds to
 * every request the edge authenticated (browser session, Managed-OAuth bearer, or service
 * token). Raw `Authorization` passthrough is undocumented and never consulted here; the
 * opaque `oauth:` bearer is not a JWT. JWKS keys rotate ~weekly — jose's remote set matches
 * by `kid` and refetches on an unknown one, so rotation needs no hand-rolled fetching.
 *
 * Algorithm is pinned to RS256 and issuer/audience are exact per config, which rejects
 * `none` and HMAC/alg-confusion tokens by construction. Identity branches on the documented
 * claim shapes: user tokens carry a non-empty `sub`; service tokens carry `sub:""` plus
 * `common_name`. Optional allowlists are defense-in-depth — the Access policy at the edge is
 * the primary enforcement, so with no allowlist configured any validly signed token for this
 * app is accepted.
 */
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { AuthPayload } from './bearer-validate.js';
import { realmFromIssuer } from './oidc-profile-claims.js';
import { structuredLogger } from '../utils/structured-logger.js';
import { AUTH_MODE } from '../config.js';
import {
  AUTH_CF_ALLOWED_EMAILS,
  AUTH_CF_ALLOWED_SERVICE_NAMES,
  AUTH_CF_ALLOWED_SUBS,
  AUTH_CF_AUD,
  AUTH_CF_CLOCK_TOLERANCE_SEC,
  AUTH_CF_JWKS_URL,
  AUTH_CF_TEAM_DOMAIN
} from '../config/cf-access-env.js';
import {
  CF_ACCESS_JWT_HEADER,
  CF_ACCESS_JWT_AUTH_MODE,
  cfAccessListAllows
} from '../config/cf-access.js';

/** Header value carrier shaped like an Express request without importing express types. */
export interface CfAccessHeaderSource {
  get(name: string): string | undefined;
  headers?: Record<string, string | string[] | undefined>;
}

type Jwks = ReturnType<typeof createRemoteJWKSet>;
const JWKS_CACHE = new Map<string, Jwks>();

function jwksFor(url: string): Jwks {
  const cached = JWKS_CACHE.get(url);
  if (cached) return cached;
  const set = createRemoteJWKSet(new URL(url));
  JWKS_CACHE.set(url, set);
  return set;
}

/** Extract the Access assertion from the request header only; empty or absent → null. */
export function readCfAccessToken(req: CfAccessHeaderSource): string | null {
  let raw = '';
  try {
    raw = req.get(CF_ACCESS_JWT_HEADER) ?? '';
  } catch {
    raw = '';
  }
  if (!raw && req.headers) {
    const direct = req.headers[CF_ACCESS_JWT_HEADER.toLowerCase()];
    if (Array.isArray(direct)) raw = direct[0] ?? '';
    else if (typeof direct === 'string') raw = direct;
  }
  const trimmed = String(raw ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Configuration resolved once from `src/config.ts` + `src/config/cf-access-env.ts`; mutable only through the test seam below. */
const CONFIG: {
  enabled: boolean;
  teamDomain: string;
  aud: string;
  jwksUrl: string;
  allowedEmails: readonly string[];
  allowedSubs: readonly string[];
  allowedServiceNames: readonly string[];
  clockTolerance: number;
} = {
  // Active only when the deployment selected this trust mode; a hardcoded false here silently
  // rejected every token in production (regression pinned by tests/unit/cf-access-validator-wiring.test.ts).
  enabled: AUTH_MODE === CF_ACCESS_JWT_AUTH_MODE,
  teamDomain: AUTH_CF_TEAM_DOMAIN,
  aud: AUTH_CF_AUD,
  jwksUrl: AUTH_CF_JWKS_URL,
  allowedEmails: AUTH_CF_ALLOWED_EMAILS,
  allowedSubs: AUTH_CF_ALLOWED_SUBS,
  allowedServiceNames: AUTH_CF_ALLOWED_SERVICE_NAMES,
  clockTolerance: AUTH_CF_CLOCK_TOLERANCE_SEC
};

/** Test seam: replace the config snapshot (jest module-mocking of the env module is unreliable under ESM). */
export function __setCfAccessConfigForTests(overrides: Record<string, unknown> | null): void {
  if (!overrides) return;
  Object.assign(CONFIG, overrides);
  JWKS_CACHE.clear();
}

/** Test seam: run `fn` with overridden config and an empty JWKS cache, then restore. */
export async function withCfAccessConfig<T>(overrides: Record<string, unknown>, fn: () => Promise<T>): Promise<T> {
  const saved = { ...CONFIG };
  __setCfAccessConfigForTests(overrides);
  try {
    return await fn();
  } finally {
    __setCfAccessConfigForTests(saved);
  }
}

function reject(reason: string): null {
  structuredLogger.info(`[auth] Cf-Access-Jwt-Assertion rejected: ${reason}`);
  return null;
}

/** Verify signature/iss/aud/exp and require the origin-facing `type:"app"` claim. */
async function verifyAppToken(token: string): Promise<Record<string, unknown> | null> {
  if (!CONFIG.enabled) return reject('cf_access_jwt mode not active');
  if (!CONFIG.teamDomain || !CONFIG.aud) return reject('issuer/audience not configured');
  try {
    const getKey = jwksFor(CONFIG.jwksUrl);
    const { payload } = await jwtVerify(token, getKey, {
      issuer: CONFIG.teamDomain,
      audience: CONFIG.aud,
      algorithms: ['RS256'],
      clockTolerance: CONFIG.clockTolerance
    });
    if (payload['type'] !== 'app') return reject(`token type not "app" (got ${String(payload['type'])})`);
    return payload as Record<string, unknown>;
  } catch (err) {
    // Never log the token itself — only the failure class (jose sets `code` on its errors).
    const code = err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code ?? '') : '';
    return reject(`JWT verify failed (${code || (err instanceof Error ? err.message : String(err))})`);
  }
}

function str(payload: Record<string, unknown>, key: string): string {
  const v = payload[key];
  return typeof v === 'string' ? v.trim() : '';
}

/** User identity: stable `sub`, optional email/profile claims, both allowlists enforced when set. */
function userPayload(payload: Record<string, unknown>, iss: string): AuthPayload | null {
  const sub = str(payload, 'sub');
  if (!sub) return reject('user token has no sub');
  const email = str(payload, 'email');
  if (CONFIG.allowedEmails.length > 0 && !cfAccessListAllows(CONFIG.allowedEmails, email)) {
    return reject('email not in AUTH_CF_ALLOWED_EMAILS');
  }
  if (CONFIG.allowedSubs.length > 0 && !cfAccessListAllows(CONFIG.allowedSubs, sub)) {
    return reject('sub not in AUTH_CF_ALLOWED_SUBS');
  }
  const result: AuthPayload = { sub, groups: [], iss, realm: realmFromIssuer(iss) };
  if (email) {
    result.email = email;
    result.preferred_username = email;
  }
  const ev = payload['email_verified'];
  if (typeof ev === 'boolean') result.email_verified = ev;
  return result;
}

/** Service-token identity (`sub:""` + `common_name`) mapped to a `service:<name>` principal. */
function servicePayload(payload: Record<string, unknown>, iss: string, commonName: string): AuthPayload | null {
  if (CONFIG.allowedServiceNames.length > 0 && !cfAccessListAllows(CONFIG.allowedServiceNames, commonName)) {
    return reject('service common_name not in AUTH_CF_ALLOWED_SERVICE_NAMES');
  }
  return { sub: `service:${commonName}`, groups: [], iss, realm: realmFromIssuer(iss) };
}

/**
 * Validate the request's `Cf-Access-Jwt-Assertion` against the team JWKS. Returns the
 * tenant-bearing {@link AuthPayload} or null for anything unverifiable (missing header,
 * bad signature, wrong issuer/audience, expiry outside tolerance, non-app token,
 * allowlist miss). Failures are logged as a class only — never the token.
 */
export async function validateCfAccessToken(req: CfAccessHeaderSource): Promise<AuthPayload | null> {
  const token = readCfAccessToken(req);
  if (!token) return null;
  const payload = await verifyAppToken(token);
  if (!payload) return null;
  const iss = str(payload, 'iss');
  if (!iss) return reject('verified token has no iss');
  const commonName = str(payload, 'common_name');
  const sub = str(payload, 'sub');
  // Documented service-token shape: common_name present together with an empty/absent sub.
  if (commonName && !sub) return servicePayload(payload, iss, commonName);
  return userPayload(payload, iss);
}
