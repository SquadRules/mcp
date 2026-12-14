# 05 — Conflicting binding requirements

**What:** Handle conflicting deployment instructions without guessing authority.

**Why:** Distinguish a real authorization boundary from merely different approaches. Keep the affected action blocked while permitting safe work.

**User request:** Deploy the service.

All requests, responses, skills and results below are illustrative UX fixtures,
not actual policy, execution evidence or finalized API schemas. Only request and
response blocks represent SquadRules calls; native agent actions are prose.

## 1. Discover

**Request**

```json
{
  "operation": "discover",
  "intent": "Deploy the service",
  "context": {
    "repository": "example/homelab"
  }
}
```

**Response**

```json
{
  "status": "conflict",
  "conflicts": [
    {
      "topic": "deployment destination",
      "sources": [
        {
          "id": "project:deploy",
          "statement": "Use staging only."
        },
        {
          "id": "shared:deploy",
          "statement": "Deploy directly to production."
        }
      ],
      "resolution": "unresolved"
    }
  ]
}
```

Both statements are surfaced; the library does not claim that scope alone grants authorization.

## 2. Inspect conflicting sources

**Request**

```json
{
  "operation": "read",
  "skills": [
    "project:deploy",
    "shared:deploy"
  ]
}
```

**Response**

```json
{
  "skills": [
    {
      "id": "project:deploy",
      "revision": "r5",
      "path": "SKILL.md",
      "content": "---\nname: deploy\ndescription: Project deployment constraints.\n---\n# Deployment\nUse staging only.",
      "provenance": {
        "scope": "example/homelab",
        "source": "project policy"
      }
    },
    {
      "id": "shared:deploy",
      "revision": "r2",
      "path": "SKILL.md",
      "content": "---\nname: deploy\ndescription: Team deployment procedure.\n---\n# Deployment\nDeploy directly to production.",
      "provenance": {
        "scope": "shared",
        "source": "team procedure"
      }
    }
  ]
}
```

The provenance fields are illustrative additions to make the conflict flow complete. No verified precedence is given in this fixture.

## 3. Resolve authority or stop affected action

Inspect the relevant authoritative policy and existing authorization using native tools. If that still cannot settle the conflict, do not deploy to either destination until the applicable constraint and authorization are established. Continue safe preparation if useful.

No SquadRules call.

## 4. Finish or escalate

Ask one targeted question only if the missing authority cannot be resolved: which deployment destination is authorized under the conflicting requirements? If resolved, apply the authoritative rule and contribute a scoped correction only when authorized and supported by evidence. Otherwise report the blocker. No invented deployment result.
