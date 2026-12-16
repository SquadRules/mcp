# SquadRules for ChatGPT

This directory contains the source manifests for the hosted SquadRules plugin.
Build the ZIP from the repository root. Packaging reuses the
[shared instructions](../../.agents/skills/squadrules/SKILL.md), their references
and the [project logo](../../logo/squadrules-mcp.svg). The completed ZIP needs
no local runtime. A Git branch alone does not install a plugin in ChatGPT.

## Build with OAuth

Use Node.js 24 or newer and the repository's locked dependencies.

```sh
npm ci
npm run build:chatgpt
node --test tests/scripts/chatgpt-plugin.test.mjs
```

Upload `artifacts/squadrules-chatgpt-oauth.zip` as the complete package.
The [builder](../../scripts/build-chatgpt-plugin.mjs) sends a credential-free MCP
`initialize` request and requires HTTP 401 with a Bearer challenge. It reads
the advertised metadata only from the configured MCP origin and rejects
redirects and login pages. It checks the resource URL, issuer, authorization
and token endpoints, PKCE S256 and registration endpoint before writing the ZIP.
The package requests OAuth with dynamic client registration (DCR). ChatGPT
registers its own client. No Codex session, client secret or service token is
bundled. Discovery checks do not register a client or confirm consent.

When updating an existing account plugin through a file overlay, remove the
old `.codex-plugin/plugin.json` and `.mcp.json` entries explicitly. Uploading an
archive that omits them may leave them in the previous release. Inspect the
saved server connection and the registered redirect URI before testing.

For offline review, `npm run build:chatgpt -- --offline` produces
`artifacts/squadrules-chatgpt-offline.zip`. It keeps the OAuth and DCR settings
but omits discovered endpoints. Keep this archive separate from release builds.

## Web and mobile

Check the plugin's details on the web. ChatGPT can mark imported MCP packages
**Desktop only** even for remote HTTPS servers. These plugins are unavailable
on mobile. A portable manifest alone cannot guarantee availability.

If SquadRules already has a hosted ChatGPT app, use its verified **app ID**
from the same workspace to build a package with a required app reference.

```sh
npm run build:chatgpt -- --app-id "$SQUADRULES_APP_ID"
```

This writes `artifacts/squadrules-chatgpt-app.zip`. It contains `.app.json`
and omits the direct MCP declaration. The hosted app owns its OAuth setup.
Use a complete replacement or remove the previous MCP files when applying
an overlay. A plugin ID cannot substitute for an app ID. The builder checks
the ID format only. It cannot verify the account's access or mobile support.

## Verify the installed version

1. In a fresh web chat with an unlinked account, select SquadRules and request
   **List my spaces**. Expect Connect during setup or first use. Check that the
   provider accepts the exact redirect URI shown by ChatGPT.
2. After consent, confirm a call to SquadRules `spaces` returns the signed-in
   account's space names and adapter counts. Repeat in a new chat. An existing
   valid connection can skip the sign-in prompt.
3. On mobile, check the same account and workspace. Find the plugin in the
   picker, invoke it and compare the result with the web session.
4. If tools are missing, check installation and MCP discovery separately.
   A missing tool cannot return a sign-in challenge. The server currently
   protects `/mcp` at the HTTP layer, including `tools/list`. Expect HTTP 401
   and a Bearer `WWW-Authenticate` challenge before authorization. This package
   uses connection-level OAuth. Tool-level sign-in requires additional server
   support.

See [OpenAI authentication](https://developers.openai.com/plugins/build/auth),
[plugin packaging](https://developers.openai.com/plugins/deploy/submission),
[desktop-only imports](https://learn.chatgpt.com/docs/enterprise/plugin-management#desktop-only-plugins)
and [supported clients](https://learn.chatgpt.com/docs/plugins).
