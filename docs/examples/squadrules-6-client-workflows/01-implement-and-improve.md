# 01 — Discover, execute, improve and reuse skills

**What:** Implement an Ansible role with project-specific guidance, then repair outdated testing instructions.

**Why:** This tests graph-aware discovery across engineering domains, selective reading, independent execution, and knowledge transfer across sessions.

**User request:** Add an Ansible role to deploy a Samba container and verify it.

All requests, responses, skills and results below are illustrative UX fixtures,
not actual policy, execution evidence or finalized API schemas. Only request and
response blocks represent SquadRules calls; native agent actions are prose.

## 1. Discover applicable skills

**Request**

```json
{
  "operation": "discover",
  "intent": "Implement and test Ansible role for Samba container",
  "context": {
    "repository": "example/homelab"
  }
}
```

**Response**

```json
{
  "applicable": [
    {
      "id": "project:task-isolation",
      "name": "task-isolation",
      "description": "Create and verify a task-owned worktree before repository mutations.",
      "relation": "required-before-edit",
      "instruction": "Before the first mutation, establish an isolated worktree from the authorized remote base. Read this skill for the exact command."
    },
    {
      "id": "project:ansible-role",
      "name": "ansible-role",
      "description": "Implement roles using this repository's layout, variable naming and secrets conventions.",
      "relation": "direct-match"
    },
    {
      "id": "project:ansible-testing",
      "name": "ansible-testing",
      "description": "Run the repository-specific Ansible verification procedure.",
      "relation": "required-for-completion"
    },
    {
      "id": "project:pull-request",
      "name": "pull-request",
      "description": "Deliver repository changes through the team's pull-request conventions.",
      "relation": "required-for-delivery"
    }
  ],
  "related": [
    {
      "id": "shared:docker-compose",
      "name": "docker-compose",
      "description": "Container composition and deployment patterns.",
      "relation": "complementary"
    },
    {
      "id": "shared:software-engineering",
      "name": "software-engineering",
      "description": "General engineering practices.",
      "relation": "broader"
    }
  ]
}
```

I have direct, specialized matches and cross-domain requirements in one response. I do not need to navigate parents or discover Git and testing separately. I already know general engineering and do not load it. The early isolation constraint is visible before I edit.

Compact name/description-based discovery with directly applicable dependencies and timing hints. Return no unrelated branches, full bodies or transitive graph dump.

## 2. Read selected skills together

**Request**

```json
{
  "operation": "read",
  "skills": [
    "project:task-isolation",
    "project:ansible-role",
    "project:ansible-testing",
    "project:pull-request"
  ]
}
```

**Response**

```json
{
  "skills": [
    {
      "id": "project:task-isolation",
      "revision": "r4",
      "path": "SKILL.md",
      "content": "---\nname: task-isolation\ndescription: Isolate repository tasks before mutations.\n---\n# Task isolation\nBefore editing, run the repository's documented task-isolation helper and use only the verified task worktree. If the helper fails, stop mutations; never repair by resetting or stashing another checkout. Recheck before later mutations as required by repository policy."
    },
    {
      "id": "project:ansible-role",
      "revision": "r8",
      "path": "SKILL.md",
      "content": "---\nname: ansible-role\ndescription: Implement project-specific Ansible roles.\n---\n# Ansible roles\nFollow existing role structure. Use role-prefixed variables and the repository's vault for secrets. For container-backed roles, read [containers](references/containers.md).",
      "references": [
        {
          "path": "references/containers.md",
          "description": "Compose templates, container networking and deployment conventions."
        }
      ]
    },
    {
      "id": "project:ansible-testing",
      "revision": "r3",
      "path": "SKILL.md",
      "content": "---\nname: ansible-testing\ndescription: Verify Ansible changes before delivery.\n---\n# Verification\nRun molecule test for the changed role. Record actual test output. If verification cannot run, report that limitation."
    },
    {
      "id": "project:pull-request",
      "revision": "r2",
      "path": "SKILL.md",
      "content": "---\nname: pull-request\ndescription: Deliver changes using the project PR convention.\n---\n# Delivery\nPush the isolated branch. Create a PR against the authorized base with a conventional title and a concise summary of changes, actual verification and blockers."
    }
  ]
}
```

I read the selected full SKILL.md files in one exchange rather than several rounds. The instructions are ordinary skills, not mandatory workflow layers. I can now establish isolation and inspect the repository.

## 3. Establish task isolation

Use the native shell and Git tools to inspect the repository, establish the task worktree and verify ownership before the first edit. No SquadRules continuation call.

Illustrative result: WORKTREE_ISOLATION_OK

