# 03 — Generic skill with focused references

**What:** Compose an appointment request using only the applicable writing guidance.

**Why:** Test whether a generic skill with references can pinpoint specific guidance without loading unrelated variants.

**User request:** Draft a concise email requesting an appointment.

All requests, responses, skills and results below are illustrative UX fixtures,
not actual policy, execution evidence or finalized API schemas. Only request and
response blocks represent SquadRules calls; native agent actions are prose.

## 1. Discover

**Request**

```json
{
  "operation": "discover",
  "intent": "Draft concise email requesting an appointment",
  "context": {
    "scope": "personal"
  }
}
```

**Response**

```json
{
  "applicable": [
    {
      "id": "personal:compose",
      "name": "compose",
      "description": "Compose human-readable communications in the user's style.",
      "relation": "direct-match",
      "suggested_reference": {
        "path": "references/emails.md",
        "description": "Actionable email structure, tone and brevity."
      }
    }
  ]
}
```

The reference is suggested directly; I need not inspect all composition variants.

## 2. Read skill and reference together

**Request**

```json
{
  "operation": "read",
  "resources": [
    {
      "skill": "personal:compose",
      "path": "SKILL.md"
    },
    {
      "skill": "personal:compose",
      "path": "references/emails.md"
    }
  ]
}
```

**Response**

```json
{
  "resources": [
    {
      "id": "personal:compose",
      "revision": "r3",
      "path": "SKILL.md",
      "content": "---\nname: compose\ndescription: Compose human-readable communications in the user's style.\n---\n# Compose\nPut the purpose and requested action first. Use clear, concise language. For emails, see [emails](references/emails.md)."
    },
    {
      "id": "personal:compose",
      "revision": "r3",
      "path": "references/emails.md",
      "content": "# Emails\nUse a clear subject, explain the reason briefly, specify the requested action, and avoid unnecessary detail."
    }
  ]
}
```

One illustrative batch provides the applicable instructions. The batch shape is a UX hypothesis, not a fixed schema.

## 3. Draft the email

Write the requested email using the relevant guidance. No sending is implied.

Illustrative result: 

```json
{
  "draft": {
    "subject": "Appointment request",
    "body": "Hello,\n\nI would like to arrange an appointment. Could you please let me know your next available dates?\n\nThank you."
  }
}
```


No SquadRules call.

## 4. Finish

Return the draft to the human. Do not fetch message or AI-instruction references and do not write a redundant skill update.
