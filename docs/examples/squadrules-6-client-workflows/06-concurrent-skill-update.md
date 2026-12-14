# 06 — Concurrent skill update

**What:** Recover when another agent updates the skill after it was read.

**Why:** Preserve other agents' work without forcing the client to manage locks or blindly retry writes.

**User request:** Clarify the Ansible fixture preparation instruction.

All requests, responses, skills and results below are illustrative UX fixtures,
not actual policy, execution evidence or finalized API schemas. Only request and
response blocks represent SquadRules calls; native agent actions are prose.

## 1. Discover and identify existing skill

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
      "description": "Verify Ansible role changes.",
      "relation": "direct-match"
    }
  ]
}
```

Identify the existing skill; do not create a duplicate.

## 2. Read the original revision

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
      "revision": "r3",
      "path": "SKILL.md",
      "content": "---\nname: ansible-testing\ndescription: Verify Ansible changes before delivery.\n---\n# Verification\nRun molecule test for the changed role. Record actual test output. If verification cannot run, report that limitation."
    }
  ]
}
```

The client receives revision r3.

## 3. Observe the gap

Repository verification shows that the wrapper prepares fixtures. Another agent independently corrects the same skill before the first client contributes.

No SquadRules call.

## 4. Attempt a scoped update

**Request**

```json
{
  "operation": "contribute",
  "skill": "project:ansible-testing",
  "base_revision": "r3",
  "change": "Clarify the fixture preparation step."
}
```

**Response**

```json
{
  "status": "revision-conflict",
  "current_revision": "r4",
  "summary": "Verification instructions changed since the skill was read."
}
```

The server detects the stale revision rather than silently replacing current knowledge.

## 5. Read the current revision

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

The intended clarification is already present. No second update is necessary.

## 6. Finish

No additional write is needed for this fixture. If a distinct, evidence-supported gap remained, submit only that delta against r4. Never overwrite another agent's update blindly. No reward call.
