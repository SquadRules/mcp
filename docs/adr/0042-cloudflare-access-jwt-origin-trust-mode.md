# ADR 0042: Cloudflare Access JWT trust mode at the origin (`AUTH_MODE=cf_access_jwt`)

## Status

Accepted — decision taken 2026-12-25 for the homelab Cloudflare Access deployment task and
implemented in this change on branch `feat/cf-google-oauth-20261225` (base
`03ae384fe4ddbe18587699714c97cb5a5a028cf5`). Not yet on `main`: the change is awaiting merge, so
the record documents a decision that is implemented and unit-tested here rather than shipped.
Reconcile this Status line against `main` when the change lands.

## Context

`mcp.squadrules.com` sits behind a Cloudflare Tunnel with a Cloudflare Access application in front
of it, and Google as its identity provider. Until now the origin server only understood a Keycloak
shape: `AUTH_MODE=oidc_bearer` validated bearer JWTs against `AUTH_TRUSTED_ISSUERS`, but the JWKS
and userinfo URLs it consulted were built from Keycloak paths, and login redirect, callback,
dynamic client registration (DCR) and discovery documents all emitted Keycloak URLs. The header
Cloudflare actually adds to every authenticated request it forwards,
`Cf-Access-Jwt-Assertion`, was never read.

That left two working configurations and neither was right. With `AUTH_ENABLED=false` the origin
trusted the edge alone and served one shared tenant to whoever got through, so per-user isolation
was impossible. With `AUTH_ENABLED=true` in the Keycloak mode the origin demanded a second
authorization server that the deployment does not run. Live probes recorded in
`.local/research/cf-access-protocol.md` (2026-12-25, marked **[verified-live]** there) showed the
edge already shadows the discovery surface: `/.well-known/oauth-protected-resource` and the OAuth AS
metadata answer from Cloudflare, `/.well-known/openid-configuration` on the app returns 401 from the
edge, and DCR lives at `/cdn-cgi/access/oauth/registration`. Running an origin authorization server
beside Managed OAuth therefore produces two competing ASes for one hostname, which is the collision
that audit describes.

Two further facts constrain the design. The bearer token a Managed-OAuth client holds is opaque
(`oauth:` prefix) and resolved at the edge, so there is nothing for the origin to verify about it;
whether the raw `Authorization` header even survives the proxy is undocumented. And enabling any
authenticated mode re-keys tenancy: `src/utils/tenant-context.ts` derives the personal space as
`user:<realm>:<uuidv5(iss + "\nuser\n" + sub)>`, so data written while auth was disabled under
`space:personal` becomes invisible the moment per-identity spaces start.

## Decision

1. **The origin trusts exactly one artifact: the signed `Cf-Access-Jwt-Assertion` header.** New
   `AUTH_MODE=cf_access_jwt` selects it (`src/config/cf-access.ts` exports
   `CF_ACCESS_JWT_AUTH_MODE`; `src/http/cf-access-validate.ts` reads only that header). Raw
   `Authorization` content, session cookies, and `CF_Authorization` are never consulted for an auth
   decision in this mode (`src/http/http-auth-middleware.ts` branches before the session/bearer
   paths; `src/http/http-auth-cf-access.ts` is the branch).

2. **Validation is strict and fail-closed.** RS256 pinned (rejects `none` and HMAC/alg-confusion),
   exact issuer equal to `AUTH_CF_TEAM_DOMAIN`, exact audience equal to `AUTH_CF_AUD`, `exp`/`nbf`
   within `AUTH_CF_CLOCK_TOLERANCE_SEC` (default 60), and `type:"app"` required so browser-path
   `type:"meta"` state tokens can never authenticate. Keys come from jose's remote JWKS matched by
   `kid`, defaulting to `${AUTH_CF_TEAM_DOMAIN}/cdn-cgi/access/certs` with `AUTH_CF_JWKS_URL` as an
   override, so weekly-ish rotation needs no hand-rolled fetching. Optional allowlists
   (`AUTH_CF_ALLOWED_EMAILS`, `AUTH_CF_ALLOWED_SUBS`, `AUTH_CF_ALLOWED_SERVICE_NAMES`) are
   defense-in-depth over the edge policy. Failure is always 401 JSON plus an MCP-consistent
   `WWW-Authenticate` (`src/http/http-www-authenticate.ts`) — never a redirect.

