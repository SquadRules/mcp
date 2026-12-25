/**
 * Derivation of the Bearer issuer/audience allowlists from raw env strings, kept out of
 * `../config.ts` for its max-lines budget. Pure functions over already-read values so
 * they are unit-testable without re-evaluating module-level config constants.
 */

export function splitEnvList(raw: string): string[] {
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

/** Trusted issuers: env list, else KEYCLOAK_URL/REALM when both set. */
export function authIssuersBase(keycloakUrl: string, keycloakRealm: string, fromEnv: readonly string[]): string[] {
  if (fromEnv.length > 0) return [...fromEnv];
  return keycloakUrl && keycloakRealm ? [`${keycloakUrl.replace(/\/$/, '')}/realms/${keycloakRealm}`] : [];
}

/** Loopback alias (localhost <-> 127.0.0.1) so tokens match either host form. */
export function expandLoopbackAliases(issuers: readonly string[]): string[] {
  const expanded: string[] = [];
  for (const iss of issuers) {
    expanded.push(iss);
    if (iss.includes('localhost')) {
      const other = iss.replace(/localhost/g, '127.0.0.1');
      if (!expanded.includes(other)) expanded.push(other);
    } else if (iss.includes('127.0.0.1')) {
      const other = iss.replace(/127\.0\.0\.1/g, 'localhost');
      if (!expanded.includes(other)) expanded.push(other);
    }
  }
  return expanded;
}

/**
 * Audiences: explicit env wins as-is (no magic injection); otherwise server + CLI client
 * IDs; `account` appended for Keycloak-realm issuers whose access tokens carry it.
 */
export function authAudiences(opts: {
  fromEnv: readonly string[];
  keycloakClientId: string;
  keycloakCliClientId: string;
  issuersBase: readonly string[];
}): string[] {
  const base = opts.fromEnv.length > 0 ? [...opts.fromEnv] : [];
  if (opts.fromEnv.length === 0) {
    if (opts.keycloakClientId) base.push(opts.keycloakClientId);
    if (opts.keycloakCliClientId && opts.keycloakCliClientId !== opts.keycloakClientId) {
      base.push(opts.keycloakCliClientId);
    }
  }
  const hasKeycloakRealm = opts.issuersBase.some((u) => u.includes('/realms/'));
  return hasKeycloakRealm && !base.includes('account') ? [...base, 'account'] : base;
}
