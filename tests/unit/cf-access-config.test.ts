import { describe, expect, it } from '@jest/globals';
import {
  assertCfAccessConfigConsistency,
  cfAccessListAllows,
  getCfAccessConfigViolations,
  parseCfAccessClockTolerance,
  parseCfAccessList,
  resolveCfAccessJwksUrl
} from '../../src/config/cf-access.js';
import {
  authAudiences,
  authIssuersBase,
  expandLoopbackAliases,
  splitEnvList
} from '../../src/config/auth-issuer-audience.js';

/**
 * Startup-validation and derivation rules for the `cf_access_jwt` trust mode, plus the
 * issuer/audience helpers extracted from `src/config.ts`. Pinned against arbitrary env
 * records (like runtime-mode.test.ts) because the module-level constants in config.ts are
 * evaluated once per process from the ambient .env.
 */

const CF = 'cf_access_jwt';
const valid = { AUTH_MODE: CF, AUTH_ENABLED: 'true', AUTH_CF_TEAM_DOMAIN: 'https://t.cloudflareaccess.com', AUTH_CF_AUD: 'a'.repeat(64) };

describe('getCfAccessConfigViolations', () => {
  it('says nothing outside the cf mode', () => {
    expect(getCfAccessConfigViolations({})).toEqual([]);
    expect(getCfAccessConfigViolations({ AUTH_MODE: 'oidc_bearer' })).toEqual([]);
  });

  it('refuses cf mode with auth disabled or unset', () => {
    const { AUTH_ENABLED: _unused, ...rest } = valid;
    expect(getCfAccessConfigViolations(rest)).toHaveLength(1);
    expect(getCfAccessConfigViolations({ ...valid, AUTH_ENABLED: 'false' })[0]).toContain('AUTH_ENABLED=true');
  });

  it('refuses an empty team domain', () => {
    const violations = getCfAccessConfigViolations({ ...valid, AUTH_CF_TEAM_DOMAIN: '  ' });
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('AUTH_CF_TEAM_DOMAIN');
  });

  it('refuses a missing AUD', () => {
    const { AUTH_CF_AUD: _unused, ...rest } = valid;
    const violations = getCfAccessConfigViolations(rest);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain('AUTH_CF_AUD');
  });

  it('reports every problem at once', () => {
    expect(getCfAccessConfigViolations({ AUTH_MODE: CF })).toHaveLength(3);
  });

  it('never demands Keycloak variables in cf mode', () => {
    expect(getCfAccessConfigViolations(valid)).toEqual([]);
    expect(assertCfAccessConfigConsistency(valid)).toBeUndefined();
  });
});

describe('assertCfAccessConfigConsistency', () => {
  it('throws the joined violations for a contradictory cf profile', () => {
    expect(() => assertCfAccessConfigConsistency({ AUTH_MODE: CF, AUTH_ENABLED: 'true' })).toThrow(/requires non-empty AUTH_CF_TEAM_DOMAIN/);
    expect(() => assertCfAccessConfigConsistency({ AUTH_MODE: CF, AUTH_ENABLED: 'true', AUTH_CF_TEAM_DOMAIN: 'https://t.cloudflareaccess.com' })).toThrow(/requires non-empty AUTH_CF_AUD/);
  });
});

describe('cf list helpers', () => {
  it('parses comma lists trimming blanks and duplicates', () => {
    expect(parseCfAccessList(' a@x.pl ,, B@X.pl,a@x.pl ')).toEqual(['a@x.pl', 'B@X.pl']);
    expect(parseCfAccessList(undefined)).toEqual([]);
  });

  it('matches case-insensitively and ignores surrounding space', () => {
    const list = parseCfAccessList('Kuba@XPL.pl, svc-mcp');
    expect(cfAccessListAllows(list, 'kuba@xpl.pl')).toBe(true);
    expect(cfAccessListAllows(list, ' SVC-MCP ')).toBe(true);
    expect(cfAccessListAllows(list, 'other@xpl.pl')).toBe(false);
  });

  it('defaults the clock tolerance on garbage and accepts a non-negative int', () => {
    expect(parseCfAccessClockTolerance(undefined)).toBe(60);
    expect(parseCfAccessClockTolerance('')).toBe(60);
    expect(parseCfAccessClockTolerance('-5')).toBe(60);
    expect(parseCfAccessClockTolerance('nope')).toBe(60);
    expect(parseCfAccessClockTolerance('120')).toBe(120);
    expect(parseCfAccessClockTolerance('0')).toBe(0);
  });

  it('derives the JWKS URL from the team domain unless overridden', () => {
    expect(resolveCfAccessJwksUrl('https://t.cloudflareaccess.com/', '')).toBe('https://t.cloudflareaccess.com/cdn-cgi/access/certs');
    expect(resolveCfAccessJwksUrl('https://t.cloudflareaccess.com', ' https://jwks.example/kid ')).toBe('https://jwks.example/kid');
  });
});

describe('auth-issuer-audience derivation (extracted from config.ts)', () => {
  it('splits env lists on commas with blanks dropped', () => {
    expect(splitEnvList(' a , ,b ')).toEqual(['a', 'b']);
  });

  it('prefers explicit issuers, else derives from KEYCLOAK_URL/REALM', () => {
    expect(authIssuersBase('http://kc:8180', 'dev', ['https://other/realms/x'])).toEqual(['https://other/realms/x']);
    expect(authIssuersBase('http://kc:8180/', 'dev', [])).toEqual(['http://kc:8180/realms/dev']);
    expect(authIssuersBase('', 'dev', [])).toEqual([]);
  });

  it('adds the loopback alias both directions without duplicating', () => {
    expect(expandLoopbackAliases(['http://localhost:8180/r'])).toEqual(['http://localhost:8180/r', 'http://127.0.0.1:8180/r']);
    expect(expandLoopbackAliases(['http://127.0.0.1:8180/r'])).toEqual(['http://127.0.0.1:8180/r', 'http://localhost:8180/r']);
    expect(expandLoopbackAliases(['https://kc.example/r'])).toEqual(['https://kc.example/r']);
  });

  it('builds audiences: env wins as-is, else client ids; account appended for realm issuers', () => {
    expect(authAudiences({ fromEnv: ['api'], keycloakClientId: 'mcp', keycloakCliClientId: 'cli', issuersBase: ['https://kc/realms/d'] })).toEqual(['api', 'account']);
    expect(authAudiences({ fromEnv: [], keycloakClientId: 'mcp', keycloakCliClientId: 'cli', issuersBase: ['https://kc/realms/d'] })).toEqual(['mcp', 'cli', 'account']);
    expect(authAudiences({ fromEnv: [], keycloakClientId: 'mcp', keycloakCliClientId: 'mcp', issuersBase: ['https://kc'] })).toEqual(['mcp']);
  });
});