3. **No origin authorization server, DCR, or login redirect in this mode.** Discovery answers a
   minimal self-consistent document naming the team domain (`src/http/http-well-known.ts`:
   `buildProtectedResourceMetadata`, `buildCfAccessAuthorizationServerMetadata`); DCR paths return
   clean 404 JSON without an upstream call (`src/http/http-client-registration-proxy.ts`); the
   browser login redirect is suppressed (`src/http/http-auth-oidc-redirect.ts`); `GET /auth/callback`
   returns 404 `not_found` because the code exchange is edge-owned, not the 503 that would advertise
   missing Keycloak env (`src/http/http-auth-callback.ts`); `/auth/logout` clears the local session
   and redirects to `/ui/` with no Keycloak RP-initiated logout.

4. **Keycloak env is not demanded in cf mode.** `src/config.ts` skips the
   `KEYCLOAK_URL/REALM/CLIENT_ID/AUTH_CALLBACK_BASE_URL/SESSION_SECRET` startup requirement when the
   mode is `cf_access_jwt` and enforces the cf required set instead (`AUTH_ENABLED=true`,
   `AUTH_CF_TEAM_DOMAIN`, `AUTH_CF_AUD`) via `assertCfAccessConfigConsistency`, so a misconfigured cf
   profile fails at boot rather than silently rejecting every token.

5. **Identity mapping is fixed.** User tokens carry their stable `sub` (email is carried for display
   and allowlisting but is never the identity key). Service tokens — documented shape `sub:""` plus
   `common_name` — map to the principal `service:<common_name>`, giving machine clients a stable,
   distinct tenant key. Both then flow through the existing `AuthPayload` → space derivation path, so
   group-space behaviour is unchanged.

6. **Optional `AUTH_CF_PERSONAL_SPACE_ID` pins the personal space.** When set in cf mode, that exact
   value becomes the personal space for every cf identity (users and service tokens) in
   `allowedSpaceIds`, `defaultWriteSpaceId`, `personalSpaceId`, and `spaceNamesById` (`'Personal'`);
   group spaces stay derived. Unset keeps today's derived id. Outside cf mode the variable is ignored
   even if set, so a Keycloak deployment cannot collapse users into one space by accident. The intent
   is single-user data continuity — set it to `space:personal` to keep memories written while
   `AUTH_ENABLED=false` readable after auth is enabled.

## Consequences

### Positive

- One authorization server per hostname: policies, IdP wiring, PKCE, DCR and refresh live at the
  edge; the origin holds only signature verification and tenant mapping.
- Per-user isolation becomes possible without operating Keycloak, and machine clients get first-class
  identities instead of sharing the operator's credentials.
- Existing data survives the switch to authenticated mode for the single-user deployment, via an
  explicit opt-in rather than a silent migration.
- Direct-to-origin probes still answer honestly (401 with `resource_metadata`, PRM naming the team
  domain) even though the edge normally shadows those paths.
- Fail-closed posture is preserved: an unverifiable assertion is unauthenticated, and a contradictory
  cf profile is a boot error.

### Negative

- Origin authentication depends entirely on the tunnel/edge being the only ingress: a request that
  reaches the origin directly with a validly-signed assertion for this app authenticates, so the
  deployment must stay tunnel-only. Signature verification covers forgery; network topology covers
  replay of a legitimately issued token inside its validity window.
