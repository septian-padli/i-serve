import { getAuth } from './index';
import { problemResponse } from './problem';

const ALLOWED_GET: Record<string, true> = {
  '/ok': true,
  '/get-session': true,
};
const ALLOWED_POST: Record<string, true> = {
  '/sign-up/email': true,
  '/sign-in/email': true,
  '/sign-out': true,
};

function authPath(request: Request): string {
  const pathname = new URL(request.url).pathname;
  const path = pathname.startsWith('/api/auth')
    ? pathname.slice('/api/auth'.length)
    : pathname;
  return path === '' ? '/' : path.replace(/\/+$/, '');
}

/**
 * Explicit allowlist for the Better Auth native handler.
 *
 * Identity mutation, linking, deletion, recovery-email and OAuth routes are
 * not exposed in this foundation. Unknown paths are rejected before the
 * library dispatcher runs, and allowed paths keep library CSRF/origin checks.
 */
export async function handleAuthRequest(request: Request): Promise<Response> {
  const method = request.method.toUpperCase();
  const path = authPath(request);
  const allowed =
    (method === 'GET' && ALLOWED_GET[path] === true) ||
    (method === 'POST' && ALLOWED_POST[path] === true);

  if (!allowed) {
    return problemResponse(
      request,
      403,
      'PERMISSION_DENIED',
      'Authentication endpoint is not enabled',
    );
  }

  return getAuth().handler(request);
}
