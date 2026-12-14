# SquadRules 6: Skills-first architecture

Status: proposed high-level plan; no implementation or release authorization.
Baseline: v5.23.21 on main; development branch squadrules-6.

## 1. Product direction

SquadRules owns durable, scoped team knowledge, discovery, distribution and
maintenance. The host agent owns task execution, planning, tool selection and
recovery. Retain autonomy, honest evidence, real authorization boundaries and
team-specific preferences; remove compulsory execution choreography.

This is a breaking v6 architecture change, not a cosmetic adapter rename.
The Agent Skills format is the public authoring and interchange contract.
Host support is a client capability, not a universal property of a model.

Sources:

- [Agent Skills specification](https://agentskills.io/specification)
- [Harnessing Claude's intelligence](https://claude.com/resources/articles/harnessing-claudes-intelligence)
- [Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses/)

The specification was inspected directly. The Anthropic article pages were
not retrievable in full; indexed excerpts informed the direction, not a claim
that every client can replace every safeguard.

## 2. Canonical skills and artifacts

Replace the adapter authoring contract (mandatory Activation Patterns,
Reward Signal and JSON contract fences) with an ordinary skill directory:

```text
compose/
  SKILL.md
  references/
    emails.md
    messages.md
    ai-instructions.md
    for-humans.md
  scripts/
  assets/
```

Only SKILL.md is required. Validate YAML frontmatter, name constraints
(including matching directory), description and relative references.
Use name and description as discovery inputs. Preserve optional license,
compatibility, metadata and experimental allowed-tools; allowed-tools is
never an authorization grant. Store optional version as a string under
metadata.version, not a new mandatory top-level field. Use a separate
immutable revision/digest for concurrency and cache invalidation.

Move executable artifacts to scripts/, documentation to references/, and
templates/static data to assets/. Preserve arbitrary additional files,
binary bytes, executable information and safe relative paths. No proprietary
headers, adapter layers, or proof fences in the public skill specification.
Keep checksums in an optional distribution manifest or transport metadata.
Support standard import/export without requiring a running SquadRules
server; an exported bundle works in an ordinary skills-capable host.
Internal storage can remain database-backed; the logical source of truth
is the skill's versioned file tree, not reconstructed workflow layers.

## 3. MCP vocabulary and progressive disclosure

The current embedded tool docs and routing skill define activate, forward,
reward, train, tune, export, delete and spaces. Replace execution semantics
with resource operations. Proposed names (final schemas are implementation
design, not part of Agent Skills):

| v5 | v6 | Responsibility |
| --- | --- | --- |
| activate | skill_search | Discover relevant skill metadata |
| forward (initial call) | skill_read | Read SKILL.md or a named relative file |
| forward (continuations) | Remove | No server-directed execution layers |
| train | skill_create | Create a complete validated skill bundle |
| tune | skill_update | Atomic revision-checked edits |
| export | skill_export | Portable tree/ZIP, selected skills or space |
| delete | skill_delete | Authorized deletion and dependency check |
| spaces | spaces | Preserve personal/group scope operations |
| reward | Remove required call | Optional outcome feedback only if justified |
| No dedicated equivalent | skill_list | Paginated catalog and hierarchy |
| No dedicated equivalent | skill_import | Validate and ingest standard bundles |

Use the same terminology for MCP schemas, resource URIs
(squadrules://skill/...), CLI, UI, logs, metrics, examples and docs.
The user-facing concept of activate becomes selecting/loading a skill:
discovery via skill_search, then skill_read. Do not retain both an
activation and a search API for the same purpose. A v5 activate alias may
exist only in a time-bounded compatibility surface with explicit semantics.

Example search result row:

```json
{
  "name": "compose",
  "description": "Compose emails, messages and instructions in the team's style.",
  "uri": "squadrules://skill/compose",
  "scope": "personal",
  "revision": "opaque-revision",
  "score": 0.91,
  "has_children": true
}
```

name and description are the only required Agent Skills metadata. URI, scope,
revision, rank and hierarchy hints are operational metadata, not frontmatter
requirements. Optional metadata.version can be exposed on request. Discovery
does not return bodies, artifact bytes, mandatory next_action, execution IDs,
nonces, contracts or materialization commands. Search can return multiple
skills or no match; the agent selects the relevant subset. Provide scoped
identities/resolution to avoid ambiguity when names collide across spaces;
do not infer authorization from a URI or a search match.

Catalog: lightweight paginated metadata for hosts that can preload it.
Search: semantic top-k for large remote catalogs, rather than injecting
everything into context. Read: full SKILL.md only after selection; fetch
references/scripts/assets when needed. For native hosts, sync or export
standard directories into their supported skill locations. The bootstrap
skill teaches discovery and maintenance without routing every trivial action
through compulsory MCP calls. If team policy is required but inaccessible,
report the limitation and stop affected operations, not unrelated work.
Preserve existing HTTP/stdio parity, byte-safe transfer and permission checks.

## 4. Skill hierarchy versus references

Use a hybrid model, with generic skills and focused references as the default.
Use a separate skill only when its trigger, context, dependencies, scope,
ownership or reuse justifies independent discovery and lifecycle.

Example logical catalog:

```text
software-engineering
  git
    task-isolation
    pull-request
  testing
compose
  (references: emails, messages, ai-instructions, for-humans)
```

A parent/child relation is taxonomy, not execution order or automatic
inheritance. A reference is a file in a skill, not an independently activated
skill. Use ordinary relative links in SKILL.md and a concise reference index.
Do not create a child skill for every heading, step or writing format.

Represent parent relationships in scoped catalog metadata, not mandatory
custom frontmatter. One canonical parent per skill, optional multiple
related-skill links for reuse, acyclic hierarchy, validated targets and
explicit rename/delete behavior. Cross-space links must respect access.
A portable package may carry optional catalog metadata; individual skills
must work without it. Keep skill directories flat for native host discovery;
the hierarchy is a logical catalog view.

When a skill is selected, show its ancestor chain to the root (metadata
only), and direct children with name, description and has_children. Use
on-demand subtree expansion with pagination for large trees; offer an
explicit all-descendants view for small trees or a requested export.
No automatic reading or execution of parent/child instructions. Search
ranking should consider descriptions and scope, and support direct matches
to a relevant child without walking from the root. Links to other skills
are resolved by the agent as needed, not mandatory forward contracts.
For portable exports, include necessary dependencies or declare them.

## 5. Harness: keep boundaries, remove choreography

Decision: neither retain the existing workflow engine nor remove all
safeguards. Remove mandatory forward/reward loops, layer state machines,
acknowledgments, universal critic gates, per-step nonces and forced
Context7/testing/PR micro-sequences. Do not remove the team's actual
requirements to test, protect branches, use project-specific tools or
deliver PRs. Express those outcomes in skills or repository rules.

Use three risk classes:

| Class | Default |
| --- | --- |
| Read-only knowledge and reversible low-risk work | No mandatory proof |
| Work with observable deliverables | Verify at completion with relevant tests, state or read-back |
| High-cost, unsafe or hard-to-reverse actions | Targeted precondition plus relevant final evidence |

Task isolation is the canonical retained early guard. The existing
.qoder/rules/task-isolation.md and scripts/agent-task-isolation.py already
define worktree ownership, remote base freshness and fail-closed checks.
Retain that repository-local constraint independently of skill availability;
reuse its mechanism, not a new generic engine. Before the first mutation,
establish a task-owned branch/worktree from the authorized remote base.
Check again before mutation/context switches where the existing policy
requires. Never reset/stash/clean another task's work to recover. Protect
main with GitHub rulesets, required PRs and CI where configured. For remote
GitHub-only edits, target a verified task-owned branch; no local checkout
is involved. A skill instruction alone is not enforcement: use actual host
hooks, repository guard scripts or remote policy where available.

Use final scripts for deterministic outcomes (tests, build, diff, PR state,
read-back). Use an independent phase critic only when judgment matters or
evidence shows it improves reliability. Supply criteria, actual artifacts,
bounded retries and an explicit pass/fail/unverified outcome. A report or
nonce is not independent proof of work. No compulsory reward/acknowledgment
for reading knowledge. Existing auth, RBAC, data validation, artifact
integrity, destructive-action permissions and audit requirements are not
obsolete harness and remain in force.

Ablation is the removal criterion: run representative tasks with and
without existing scaffolding, across host/model capability levels. Retain
only checks that materially prevent real failures or enforce policy.
Evaluate verified completion per cost, prompts/human interventions, MCP
calls, latency, recovery effort, isolation violations and false success.
Do not trade better average speed for main-checkout or permission violations.

## 6. Implementation phases

1. **Inventory and architecture decisions.** Inventory runtime tools, adapter
   parser/validator, layer engine, storage, artifact export, built-in adapters,
   UI/CLI, auth and test contracts. Baseline v5 behavior and choose representative
   evaluation tasks. Write proposed ADRs (one decision per file) and update
   docs/adr/README.md; supersede contradictory accepted decisions, never edit
   their bodies. Revisit ADRs 0009, 0010, 0017, 0024, 0026, 0028, 0029, 0033,
   0034 and the development constitution.
2. **Skill domain and migration.** Implement canonical file-tree model,
   standard validator, stable scoped identity, revision and import/export.
   Convert built-in and user/group adapters; classify contracts into useful
   guidance, executable checks, links or obsolete ceremony. Convert activation
   patterns to description and layer instructions to SKILL.md/references.
   Back up v5 data, map old identities, rewrite links/paths, preserve history
   and permissions, quarantine ambiguous conversions for review. Dry-run
   reports, idempotency, rollback and byte-integrity tests required.
3. **Discovery and taxonomy.** Implement metadata-only catalog/search,
   skill_read, hierarchy and references. Reuse semantic search and spaces.
   Test collisions, authorization, cycles, missing links and large catalogs.
4. **Lifecycle and clients.** Implement skill-oriented MCP names and update
   prompt, routing skill, built-ins, CLI/UI, docs and integrations. Keep
   autonomous creation/repair with validation, read-back and scoped authority.
   Test standard exported skills in multiple independent hosts and stdio/HTTP.
5. **Reduce harness.** Run ablation suite; replace required layer proofs with
   selected local preflight and final evidence. Remove obsolete runtime engine,
   state/trace/reward dependencies, schemas, UI and tests once migration no
   longer depends on them. Archive legacy audit/training data separately;
   do not silently discard or reinterpret old records.
6. **Cutover.** Rehearse migration and rollback on real-sized copies of
   supported stores. Keep an explicitly bounded v5 compatibility strategy
   (legacy read/export or separate v5 deployment, not two permanent engines).
   Audit charts/containers and external clients for breaking changes.
   Release v6 only after acceptance evidence; no release in this planning task.

## 7. Definition of done

- An ordinary valid skill with no SquadRules-specific metadata or execution
  contracts imports, is discoverable, can be updated and exports losslessly.
- A native skills host can use exported bundles without SquadRules MCP.
- Discovery is metadata-first; selection and resource access are on demand.
- Hierarchy navigation works without forced traversal; references are lazy.
- Existing skills, artifacts, scope, permissions and identities migrate
  predictably; backup and rollback are tested.
- No required forward/reward chain or generic execution state machine.
- Parallel agent work cannot be treated as isolated without actual ownership
  checks; protected-branch and authorization invariants remain.
- Representative tasks complete with verified outcomes and measured
  improvement over v5, or exceptions are justified by data.

## 8. Scope and open decisions

This plan chooses hybrid taxonomy, skill-prefixed tools, optional version,
separate revisions and selective safeguards. Exact persistence schema,
compatibility window, migration tooling, evaluation thresholds and
host-specific adapters are phase-one design decisions, not assumed facts.
No local code execution, full source inventory or tests were performed for
this planning commit. The repo's current docs, embedded tool contracts,
routing skill, package version and isolation rule were inspected.