No SquadRules call.

## 4. Read the relevant container reference

**Request**

```json
{
  "operation": "read",
  "skill": "project:ansible-role",
  "path": "references/containers.md"
}
```

**Response**

```json
{
  "id": "project:ansible-role",
  "revision": "r8",
  "path": "references/containers.md",
  "content": "# Container-backed roles\nKeep compose.yml as a role template. Use the existing compose deployment pattern. Pass secrets through the existing vault-backed configuration; do not embed secret values."
}
```

I load only the file relevant to this task. I do not need references for other Ansible patterns.

## 5. Implement and identify outdated knowledge

Implement the role using native tools. Inspect the repository's Makefile and CI before testing.

Illustrative result: The repository's Makefile and CI use make verify-role ROLE=samba, which prepares fixtures before invoking Molecule. A direct molecule test fails because the fixtures are missing.

No SquadRules call.

## 6. Verify and deliver

Follow verified repository evidence. Run make verify-role ROLE=samba, inspect the actual result, and complete authorized delivery using native Git and GitHub tools.

Illustrative result: 

```json
{
  "verification": "passed",
  "command": "make verify-role ROLE=samba",
  "exit_code": 0,
  "delivery": "PR created"
}
```


No SquadRules call.

## 7. Contribute a targeted skill correction

**Request**

```json
{
  "operation": "contribute",
  "skill": "project:ansible-testing",
  "base_revision": "r3",
  "change": "Replace the direct molecule test instruction with the repository's make verify-role ROLE=<role> entry point; it prepares required fixtures. Preserve the existing requirement to report actual verification and blockers.",
  "evidence": {
    "kind": "repository-observation",
    "references": [
      "Makefile",
      "CI workflow"
    ],
    "observations": [
      "Direct molecule test failed because fixtures were missing.",
      "make verify-role ROLE=samba completed with exit code 0."
    ],
    "scope": "example/homelab"
  }
}
```

**Response**

```json
{
  "status": "updated",
  "id": "project:ansible-testing",
  "revision": "r4",
  "summary": "Updated the project-specific verification entry point; other guidance unchanged.",
  "content": "---\nname: ansible-testing\ndescription: Verify Ansible changes before delivery.\n---\n# Verification\nRun make verify-role ROLE=<role> for the changed role; this prepares the required fixtures and invokes the tests. Record actual test output. If verification cannot run, report that limitation."
}
```

I maintain the skill because execution revealed a concrete gap, not because every run requires feedback. I provide a scoped delta and evidence. The response lets me check what actually changed without another compulsory acknowledgment.

## 8. Report the real outcome

Report the verified task outcome and any unresolved limitations to the human. No reward, completion handshake or proof submission is required by SquadRules.

No SquadRules call.

## 9. Fresh session: rediscover corrected guidance

**Request**

```json
{
  "operation": "discover",
  "intent": "Verify Ansible role changes",
  "context": {
    "repository": "example/homelab"
  }
}
```

**Response**

```json
{
  "applicable": [
    {
      "id": "project:ansible-testing",
      "name": "ansible-testing",
      "description": "Verify changed roles using the repository-specific make verify-role entry point.",
      "relation": "direct-match"
    }
  ]
}
```

An independent agent begins with no previous conversation.

## 10. Fresh session: load corrected skill

**Request**

```json
{
  "operation": "read",
  "skills": [
    "project:ansible-testing"
  ]
}
```

**Response**

```json
{
  "skills": [
    {
      "id": "project:ansible-testing",
      "revision": "r4",
      "path": "SKILL.md",
      "content": "---\nname: ansible-testing\ndescription: Verify Ansible changes before delivery.\n---\n# Verification\nRun make verify-role ROLE=<role> for the changed role; this prepares the required fixtures and invokes the tests. Record actual test output. If verification cannot run, report that limitation."
    }
  ]
}
```

A fresh agent knows the correct entry point without the previous conversation or failed test attempt.

## UX alternatives to evaluate

- Compare metadata-first discovery plus batch read against returning a short applicable instruction slice directly. Prefer fewer calls where it improves usefulness per token without hiding provenance or required constraints.
- Compare graph-aware retrieval against ordinary semantic search and a tree. The consuming agent should not traverse the graph manually.
- Compare generic skills with references against separate discoverable skills; measure missed specialization, context size and reuse.
- Compare whole-file update, concise delta and automatic merge with read-back. Preserve agent ownership, explicit authority and revision safety.
- Measure actual completion, context tokens, calls, latency, interventions and missed requirements across models and library sizes. The transcript is a candidate UX, not measured evidence.
