import type { Response } from 'express';
import {
  AUTH_CALLBACK_BASE_URL,
  AUTH_MODE,
  OIDC_SCOPES_SUPPORTED,
  KEYCLOAK_URL,
  KEYCLOAK_REALM
} from '../config.js';
import { CF_ACCESS_JWT_AUTH_MODE } from '../config/cf-access.js';
import { AUTH_CF_TEAM_DOMAIN } from '../config/cf-access-env.js';

/** Escape RFC 7230 quoted-string content for WWW-Authenticate (backslashes and DQUOTE). */
function escapeWwwAuthenticateQuotedValue(value: string): string {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/[\r\n\x00]/g, ' ');
}

function pushErrorParts(parts: string[], opts?: { error?: 'invalid_token'; error_description?: string }): void {
  if (opts?.error) {
    parts.push(`error="${opts.error}"`);
    if (opts.error_description) {
      parts.push(`error_description="${escapeWwwAuthenticateQuotedValue(opts.error_description)}"`);
    }
  }
}

/**
 * Build WWW-Authenticate value. Use error=invalid_token so MCP clients clear stored token and restart OAuth (e.g. after Keycloak session cleanup).
 * In `cf_access_jwt` mode the origin never advertises Keycloak: `authorization_uri` is omitted
 * entirely (login is edge-owned) and only the local RFC 9728 resource metadata is announced.
 */
export function buildWwwAuthenticate(opts?: { error?: 'invalid_token'; error_description?: string }): string {
  const scopeValue = (OIDC_SCOPES_SUPPORTED || []).join(' ').trim();
  if (AUTH_MODE === CF_ACCESS_JWT_AUTH_MODE) {
    const base = AUTH_CALLBACK_BASE_URL.replace(/\/$/, '');
    const parts = ['Bearer realm="mcp"'];
    if (base) parts.push(`resource_metadata="${base}/.well-known/oauth-protected-resource"`);
    else if (AUTH_CF_TEAM_DOMAIN) parts.push(`resource_metadata="${AUTH_CF_TEAM_DOMAIN}/.well-known/oauth-protected-resource"`);
    if (scopeValue) parts.push(`scope="${escapeWwwAuthenticateQuotedValue(scopeValue)}"`);
    pushErrorParts(parts, opts);
    return parts.join(', ');
  }
  if (!AUTH_CALLBACK_BASE_URL) return '';
  const base = AUTH_CALLBACK_BASE_URL.replace(/\/$/, '');
  const resourceMetadataUrl = `${base}/.well-known/oauth-protected-resource`;
  const keycloakBase = KEYCLOAK_URL ? KEYCLOAK_URL.replace(/\/$/, '') : '';
  const authorizationServerMetadataUrl = keycloakBase
    ? `${keycloakBase}/realms/${KEYCLOAK_REALM}/.well-known/openid-configuration`
    : '';
  const parts = [
    `Bearer realm="mcp"`,
    `resource_metadata="${resourceMetadataUrl}"`
  ];
  if (authorizationServerMetadataUrl) {
    parts.push(`authorization_uri="${authorizationServerMetadataUrl}"`);
  }
  if (scopeValue) parts.push(`scope="${escapeWwwAuthenticateQuotedValue(scopeValue)}"`);
  pushErrorParts(parts, opts);
  return parts.join(', ');
}

export function setWwwAuthenticate(res: Response, opts?: { error?: 'invalid_token'; error_description?: string }): void {
  const value = buildWwwAuthenticate(opts);
  if (value) res.setHeader('WWW-Authenticate', value);
}
