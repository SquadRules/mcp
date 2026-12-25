/**
 * Pure helpers for the `AUTH_MODE=cf_access_jwt` trust path (Cloudflare Access as the
 * single authorization server). Kept free of `../config.js` imports so `src/config.ts`
 * can evaluate startup validation without an import cycle; the env-reading wrappers
 * live in `./cf-access-env.ts`.
 */

/** The `AUTH_MODE` value that selects Cloudflare Access JWT validation at the origin. */
export const CF_ACCESS_JWT_AUTH_MODE = 'cf_access_jwt';

/** Header Cloudflare Access adds to every authenticated request it forwards to the origin. */
export const CF_ACCESS_JWT_HEADER = 'Cf-Access-Jwt-Assertion';

/** Default clock skew (seconds) accepted for `exp`/`nbf` on Access JWTs. */
export const CF_ACCESS_CLOCK_TOLERANCE_SEC_DEFAULT = 60;

/** Trim a comma-separated env string into a deduplicated, non-empty list. */
export function parseCfAccessList(raw: string | undefined): readonly string[] {
  if (!raw) return Object.freeze([]);
  const seen = new Set<string>();
  for (const entry of raw.split(',')) {
    const t = entry.trim();
    if (t) seen.add(t);
  }
  return Object.freeze([...seen]);
}

/** Case-insensitive membership test against a parsed allowlist. */
export function cfAccessListAllows(list: readonly string[], value: string): boolean {
  const low = value.trim().toLowerCase();
  return list.some((entry) => entry.trim().toLowerCase() === low);
}

/** Parse the clock-tolerance env value: non-negative int, else the default. */
export function parseCfAccessClockTolerance(raw: string | undefined): number {
  if (raw === undefined || String(raw).trim() === '') return CF_ACCESS_CLOCK_TOLERANCE_SEC_DEFAULT;
  const parsed = parseInt(String(raw).trim(), 10);
  if (isNaN(parsed) || parsed < 0) return CF_ACCESS_CLOCK_TOLERANCE_SEC_DEFAULT;
  return parsed;
}

/** Derive the team JWKS URL from the configured team domain when no override is set. */
export function resolveCfAccessJwksUrl(teamDomain: string, override: string): string {
  const o = override.trim();
  if (o) return o;
  return `${teamDomain.replace(/\/+$/, '')}/cdn-cgi/access/certs`;
}

/**
 * Missing-configuration report for `AUTH_MODE=cf_access_jwt`, mirroring
 * `getStdioConfigViolations`: returns messages instead of throwing so the rules are
 * unit-testable against arbitrary env shapes. `src/config.ts` turns them into a
 * startup error.
 */
export function getCfAccessConfigViolations(env: NodeJS.ProcessEnv): string[] {
  if ((env['AUTH_MODE'] ?? '').trim() !== CF_ACCESS_JWT_AUTH_MODE) return [];
  const violations: string[] = [];
  if ((env['AUTH_ENABLED'] ?? '').trim().toLowerCase() !== 'true') {
    violations.push(
      'AUTH_MODE=cf_access_jwt requires AUTH_ENABLED=true: with auth disabled the origin accepts every ' +
      'request unauthenticated and derives no tenant from the Cf-Access-Jwt-Assertion header, so a ' +
      'deployed image that bakes AUTH_ENABLED=false would silently ignore the Cloudflare Access trust mode.'
    );
  }
  if (!(env['AUTH_CF_TEAM_DOMAIN'] ?? '').trim()) {
    violations.push('AUTH_MODE=cf_access_jwt requires non-empty AUTH_CF_TEAM_DOMAIN (e.g. https://your-team.cloudflareaccess.com) — the exact JWT issuer.');
  }
  if (!(env['AUTH_CF_AUD'] ?? '').trim()) {
    violations.push('AUTH_MODE=cf_access_jwt requires non-empty AUTH_CF_AUD — the application token AUD tag of the Access app.');
  }
  return violations;
}

/** Turn {@link getCfAccessConfigViolations} into a startup error. Called from `src/config.ts`. */
export function assertCfAccessConfigConsistency(env: NodeJS.ProcessEnv = process.env): void {
  const violations = getCfAccessConfigViolations(env);
  if (violations.length > 0) {
    throw new Error(violations.join(' '));
  }
}
