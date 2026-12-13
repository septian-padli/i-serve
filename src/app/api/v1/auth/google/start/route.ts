import { googleSignInStartSchema } from '@/contracts/dto/sign-in-methods';
import {
  domainFailureResponse,
  readJsonObjectBody,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { startGoogleSignIn } from '@/features/sign-in-methods';
import { authorizationResponse } from '@/features/sign-in-methods/http';
import { consumeAuthCooldown } from '@/infrastructure/auth/cooldown';
import { problemResponse } from '@/infrastructure/auth/problem';

export const dynamic = 'force-dynamic';

/**
 * `POST /api/v1/auth/google/start`: public Google sign-in start. The server
 * derives every return path from `intent`; client URLs are never trusted.
 */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;
  // Each start writes a short-lived OAuth state row. This coarse per-process
  // throttle bounds that write rate; a shared limiter remains a deployment
  // prerequisite (O-09), like the other in-memory auth guards.
  if (!consumeAuthCooldown('google-oauth-start', 100)) {
    return problemResponse(
      request,
      429,
      'RATE_LIMITED',
      'Too many Google sign-in attempts; retry shortly',
    );
  }
  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;
  const parsed = googleSignInStartSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Google sign-in payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }
  const outcome = await startGoogleSignIn(request.headers, parsed.data);
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);
  return authorizationResponse(
    request,
    { url: outcome.data.url },
    outcome.data.cookies,
  );
}
