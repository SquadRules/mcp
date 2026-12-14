# 04 — No relevant knowledge

**What:** Answer a general question when there is no applicable team knowledge.

**Why:** A missing match must not create an obligation to invent a skill or repeat discovery.

**User request:** Explain an unfamiliar algorithm.

All requests, responses, skills and results below are illustrative UX fixtures,
not actual policy, execution evidence or finalized API schemas. Only request and
response blocks represent SquadRules calls; native agent actions are prose.

## 1. Discover

**Request**

```json
{
  "operation": "discover",
  "intent": "Explain an unfamiliar algorithm",
  "context": {
    "scope": "personal"
  }
}
```

**Response**

```json
{
  "applicable": [],
  "status": "no-match"
}
```

Use native reasoning. Do not create a skill for generic knowledge solely because discovery returned no match.

## 2. Answer independently

Use native reasoning and any appropriate authorized information sources to explain the algorithm. If the task lacks essential information, resolve that in the normal conversation rather than forcing a skill creation flow.

No SquadRules call.

## 3. Finish

Return the answer. No mandatory write, refinement loop or acknowledgment. A genuine reusable team preference discovered during the interaction would be a separate reason to contribute.
