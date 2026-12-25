/**
 * Resolved `AUTH_MODE=cf_access_jwt` settings, read once at process start like every
 * other setting in `../config.ts`. Lives here because `src/config.ts` sits at the
 * global max-lines budget; `config.ts` re-exports {@link isCfAccessJwtMode} for the
 * startup branch and consumers import these constants directly.
 *
 * No logger or `../config.js` import: this module is evaluated mid-`config.ts`, and
 * the structured logger reads config constants at module scope (import cycle hazard).
 */
import { parseCfAccessClockTolerance, parseCfAccessList, resolveCfAccessJwksUrl } from './cf-access.js';

function getEnvString(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

/** Exact Cloudflare Access team-domain issuer, e.g. `https://your-team.cloudflareaccess.com` (no trailing slash). */
export const AUTH_CF_TEAM_DOMAIN = getEnvString('AUTH_CF_TEAM_DOMAIN', '').trim();
/** Application token AUD tag of the Access application (required in cf mode). */
export const AUTH_CF_AUD = getEnvString('AUTH_CF_AUD', '').trim();
/** JWKS override; defaults to `${AUTH_CF_TEAM_DOMAIN}/cdn-cgi/access/certs`. */
export const AUTH_CF_JWKS_URL_OVERRIDE = getEnvString('AUTH_CF_JWKS_URL', '').trim();
/** Effective JWKS URL used by the validator (never empty — falls back to a derived path). */
export const AUTH_CF_JWKS_URL = resolveCfAccessJwksUrl(AUTH_CF_TEAM_DOMAIN, AUTH_CF_JWKS_URL_OVERRIDE);
/** Optional case-insensitive email allowlist for user tokens; empty = accept any signed user token. */
export const AUTH_CF_ALLOWED_EMAILS = parseCfAccessList(process.env['AUTH_CF_ALLOWED_EMAILS']);
/** Optional sub allowlist for user tokens; empty = accept any signed user token. */
export const AUTH_CF_ALLOWED_SUBS = parseCfAccessList(process.env['AUTH_CF_ALLOWED_SUBS']);
/** Optional allowlist of service-token `common_name` values; empty = accept any signed service token. */
export const AUTH_CF_ALLOWED_SERVICE_NAMES = parseCfAccessList(process.env['AUTH_CF_ALLOWED_SERVICE_NAMES']);
/** Accepted clock skew for `exp`/`nbf` in seconds (default 60; see `parseCfAccessClockTolerance`). */
export const AUTH_CF_CLOCK_TOLERANCE_SEC = parseCfAccessClockTolerance(process.env['AUTH_CF_CLOCK_TOLERANCE_SEC']);
/**
 * Optional exact personal space id used instead of the derived `user:<realm>:<uuidv5>` for every
 * cf_access_jwt identity (users and service tokens). Single-user deployments pin it to the pre-auth
 * `space:personal` so data written while `AUTH_ENABLED=false` stays visible after auth is enabled.
 * Ignored outside cf mode; empty means the derived id stands. See `src/utils/tenant-context.ts`.
 */
export const AUTH_CF_PERSONAL_SPACE_ID = getEnvString('AUTH_CF_PERSONAL_SPACE_ID', '').trim();
