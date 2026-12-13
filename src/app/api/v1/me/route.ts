import { profilePatchSchema } from '@/contracts/dto';
import { profileEtag } from '@/features/identity/profile';
import { updateOwnProfile } from '@/features/identity/user-management-service';
import { requireIfMatch } from '@/features/learning-content/etag';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  requireActiveIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';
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

/** Canonical current-user profile projection (`getMe`). */
export async function GET(request: Request): Promise<Response> {
  const result = await getCurrentIdentity(request.headers, {
    allowUnverified: true,
  });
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

/** Update own permitted profile preferences (`updateMe`). */
export async function PATCH(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;

  const ifMatchHeader = request.headers.get('if-match');
  const precondition = requireIfMatch(ifMatchHeader);
  if (!precondition.ok) {
    return domainFailureResponse(request, precondition.failure);
  }

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = profilePatchSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Profile update payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }

  const outcome = await updateOwnProfile(
    getAuthDb(),
    request.headers,
    authResult.identity,
    parsed.data,
    ifMatchHeader,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.data.profile, {
    etag: outcome.data.etag,
  });
}
