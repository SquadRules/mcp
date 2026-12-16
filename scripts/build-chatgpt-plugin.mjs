import assert from 'node:assert/strict';
import { mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { ZipArchive } from 'archiver';
import { load } from 'js-yaml';

const root = join(import.meta.dirname, '..');
const source = 'plugins/chatgpt/';
const endpoint = 'https://mcp.squadrules.com/mcp';
const asJson = (value) => JSON.stringify(value, null, 2) + '\n';

async function read(path) {
  const file = join(root, path);
  assert.equal(await realpath(file), file, 'Package inputs must be regular files inside the checkout');
  return readFile(file, 'utf8');
}

function https(value) {
  assert.equal(typeof value, 'string', 'Missing OAuth endpoint');
  const url = new URL(value);
  assert(url.protocol === 'https:' && !url.username && !url.password && !url.hash && !url.search,
    'Expected a public HTTPS endpoint without credentials, query or fragment');
  return value;
}

// Only contact the configured MCP origin. Its discovery proxy publishes the
// upstream issuer and rewrites the registration endpoint to the local proxy.
async function discover(request) {
  const origin = new URL(endpoint).origin;
  async function get(name) {
    const response = await request(origin + '/.well-known/' + name, {
      redirect: 'error', signal: AbortSignal.timeout(10000), headers: { Accept: 'application/json' }
    });
    assert(response.ok, name + ' returned HTTP ' + response.status);
    return response.json();
  }
  // Probe without credentials. A login page or an edge redirect cannot start
  // MCP authorization. Never forward a challenge to an arbitrary origin.
  const challenge = await request(endpoint, {
    method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000),
    headers: { Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'initialize',
      params: {
        protocolVersion: '2025-11-25', capabilities: {},
        clientInfo: { name: 'squadrules-plugin-check', version: '1.0.0' }
      }
    })
  });
  await challenge.body?.cancel();
  assert.equal(challenge.status, 401, 'Expected HTTP 401 on unauthenticated MCP initialization');
  const bearer = challenge.headers.get('www-authenticate') ?? '';
  assert.match(bearer, /^Bearer\s/i, 'Missing Bearer challenge');
  const metadataUrl = bearer.match(/\bresource_metadata="([^"]+)"/i)?.[1];
  const resourcePath = ['oauth-protected-resource', 'oauth-protected-resource/mcp']
    .find((name) => metadataUrl === origin + '/.well-known/' + name);
  assert(resourcePath, 'Missing or unexpected protected resource metadata URL');

  const resource = await get(resourcePath);
  assert.equal(resource.resource, endpoint, 'Unexpected protected resource');
  const oidc = await get('openid-configuration');
  assert.deepEqual(resource.authorization_servers, [https(oidc.issuer)], 'Issuer mismatch');
  assert(Array.isArray(oidc.code_challenge_methods_supported) &&
    oidc.code_challenge_methods_supported.includes('S256'), 'PKCE S256 is required');
  https(oidc.registration_endpoint);
  const authorizationUrl = https(oidc.authorization_endpoint);
  const tokenUrl = https(oidc.token_endpoint);
  assert.equal(new URL(authorizationUrl).origin, new URL(oidc.issuer).origin, 'Unexpected sign-in origin');
  assert.equal(new URL(tokenUrl).origin, new URL(oidc.issuer).origin, 'Unexpected token origin');
  assert.equal(resource.authorization_endpoint, authorizationUrl, 'Authorization endpoint mismatch');
  assert.equal(resource.token_endpoint, tokenUrl, 'Token endpoint mismatch');
  return { authorizationUrl, tokenUrl };
}

export async function packageFiles({ appId, offline = false, request = fetch } = {}) {
  const plugin = JSON.parse(await read(source + 'plugin.json'));
  const config = plugin.extensions['com.openai'];
  const files = new Map();
  if (appId !== undefined) {
    assert(!offline && /^(?:asdk_app_|connector_|templated_apps_)[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(appId),
      'Use a verified hosted app ID without --offline');
    config.apps = './.app.json';
    files.set('.app.json', asJson({ apps: { squadrules: { id: appId, required: true } } }));
  } else {
    const mcp = JSON.parse(await read(source + 'mcp.json'));
    const server = mcp.mcpServers.squadrules;
    // Reject extra servers, local executables, static headers and secret fields.
    assert.deepEqual(mcp.mcpServers, { squadrules: {
      type: 'streamable-http', url: endpoint,
      extensions: { 'com.openai': { auth: { type: 'oauth', client: { mode: 'dcr' } } } }
    } });
    if (!offline) Object.assign(server.extensions['com.openai'].auth, await discover(request));
    files.set('mcp.json', asJson(mcp));
  }

  files.set('plugin.json', asJson(plugin));
  files.set('assets/squadrules-mcp.svg', await read('logo/squadrules-mcp.svg'));
  const skill = 'skills/squadrules/';
  const markdown = await read('.agents/' + skill + 'SKILL.md');
  const header = load(markdown.match(/^---\r?\n([\s\S]+?)\r?\n---\r?\n/)?.[1] ?? '');
  assert(header?.name === plugin.name && header.description?.trim(), 'Invalid SquadRules skill');
  files.set(skill + 'SKILL.md', markdown);
  for (const reference of ['action-routing', 'bug-report', 'install', 'updates']) {
    const path = skill + 'references/' + reference + '.md';
    files.set(path, await read('.agents/' + path));
  }
  return files;
}

export async function archiveBytes(files) {
  const archive = new ZipArchive({ store: true });
  const result = Array.fromAsync(archive);
  for (const [name, content] of files) {
    archive.append(content, { name, date: new Date('2000-01-01T00:00:00Z'), mode: 0o644 });
  }
  await archive.finalize();
  return Buffer.concat(await result);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { offline: { type: 'boolean' }, 'app-id': { type: 'string' } } });
  const appId = values['app-id'];
  const variant = appId !== undefined ? 'app' : values.offline ? 'offline' : 'oauth';
  const output = join(root, 'artifacts', 'squadrules-chatgpt-' + variant + '.zip');
  const files = await packageFiles({ appId, offline: values.offline });
  const bytes = await archiveBytes(files);
  await mkdir(join(root, 'artifacts'), { recursive: true });
  const temp = output + '.' + process.pid;
  try {
    await writeFile(temp, bytes, { flag: 'wx' });
    await rename(temp, output);
  } finally {
    await rm(temp, { force: true });
  }
  console.log(output);
}
