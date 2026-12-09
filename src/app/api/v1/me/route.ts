import { profileEtag } from '@/features/identity/profile';
import { getCurrentIdentity } from '@/infrastructure/auth/guard';
import { problemResponse, requestIdFrom } from '@/infrastructure/auth/problem';

export const dynamic = 'force-dynamic';

function matchesEtag(header: string | null, etag: string): boolean {
  if (!header) return false;
  return header
    .split(',')
    .map((value) => value.trim())
    .some((value) => value === '*' || value === etag);
}

/** Canonical current-user profile projection. Read-only by design. */
export async function GET(request: Request): Promise<Response> {
  const result = await getCurrentIdentity(request.headers);
  if (!result.ok) {
    return problemResponse(
      request,
      result.failure.status,
      result.failure.code,
      result.failure.detail,
    );
  }

  const profile = result.identity.profile;
  const etag = profileEtag(profile);
  const headers = {
    'cache-control': 'no-store',
    etag,
    'x-request-id': requestIdFrom(request),
  };

  if (matchesEtag(request.headers.get('if-none-match'), etag)) {
    return new Response(null, { status: 304, headers });
  }

  return new Response(JSON.stringify(profile), {
    status: 200,
    headers: {
      ...headers,
      'content-type': 'application/json',
    },
  });
}
