import { afterAll, describe, expect, it, jest } from '@jest/globals';
import { createHash } from 'node:crypto';

/**
 * `AUTH_CF_PERSONAL_SPACE_ID` — the cf_access_jwt personal-space override.
 * Two layers: the pure decision helper (`cfPersonalSpaceOverride`) and the real wiring through
 * `getSpaceContext`, loaded as a fresh module tree with env set BEFORE the first import so
 * `src/config.ts` resolves the constants itself (no config mocking — that would test the mock).
 */

const ISS = 'https://squadrules.cloudflareaccess.com';
const OVERRIDE = 'space:personal';

const MANAGED = [
  'AUTH_MODE',
  'AUTH_ENABLED',
  'AUTH_CF_TEAM_DOMAIN',
  'AUTH_CF_AUD',
  'AUTH_CF_PERSONAL_SPACE_ID',
  'TRANSPORT_TYPE',
  'QDRANT_URL',
  'KEYCLOAK_URL',
  'KEYCLOAK_REALM',
  'KEYCLOAK_CLIENT_ID',
  'AUTH_CALLBACK_BASE_URL',
  'SESSION_SECRET'
] as const;

/** Mirrors tests/mocks/uuid-stub.cjs — same derivation as tenant-context (used for the no-override case). */
function stubUuidV5(name: string, namespace: string): string {
  const hash = createHash('sha1').update(namespace + '\0' + name).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

const CF_USER_AUTH = {
  sub: 'ae10bea2-user',
  groups: [] as string[],
  realm: 'squadrules.cloudflareaccess.com',
  iss: ISS
};
const CF_SERVICE_AUTH = {
  sub: 'service:chatgpt-sync',
  groups: [] as string[],
  realm: 'squadrules.cloudflareaccess.com',
  iss: ISS
};

describe('cfPersonalSpaceOverride (pure)', () => {
  it('applies only in cf_access_jwt mode and trims the value', async () => {
    const { cfPersonalSpaceOverride } = await import('../../src/utils/tenant-context.js');
    expect(cfPersonalSpaceOverride('cf_access_jwt', ' space:personal ')).toBe('space:personal');
    expect(cfPersonalSpaceOverride('oidc_bearer', 'space:personal')).toBe('');
    expect(cfPersonalSpaceOverride('', 'space:personal')).toBe('');
    expect(cfPersonalSpaceOverride('cf_access_jwt', '')).toBe('');
    expect(cfPersonalSpaceOverride('cf_access_jwt', '   ')).toBe('');
  });
});

type TenantModule = typeof import('../../src/utils/tenant-context.js');
type SpaceParamModule = typeof import('../../src/utils/resolve-space-param.js');

interface Loaded {
  tenant: TenantModule;
  spaceParam: SpaceParamModule;
}

async function loadWith(env: Partial<Record<(typeof MANAGED)[number], string>>): Promise<Loaded> {
  const saved: Record<string, string | undefined> = {};
  for (const key of MANAGED) saved[key] = process.env[key];
  for (const key of MANAGED) delete process.env[key];
  Object.assign(process.env, {
    AUTH_ENABLED: 'true',
    TRANSPORT_TYPE: 'http',
    QDRANT_URL: '',
    AUTH_CF_TEAM_DOMAIN: ISS,
    AUTH_CF_AUD: 'test-aud',
    ...env
  });
  jest.resetModules();
  try {
    const tenant = (await import('../../src/utils/tenant-context.js')) as TenantModule;
    const spaceParam = (await import('../../src/utils/resolve-space-param.js')) as SpaceParamModule;
    return { tenant, spaceParam };
  } finally {
    // src/config.ts already captured its constants; restore the ambient env for later suites.
    for (const key of MANAGED) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

describe('AUTH_CF_PERSONAL_SPACE_ID wiring — user token', () => {
  let m: Loaded;

  afterAll(() => {
    jest.resetModules();
  });

  it('pins allowed/default/personal/name to the exact override and keeps group spaces derived', async () => {
    m = await loadWith({ AUTH_MODE: 'cf_access_jwt', AUTH_CF_PERSONAL_SPACE_ID: OVERRIDE });
    const ctx = m.tenant.getSpaceContext({ auth: { ...CF_USER_AUTH, groups: ['/shared/team'] } });
    expect(ctx.personalSpaceId).toBe(OVERRIDE);
    expect(ctx.defaultWriteSpaceId).toBe(OVERRIDE);
    expect(ctx.allowedSpaceIds[0]).toBe(OVERRIDE);
    expect(ctx.spaceNamesById?.[OVERRIDE]).toBe('Personal');
    expect(ctx.userId).toBe(CF_USER_AUTH.sub);
    const groups = ctx.allowedSpaceIds.filter((id) => id.startsWith('group:'));
    expect(groups).toHaveLength(1);
    expect(groups[0]).not.toBe(OVERRIDE);
    expect(ctx.spaceNamesById?.[groups[0]]).toBe('/shared/team');
  });

  it('getSearchSpaceIds still appends the Squadrules app space', async () => {
    m = await loadWith({ AUTH_MODE: 'cf_access_jwt', AUTH_CF_PERSONAL_SPACE_ID: OVERRIDE });
    const ctx = m.tenant.getSpaceContext({ auth: CF_USER_AUTH });
    expect(ctx.allowedSpaceIds).not.toContain('space:squadrules-app');
    m.tenant.runWithSpaceContext(ctx, () => {
      expect(m.tenant.getSearchSpaceIds()).toEqual([OVERRIDE, 'space:squadrules-app']);
    });
  });

  it('resolveSpaceParamForContext("personal") resolves to the override', async () => {
    m = await loadWith({ AUTH_MODE: 'cf_access_jwt', AUTH_CF_PERSONAL_SPACE_ID: OVERRIDE });
    const ctx = m.tenant.getSpaceContext({ auth: CF_USER_AUTH });
    const resolved = m.spaceParam.resolveSpaceParamForContext(ctx, 'personal');
    expect(resolved.ok).toBe(true);
    if (resolved.ok) expect(resolved.spaceId).toBe(OVERRIDE);
  });
});

describe('AUTH_CF_PERSONAL_SPACE_ID wiring — service token', () => {
  afterAll(() => {
    jest.resetModules();
  });

  it('maps `sub: service:<name>` to the same pinned personal space', async () => {
    const m = await loadWith({ AUTH_MODE: 'cf_access_jwt', AUTH_CF_PERSONAL_SPACE_ID: OVERRIDE });
    const ctx = m.tenant.getSpaceContext({ auth: CF_SERVICE_AUTH });
    expect(ctx.personalSpaceId).toBe(OVERRIDE);
    expect(ctx.defaultWriteSpaceId).toBe(OVERRIDE);
    expect(ctx.allowedSpaceIds).toEqual([OVERRIDE]);
    expect(ctx.userId).toBe('service:chatgpt-sync');
  });
});

describe('AUTH_CF_PERSONAL_SPACE_ID wiring — unset override keeps derived id', () => {
  afterAll(() => {
    jest.resetModules();
  });

  it('derives user:<realm-slug>:<uuidv5(iss+user+sub)> exactly as before', async () => {
    const m = await loadWith({ AUTH_MODE: 'cf_access_jwt' });
    const ctx = m.tenant.getSpaceContext({ auth: CF_USER_AUTH });
    const expected =
      'user:squadrules.cloudflareaccess.com:' +
      stubUuidV5(`${ISS}\nuser\n${CF_USER_AUTH.sub}`, '1b671a64-40d5-491e-99b0-da01ff1f3341');
    expect(ctx.personalSpaceId).toBe(expected);
    expect(ctx.defaultWriteSpaceId).toBe(expected);
    expect(ctx.allowedSpaceIds).toEqual([expected]);
  });
});

describe('AUTH_CF_PERSONAL_SPACE_ID wiring — ignored outside cf mode', () => {
  afterAll(() => {
    jest.resetModules();
  });

  it('oidc_bearer keeps per-subject derived spaces even when the override is set', async () => {
    const m = await loadWith({
      AUTH_MODE: 'oidc_bearer',
      AUTH_CF_PERSONAL_SPACE_ID: OVERRIDE,
      KEYCLOAK_URL: 'http://keycloak.local:8180',
      KEYCLOAK_REALM: 'squadrules-dev',
      KEYCLOAK_CLIENT_ID: 'squadrules-mcp',
      AUTH_CALLBACK_BASE_URL: 'http://origin.local:3300',
      SESSION_SECRET: 'test-session-secret'
    });
    const auth = {
      sub: 'ae10bea2-user',
      groups: [] as string[],
      realm: 'squadrules-dev',
      iss: 'http://keycloak.local:8180/realms/squadrules-dev'
    };
    const ctx = m.tenant.getSpaceContext({ auth });
    expect(ctx.personalSpaceId).not.toBe(OVERRIDE);
    expect(ctx.personalSpaceId.startsWith('user:squadrules-dev:')).toBe(true);
    expect(ctx.spaceNamesById?.[ctx.personalSpaceId]).toBe('Personal');
  });
});