- Group-based policies are unavailable with a consumer Google IdP, so `groups` stays empty for cf
  identities and group spaces only appear if a future IdP supplies them.
- The `AUTH_CF_PERSONAL_SPACE_ID` pin makes every authenticated identity share one personal space by
  design; correct for one human, wrong the moment a second user joins the same app.
- Opaque Managed-OAuth bearers mean the origin cannot introspect a session the edge minted; revoking
  access is an edge action.

### Neutral

- Keycloak remains fully supported: `AUTH_MODE=oidc_bearer` and the empty mode are untouched apart
  from the cf-mode guards around their startup requirement and route handlers.
- Nothing here changes storage, search, or tool behaviour; only how a request becomes an `AuthPayload`
  and which space id that payload resolves to.

## Evidence

- Code (this branch): `src/config/cf-access.ts` (pure helpers, violations report),
  `src/config/cf-access-env.ts` (resolved env), `src/config/auth-issuer-audience.ts` (issuer/audience
  derivation extracted for the max-lines budget), `src/http/cf-access-validate.ts`,
  `src/http/http-auth-cf-access.ts`, plus the cf branches in `src/config.ts`,
  `src/http/http-auth-middleware.ts`, `src/http/http-auth-callback.ts`,
  `src/http/http-auth-oidc-redirect.ts`, `src/http/http-client-registration-proxy.ts`,
  `src/http/http-well-known.ts`, `src/http/http-www-authenticate.ts`,
  `src/utils/tenant-context.ts`.
- Tests: `tests/unit/cf-access-config.test.ts`, `tests/unit/cf-access-validate.test.ts` (real RS256
  tokens against a local JWKS listener; alg-confusion, unknown-kid, `type:"meta"`, expiry and
  allowlist refusals), `tests/unit/cf-access-middleware.test.ts` (401/discovery contract),
  `tests/unit/cf-access-validator-wiring.test.ts` (production `enabled` wiring),
  `tests/unit/cf-access-personal-space.test.ts` (override), `tests/unit/cf-access-auth-routes.test.ts`
  (callback 404, logout redirect).
- Access JWT contract facts: `.local/research/cf-access-protocol.md` §1–§2 — issuer form, AUD tag, JWKS URL and
  cache headers, claim sets including the service-token variant, and edge shadowing of the discovery
  paths are recorded there as **[verified-doc]** or **[verified-live]** (live probes dated 2026-12-25;
  scratch under `/tmp/cfprobe-20261225b/`, not retained). Byte-level confirmation of the no-trailing-slash
  issuer was not obtained (needs an authenticated session), so the implementation matches the
  configured string exactly rather than normalizing variations.
- Audit that ruled out config-only: `.local/research/mcp-auth-audit.md`.

## Revisit condition

Reopen when more than one human or team uses the same Access application — the
`AUTH_CF_PERSONAL_SPACE_ID` pin must then be unset and the pre-existing `space:personal` data migrated
or deliberately orphaned. Reopen if Cloudflare documents raw `Authorization` passthrough or ships
verifiable origin-facing bearer tokens, which would let the origin identify a session rather than a
request. Reopen if a multi-IdP topology arrives that the edge cannot front, or if the Access JWT claim
shape changes (`type`, `common_name`, empty `sub`) — the identity branch in
`src/http/cf-access-validate.ts` is written against the documented shapes and would need a new record,
not a silent edit. Track through the homelab deployment notes; do not rewrite this record.

## Related

- [ADR 0021](0021-embedding-provider-auto-resolution-and-store-width-binding.md) — the refuse-over-migrate
  posture for store-wide key changes that this record mirrors by making the space re-key an explicit
  opt-in.
- `.local/research/cf-access-protocol.md`, `.local/research/mcp-auth-audit.md` — research inputs (task
  scratch, not repo documentation).
- `CONTRIBUTING.md` and the Keycloak setup material the auth error strings point at — the
  alternative topology where the origin does own an authorization server.
