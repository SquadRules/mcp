# Google Cloud Run deployment plan

Status: proposed; production deployment is blocked on persistent storage,
authentication validation and cloud bootstrap.

Tracking: [#379](https://github.com/SquadRules/mcp/issues/379).

## Goal

Provide an inexpensive, durable, authenticated remote MCP endpoint for all
authorized agents, independent of the home cluster. Preserve existing local
and Kubernetes deployments. No new Kubernetes platform.

Proposed public URL: `https://mcp.squadrules.com/mcp`.

## Current architecture and evidence

- This repository publishes a tested npm artifact via Release Please.
  Its workflow README explicitly excludes production image builds and
  downstream dispatch from the npm-only repository.
- [SquadRules/containers](https://github.com/SquadRules/containers) owns the
  Dependabot-pinned npm version, image build, smoke test, scan, SBOM,
  Docker Hub and Quay publication, and keyless cosign verification.
- The current container serves HTTP on port 3000, with auth disabled by
  default for zero-configuration local use. Its README reports a roughly
  110-second cold boot on an arm64 laptop; measure actual Cloud Run latency.
- HTTP mode already supports OIDC bearer tokens and session authentication.
  See `src/http/http-auth-middleware.ts` and `src/config/runtime-mode.ts`.
  The current OIDC flow is Keycloak-oriented.
- The local default persists knowledge in embedded LanceDB under
  `SQUADRULES_HOME`; Cloud Run local disk is ephemeral. The existing external
  Qdrant and key-value store configuration needs a compatibility assessment.
- Domain history identifies squadrules.com; historical records indicate
  Cloudflare became authoritative in December 2026. The old kairos-mcp
  Google Cloud project exists in prior records; squadrules-core was a proposed
  project ID, not a verified existing project. Confirm current ownership and
  configuration through authenticated cloud/DNS inventory before any change.

## Phase 1: application compatibility

- [ ] Verify server bind address and SERVER_PORT behavior. Initially
  configure Cloud Run container port 3000; support PORT if required without
  breaking existing deployments.
- [ ] Measure startup, RSS, CPU, graceful shutdown, request concurrency,
  Streamable HTTP lifecycle and client reconnect after instance replacement.
- [ ] Verify the currently published image actually corresponds to a
  supported MCP release and starts with the selected config.
- [ ] Configure startup probe against /health within Cloud Run limits.
- [ ] Prove durable knowledge, workflow state and identity mapping across
  instance replacement, revision deployment and rollback.
- [ ] Assess direct LanceDB object-store support with GCS as a potential
  low-cost option; validate actual Node SDK capabilities, commit semantics
  and every other persistent file. Do not equate this with mounting GCS FUSE.
- [ ] Compare managed Qdrant and Redis-compatible services, including
  minimum charges, network location, backup/restore and data retention.
  A single instance does not make ephemeral storage durable.
- [ ] Document a costed, tested storage choice in an ADR before deployment
  with real user data. If the recurring cost or cold start defeats the goal,
  reconsider Cloud Run instead of adding infrastructure indefinitely.

## Phase 2: authentication and domain

Separate deployment identity from client identity.

- [ ] CI: GitHub OIDC to Google Workload Identity Federation, scoped to
  SquadRules/containers, main and the deployment environment/workflow.
  Use short-lived credentials and a least-privilege deployment identity.
  Keep runtime identity separate.
- [ ] Agent clients: first assess the existing OIDC implementation against
  a managed authorization server supporting MCP OAuth discovery, PKCE,
  client registration/metadata and audience-bound access tokens.
  Do not assume Google login alone implements MCP authorization.
- [ ] Investigate whether existing Google OAuth configuration can be reused
  as an upstream identity provider. Verify issuer, audience, subject,
  email/group mapping and allowed-user policy; avoid accepting generic
  Google API access tokens as application credentials.
- [ ] Preserve existing authorization and tenant isolation. For clients
  without interactive OAuth, evaluate scoped machine credentials; avoid
  an unrestricted shared token or an anonymous server.
- [ ] Test OAuth metadata, 401 challenge, login, refresh, expiry, logout,
  and representative agent clients. Reject wrong issuer/audience,
  unauthorized identities and cross-space access.
- [ ] Cloud Run IAM alone is suitable for a private infrastructure smoke
  test, but do not assume arbitrary external MCP clients can mint its
  required ID tokens. If application OAuth is selected, public ingress
  must still enforce application-level auth on every protected route.
  Never deploy the default auth-disabled container to public ingress.
- [ ] Inventory existing GCP projects, OAuth clients and DNS configuration
  without exposing secrets; verify the current authoritative nameservers.
- [ ] Prefer europe-west1 for initial evaluation and direct custom domain
  mapping if its preview limitations are acceptable; use DNS-only records
  supplied by Cloud Run and Google-managed TLS. If unsuitable, evaluate
  alternative ingress and its fixed cost before adding a load balancer.
  Do not transfer DNS or change existing website records.
- [ ] Verify DNS, TLS, canonical OAuth resource URL and redirect URIs.
  Keep the default run.app hostname equally protected.

## Phase 3: CI/CD

Production deployment belongs downstream of the existing signed container
publication, not in the npm release workflow.

- [ ] Preserve MCP Integration, Security, CI gate and npm publication.
  Add application compatibility regression tests to existing CI as needed.
- [ ] In the containers repository, extend the existing image workflow with
  an opt-in deploy job after successful publish and signature verification,
  guarded to the canonical repository and main ref. Keep PRs credential-free.
- [ ] Expose the verified image digest as a publish job output; deploy by
  immutable digest rather than latest. Mirror to Artifact Registry if needed
  and verify the resulting image identity; avoid a separate build pipeline.
- [ ] Bootstrap deployment settings declaratively, preferably with existing
  infrastructure-as-code tooling rather than introducing a new framework.
  Separate one-time infrastructure provisioning from application releases.
- [ ] Use a protected deployment environment with explicit enablement,
  scoped WIF, runtime configuration and Secret Manager references.
  Missing required configuration fails closed when enabled; disabled
  deployment does not break public image publication.
- [ ] Deploy a candidate revision without production traffic, smoke test
  using authenticated requests, then promote traffic only on success.
  Keep previous revision available and document rollback. Verify storage
  schema compatibility before traffic switching or rollback.
- [ ] Run protocol initialize, tools/list and a safe representative tool
  invocation; test unauthorized access and state durability. Use synthetic
  test data only. Capture deployment revision, version and image digest.
- [ ] Add workflow validation and regression checks without requiring cloud
  credentials in PR CI. Extend operational monitoring for deployment failure.

## Proposed initial runtime settings

- Region: europe-west1, subject to data locality and service availability.
- Request-based billing, minimum instances zero; maximum one initially.
- Measure CPU and memory instead of assuming the smallest instance works.
- No indefinite SSE or background workloads without billing and lifecycle
  assessment. Apply request timeout and reconnect tests.
- Budget target: near zero for intermittent use, including databases,
  registry, secrets and logs; set budget alerts and registry cleanup.
  Alerts are not hard spending caps.

## Human-required bootstrap

| Action | Reason |
| --- | --- |
| Confirm GCP project and billing | Cloud inventory not available to planning agent |
| Authorize infrastructure provisioning and IAM | Existing permissions and org policy unverified |
| Authorize DNS and domain mapping | Ownership and current DNS records need verification |
| Configure or approve identity provider and allowed users | Existing OAuth setup and client compatibility unverified |

Automate all repeatable provisioning and deployment after authorization;
do not require human approval on every release unless mandated by policy.

## Release gates

Do not enable production deployment until persistence, OAuth authorization,
client interoperability, startup performance, cost and rollback are proven.
No cloud resources or DNS changes are implied by this planning commit.

## References

- [Cloud Run MCP hosting](https://docs.cloud.google.com/run/docs/host-mcp-servers)
- [Cloud Run custom domains](https://docs.cloud.google.com/run/docs/mapping-custom-domains)
- [Cloud Storage FUSE limitations](https://cloud.google.com/storage/docs/cloud-storage-fuse/overview)
- [Google GitHub Actions authentication](https://github.com/google-github-actions/auth)
