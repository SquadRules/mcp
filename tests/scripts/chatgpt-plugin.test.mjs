import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { archiveBytes, packageFiles } from '../../scripts/build-chatgpt-plugin.mjs';

const origin = 'https://mcp.squadrules.com';
const issuer = 'https://login.example.org/realms/squadrules';
const endpoints = {
  authorization_endpoint: issuer + '/protocol/openid-connect/auth',
  token_endpoint: issuer + '/protocol/openid-connect/token'
};

const metadataUrl = origin + '/.well-known/oauth-protected-resource/mcp';
const challenge = (url) => new Response(null, {
  status: 401, headers: { 'WWW-Authenticate': 'Bearer realm="mcp", resource_metadata="' + url + '"' }
});

function discovery(overrides = {}) {
  const documents = new Map([
    [metadataUrl, {
      resource: origin + '/mcp', authorization_servers: [issuer], ...endpoints
    }],
    [origin + '/.well-known/openid-configuration', {
      issuer, ...endpoints, code_challenge_methods_supported: ['S256'],
      registration_endpoint: origin + '/.well-known/clients-registrations/openid-connect',
      ...overrides
    }]
  ]);
  return async (url, options) => {
    if (url === origin + '/mcp') {
      assert.equal(options.redirect, 'manual');
      assert.equal(options.method, 'POST');
      assert.equal(JSON.parse(options.body).method, 'initialize');
      assert(!new Headers(options.headers).has('authorization'));
      return challenge(metadataUrl);
    }
    assert.equal(options.redirect, 'error');
    assert.deepEqual(options.headers, { Accept: 'application/json' });
    assert(documents.has(url), 'Unexpected network request');
    return Response.json(documents.get(url));
  };
}

test('ChatGPT ZIP is reproducible and includes the shared skill, references and logo', async (t) => {
  const files = await packageFiles({ request: discovery() });
  const dir = await mkdtemp(join(tmpdir(), 'squadrules-plugin-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const path = join(dir, 'plugin.zip');
  const bytes = await archiveBytes(files);
  assert.deepEqual(bytes, await archiveBytes(await packageFiles({ request: discovery() })));
  await writeFile(path, bytes);
  const unzip = (...args) => execFileSync('unzip', args, { encoding: 'utf8' });
  assert.deepEqual(unzip('-Z1', path).trim().split('\n'), [...files.keys()]);
  for (const [name, content] of files) assert.equal(unzip('-p', path, name), content);
  const manifest = JSON.parse(files.get('plugin.json'));
  assert.equal(manifest.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  assert.equal(manifest.name, 'squadrules');
  const ui = manifest.extensions['com.openai'].interface;
  assert(ui.shortDescription.length <= 30);
  assert.match(ui.defaultPrompt, /spaces/);
  for (const icon of [ui.logo, ui.composerIcon]) assert(files.has(icon.slice(2)));
  const skill = files.get('skills/squadrules/SKILL.md');
  assert.equal(skill, await readFile(new URL('../../.agents/skills/squadrules/SKILL.md', import.meta.url), 'utf8'));
  for (const [, ref] of skill.matchAll(/\]\((references\/[^)]+)\)/g)) assert(files.has('skills/squadrules/' + ref.split('#')[0]), ref);
  assert.equal(files.size, 8);
  assert(!files.has('.app.json'));
  const mcp = JSON.parse(files.get('mcp.json'));
  assert.equal(mcp.$schema, 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json');
  assert.deepEqual(mcp.mcpServers.squadrules.extensions['com.openai'].auth, {
    type: 'oauth', client: { mode: 'dcr' },
    authorizationUrl: endpoints.authorization_endpoint, tokenUrl: endpoints.token_endpoint
  });
});

test('refuse broken discovery instead of silently publishing an incomplete connection', async () => {
  for (const invalid of [
    { issuer: 'https://other.example.org' }, { registration_endpoint: undefined },
    { token_endpoint: 'http://login.example.org/token' }, { code_challenge_methods_supported: ['plain'] },
    { authorization_endpoint: issuer + '/different' }, { token_endpoint: 'https://other.example.org/token' }
  ]) await assert.rejects(packageFiles({ request: discovery(invalid) }));
});

test('reject redirects, HTML login pages and invalid Bearer challenges before discovery', async () => {
  for (const response of [
    new Response(null, { status: 302 }), new Response('<html>Sign in</html>'),
    new Response(null, { status: 403 }), new Response(null, { status: 401 }),
    challenge('https://other.example.org/.well-known/oauth-protected-resource')
  ]) {
    let calls = 0;
    await assert.rejects(packageFiles({ request: async () => { calls++; return response; } }),
      /HTTP 401|Bearer challenge|metadata URL/);
    assert.equal(calls, 1);
  }
});

test('offline build keeps DCR and never fabricates OAuth endpoints', async () => {
  const files = await packageFiles({ offline: true, request: () => assert.fail() });
  const server = JSON.parse(files.get('mcp.json')).mcpServers.squadrules;
  assert.equal(server.url, origin + '/mcp');
  assert.deepEqual(server.extensions['com.openai'].auth, { type: 'oauth', client: { mode: 'dcr' } });
});

test('hosted app package has one required binding and no direct MCP server', async () => {
  const appId = 'asdk_app_test';
  const files = await packageFiles({ appId, request: () => assert.fail() });
  assert.equal(JSON.parse(files.get('plugin.json')).extensions['com.openai'].apps, './.app.json');
  assert.deepEqual(JSON.parse(files.get('.app.json')), { apps: { squadrules: { id: appId, required: true } } });
  assert(!files.has('mcp.json') && !files.has('.mcp.json'));
  for (const id of ['plugins_wrong', 'plugin_wrong', 'squadrules', '']) {
    await assert.rejects(packageFiles({ appId: id }), /hosted app ID/);
  }
  await assert.rejects(packageFiles({ appId, offline: true }), /without --offline/);
});
