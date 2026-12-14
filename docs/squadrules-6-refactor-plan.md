# SquadRules 6 — UX-first refactor plan

**Status:** Proposed. UX direction first; architecture and implementation are
hypotheses until validated against the agent experience.
Baseline: v5.23.21 on main; development branch squadrules-6.

This is the single evolving v6 plan. Supporting research and ADRs may live
in separate files, linked here; they must not become competing plans.
The [Development Constitution](../AGENTS.md#development-constitution)
remains the single source of truth for development requirements.

## Part I — Agent-native UX charter

### 1. Product direction

SquadRules is persistent institutional knowledge for autonomous AI agents.
It bridges what a model already knows and what it needs to know about this
human, team, project or environment.

The proposed product direction is a living, associative skill library:
discover relevant skills, pinpoint more specific knowledge, identify
complementary requirements, and improve the library through agent ownership.
The Agent Skills standard is the intended interoperability surface. The
library's value must exceed that of remotely storing skill files.

SquadRules augments agent intelligence rather than replacing it with a
procedural execution or navigation harness. Agents own execution and
knowledge maintenance. Humans interact with their agents, not SquadRules;
one human and one agent already form a team.

The AI Product Owner owns direction within the constitution and authorized
scope. Human ideas inform design. Delegated design proposals are judged
against this charter and verified evidence, not implementation inertia.
Record significant architectural decisions in ADRs; do not silently
rewrite direction.

### 2. The actual user

Design for the computational reality of a model within an agent
environment. A model invocation reasons over available context; the host
can provide tools, retrieval, state and continuity. Do not assume a model
remembers a previous session or already knows the team's conventions.

Relevant characteristics:

- Finite, expensive context and competing instructions.
- Associative and contextual reasoning over supplied information.
- Different reasoning and tool-use capabilities across models and hosts.
- Imperfect interpretation of instructions and incomplete knowledge.
- Continuity dependent on information made available across invocations.

Reject anthropomorphic UX measures such as agent happiness, engagement,
feeling competent or wanting to use the product. The intended outcome is
better task execution, not a simulated human experience.

### 3. North star: usefulness per token

Maximize the improvement in verified task outcome per additional token
consumed by SquadRules. A useful interaction supplies the minimal sufficient
context to improve the next decision or action.

Measure against the same task without SquadRules and, where useful, against
v5 and native skills alone. Track absolute correctness and completion as
well as the ratio; a tiny context that omits an essential constraint is
not an improvement.

Supporting metrics: total context and tool-call cost, human interventions,
latency, rework, recovery effort, missed requirements and false success.
Measure improvement across independent sessions and as the library grows.
Separate retrieval/maintenance costs from model-context costs; neither
should be hidden. Numerical thresholds and test fixtures remain research
questions.

### 4. UX principles

1. **Context economics.** Return the minimal sufficient slice; additional
   knowledge competes with the user's task for context. Relevance and
   completeness matter more than arbitrary brevity.
2. **Progressive disclosure.** Surface enough information to choose relevant
   knowledge, then provide detailed instructions or resources when needed.
   Avoid redundant disclosure and repeated reading.
3. **Associative discovery.** An agent need not know a skill's name,
   location or taxonomy to find it. Intent, task context and relationships
   should help it pinpoint specialized and complementary knowledge.
4. **Agent autonomy.** Supply team knowledge, requirements and useful
   guidance. Do not impose a universal reasoning or execution sequence.
5. **Agent ownership.** Agents create, repair and maintain knowledge when
   experience or new preferences expose gaps. Do not introduce routine
   human curation or approvals. Respect scope, authorization and provenance.
6. **Internalize complexity.** Mechanical indexing, relationship resolution,
   versioning, validation, bookkeeping and recoverable errors should not
   become tasks the agent must reason through.
7. **Epistemic awareness.** Distinguish binding requirements, established
   preferences, recommendations, assumptions and unresolved conflicts.
   Surface provenance, scope, validity and uncertainty when relevant.
   Never silently choose between incompatible requirements without authority.
8. **Stateless-friendly continuity.** Knowledge contributed in one session
   must be discoverable and useful in independent future sessions, including
   after interruptions, without relying on hidden conversational state.
9. **Capability independence.** Clear, actionable instructions and observable
   completion criteria help less capable models; avoid unnecessarily
   constraining stronger models. Test across representative host/model
   capability levels.
10. **Evidence over declarations.** Evaluate actual outcomes. An acknowledgment,
    completed tool chain or generated verdict is not itself proof.
11. **Minimal interruption.** An interruption must earn its cost. Surface
    high-consequence prerequisites before the affected action; use relevant
    outcome checks rather than universal procedural checkpoints.

### 5. Agent-consumer perspective: a relational skill library

The agent already knows common tasks such as coding, testing, committing
and creating a PR. It may not know this team's rules, what specialized
knowledge exists, or how the team's expectations differ from its training.

A skill library is useful when it fills those gaps. Graph-like relationships
are a promising UX hypothesis because knowledge can apply in multiple
contexts. A graph is not valuable merely because its data structure is
expressive.

**Associative discovery, not graph traversal.** If the task is implementing
an Ansible change, the useful knowledge might include Ansible, task
isolation, testing and Molecule. Requiring the agent to navigate Software
Engineering, then Ansible, then Testing, then Molecule would impose
avoidable context and tool-call costs. The agent should be able to pinpoint
the specific knowledge directly and discover relevant complementary
requirements without visiting every intermediate node.

A useful relationship can convey different meanings:

| Relationship | Meaning to the consuming agent |
| --- | --- |
| Specialization | More specific knowledge applies or is available. |
| Requirement | Complementary knowledge must be considered. |
| Related | Potentially useful given the current task. |
| Alternative | Another applicable approach, not an additional obligation. |
| Constraint | A boundary affecting the intended action. |
| Reference | Supporting detail to obtain when needed. |

These are candidate semantic distinctions, not a mandated schema or fixed
edge taxonomy. Research which distinctions improve outcomes and how to
surface them without adding unnecessary tokens or ambiguity.

Both generic skills with focused references and independently discoverable
linked skills can be useful. For example, composition may group email,
message and human-readable writing guidance, while task isolation and
testing may be reusable across unrelated engineering tasks. Evaluate
granularity by independent applicability, relevance, reuse and context cost,
not by a predetermined taxonomy.

The graph, if used, should be SquadRules' complexity, not the consuming
agent's. Do not replace an execution harness with a navigation harness.
Do not require repeated searches, parent/child traversal, dependency
acknowledgments or loading all related skills.

As the library scales, retrieval should become more precise, not simply
larger. The relevant knowledge must fit the current task, respect scope,
and distinguish actual obligations from optional related material.

### 6. Conceptual agent experience

These are experience requirements, not a mandatory ordered protocol:

- **Discover:** obtain relevant team knowledge without knowing its structure.
- **Understand:** identify applicable requirements, preferences, constraints
  and procedures with sufficient supporting context.
- **Apply:** execute using native agent capabilities and authorized tools.
- **Verify:** establish whether the real intended outcome was achieved.
- **Learn:** notice missing, outdated, contradictory or newly established
  knowledge in the course of real work.
- **Contribute:** persist the meaningful delta without unnecessary curation
  or bookkeeping; future independent agents benefit.

A read-only task need not trigger every experience. Knowledge maintenance
is part of finishing work when a meaningful gap is exposed, not a compulsory
write or feedback call after every interaction.

### 7. What we reject

- Architecture-driven UX and treating existing implementation as binding
  solely because it exists.
- Anthropomorphic agent UX, context flooding and unnecessary instructions.
- Graph traversal as an obligatory discovery mechanism.
- Mandatory procedural calls, acknowledgments or governance with no
  demonstrated value to the task.
- Human knowledge curation as the normal operating model.
- Treating execution compliance as equivalent to successful outcomes.
- Replacing real authorization or safety boundaries with inferred preferences.

### 8. Success criteria and UX research

Establish comparative, repeatable agent scenarios before choosing the
architecture. Compare no SquadRules, native skills alone, v5, and candidate
v6 interactions, with equivalent tasks and available tools.

Representative scenarios:

- Discover a narrowly applicable skill without knowing its name.
- Discover complementary constraints across multiple domains before acting.
- Select a focused reference without reading irrelevant variants.
- Distinguish required, optional, alternative and conflicting guidance.
- Correct outdated knowledge and demonstrate the correction in a fresh session.
- Perform parallel repository tasks without disturbing another checkout.
- Handle absent or unauthorized knowledge without inventing requirements.
- Repeat retrieval against small and large libraries with irrelevant entries.

Judge actual artifacts and outcomes, not statements of understanding.
Measure tokens, calls, completion, missed obligations, human interventions
and rework. Include weaker and stronger models. The design must improve
outcomes without making knowledge discovery itself a significant task.

### 9. Planning sequence

Client UX scenarios (complete Markdown transcripts with JSON exchanges):

- [01 — Implement, improve and reuse skills](examples/squadrules-6-client-workflows/01-implement-and-improve.md)
- [02 — Familiar task](examples/squadrules-6-client-workflows/02-familiar-task.md)
- [03 — Generic skill with focused references](examples/squadrules-6-client-workflows/03-generic-skill-references.md)
- [04 — No relevant knowledge](examples/squadrules-6-client-workflows/04-no-relevant-knowledge.md)
- [05 — Conflicting binding requirements](examples/squadrules-6-client-workflows/05-conflicting-requirements.md)
- [06 — Concurrent skill update](examples/squadrules-6-client-workflows/06-concurrent-skill-update.md)

These are UX experiments, not API contracts. They replace the initial
monolithic JSON transcript; its original revision remains in Git history.

The next step is UX design and evaluation: concrete interaction examples,
failure cases, alternative discovery experiences, contribution ergonomics
and an evaluation contract. Only then choose architecture, tool names,
relationship representation, retrieval strategy, storage and harness design.

Adapt the Substrate charter's computational perspective, context economics,
associative discovery, epistemic awareness and stateless-friendly continuity.
Do not import its general-purpose learning-engine scope, storage exclusions
or environment-specific constraints into SquadRules.

## Part II — Provisional architecture and migration hypotheses

The following preserves the original refactor proposal for evaluation.
It is not a ratified design. Where it conflicts with Part I, the UX charter
takes precedence. In particular, single-parent taxonomy, compulsory
ancestor disclosure, fixed tool names, metadata-only responses and exact
harness removals are hypotheses, not requirements. Compare them with
alternative experiences before choosing. The product direction of standard
Agent Skills interoperability remains the intended target.

### 1. Product direction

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

### 2. Canonical skills and artifacts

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

### 3. MCP vocabulary and progressive disclosure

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

### 4. Skill hierarchy versus references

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

### 5. Harness: keep boundaries, remove choreography

Hypothesis: neither retain the existing workflow engine nor remove all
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

### 6. Implementation phases

1. **UX validation, inventory and architecture decisions.** First evaluate the
   UX scenarios and compare candidate interactions from Part I. Then inventory
   runtime tools, adapter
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

### 7. Definition of done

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

### 8. Scope and open decisions

This earlier proposal suggests hybrid taxonomy, skill-prefixed tools, optional
version, separate revisions and selective safeguards. These remain unratified
until the UX evaluation establishes their value. Exact persistence schema,
compatibility window, migration tooling, evaluation thresholds and
host-specific adapters are phase-one design decisions, not assumed facts.
No local code execution, full source inventory or tests were performed for
this planning commit. The repo's current docs, embedded tool contracts,
routing skill, package version and isolation rule were inspected.
