import { requestIdFrom } from '@/infrastructure/auth/problem';

/**
 * Forwards the Better Auth state/CSRF cookies set by a server-side OAuth call.
 *
 * Better Auth stores the OAuth state in the verification table and binds it to
 * a signed `state` cookie. A server-side `auth.api.*` call returns that cookie
 * on its own response, so an application route that only returns JSON would
 * drop it and the provider callback would fail with "State not persisted
 * correctly". The browser still follows the authorization URL with a top-level
 * navigation, so the forwarded cookie is what completes the binding.
 */
export function withAuthorizationCookies(
  response: Response,
  cookies: readonly string[],
): Response {
  if (cookies.length === 0) {
    console.error(
      JSON.stringify({
        level: 50,
        service: 'i-serve',
        component: 'sign-in-methods',
        msg: 'OAuth authorization response did not set a state cookie',
        requestId: response.headers.get('x-request-id') ?? undefined,
      }),
    );
    return response;
  }
  const headers = new Headers(response.headers);
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** JSON response carrying no-store plus the forwarded authorization cookies. */
export function authorizationResponse(
  request: Request,
  body: unknown,
  cookies: readonly string[],
): Response {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-request-id': requestIdFrom(request),
  });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return new Response(JSON.stringify(body), { status: 200, headers });
}
