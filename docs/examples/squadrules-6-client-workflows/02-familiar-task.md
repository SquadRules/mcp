# 02 — A familiar task

**What:** Create a Git commit with team-specific conventions.

**Why:** The agent already knows Git. SquadRules should provide only local requirements, not generic training or an execution harness.

**User request:** Create a Git commit for my current task.

All requests, responses, skills and results below are illustrative UX fixtures,
not actual policy, execution evidence or finalized API schemas. Only request and
response blocks represent SquadRules calls; native agent actions are prose.

## 1. Discover

**Request**

```json
{
  "operation": "discover",
  "intent": "Create Git commit",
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
      "id": "project:commit",
      "name": "commit",
      "description": "Project-specific commit conventions.",
      "relation": "direct-match"
    },
    {
      "id": "project:task-isolation",
      "name": "task-isolation",
      "description": "Verify task isolation before committing.",
      "relation": "required-before-commit"
    }
  ]
}
```

Both the direct match and the cross-cutting isolation requirement are visible immediately.

## 2. Read applicable skills

**Request**

```json
{
  "operation": "read",
  "skills": [
    "project:commit",
    "project:task-isolation"
  ]
}
```

**Response**

```json
{
  "skills": [
    {
      "id": "project:commit",
      "revision": "r2",
      "path": "SKILL.md",
      "content": "---\nname: commit\ndescription: Project-specific commit conventions.\n---\n# Commit\nUse a conventional commit message and include only changes belonging to this task."
    },
    {
      "id": "project:task-isolation",
      "revision": "r4",
      "path": "SKILL.md",
      "content": "---\nname: task-isolation\ndescription: Isolate repository tasks before mutations.\n---\n# Task isolation\nBefore editing, run the repository's documented task-isolation helper and use only the verified task worktree. If the helper fails, stop mutations; never repair by resetting or stashing another checkout. Recheck before later mutations as required by repository policy."
    }
  ]
}
```

Read only missing or stale skill revisions; this example assumes a fresh context.

## 3. Verify isolation and commit

Inspect ownership, staged diff and repository state. If isolation is missing, stop mutation and recover without disturbing another checkout. Otherwise commit only authorized task changes using native Git.

Illustrative result: 

```json
{
  "isolation": "verified",
  "commit": "created",
  "diff": "task changes only"
}
```


No SquadRules call.

## 4. Finish

Report the actual commit and verification. No contribution is needed when the existing knowledge was correct, and no completion handshake is required.
