/**
 * `AUTH_MODE=cf_access_jwt` branch of the auth middleware (extracted so both files stay
 * within the repo max-lines budget). Login and OAuth discovery are owned by the Cloudflare
 * Access edge, so the origin never redirects browsers, never issues a `login_url`, and never
 * validates session cookies or Bearer tokens in this mode — only the signed
 * `Cf-Access-Jwt-Assertion` header, per `./cf-access-validate.ts`.
 */
import type { Request, Response } from 'express';
import type { SpaceContext } from '../utils/tenant-context.js';
import { validateCfAccessToken } from './cf-access-validate.js';
import { setWwwAuthenticate } from './http-www-authenticate.js';
import { structuredLogger } from '../utils/structured-logger.js';

/**
 * Validate the Access assertion for this request. On success sets `req.auth` and continues
 * through `runNext` with the caller-provided space context; on failure writes the 401 JSON
 * plus WWW-Authenticate and does not call it.
 */
export async function handleCfAccessAuth(
  req: Request,
  res: Response,
  ctxFor: (req: Request) => SpaceContext,
  runNext: (ctx: SpaceContext) => void
): Promise<void> {
  const payload = await validateCfAccessToken(req);
  if (payload) {
    req.auth = payload;
    structuredLogger.debug(`[auth] allowed cf-access ${req.method} ${req.path}`);
    runNext(ctxFor(req));
    return;
  }
  const present = req.get('cf-access-jwt-assertion');
  structuredLogger.info(
    `[auth] 401 ${req.method} ${req.path} cf_access ${present ? 'invalid_assertion' : 'missing_assertion'}`
  );
  setWwwAuthenticate(res, present
    ? { error: 'invalid_token', error_description: 'Cf-Access-Jwt-Assertion rejected; re-authenticate at the edge' }
    : undefined);
  res.status(401).json({
    error: present ? 'invalid_token' : 'Unauthorized',
    message: present
      ? 'The Cloudflare Access assertion was rejected. Re-authenticate through the edge and retry.'
      : 'Authentication required'
  });
}
