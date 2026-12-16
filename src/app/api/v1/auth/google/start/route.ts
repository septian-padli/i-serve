import { googleSignInStartSchema } from '@/contracts/dto/sign-in-methods';
import {
  domainFailureResponse,
  readJsonObjectBody,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { startGoogleSignIn } from '@/features/sign-in-methods';
import { authorizationResponse } from '@/features/sign-in-methods/http';
import { consumeAuthRateLimit } from '@/infrastructure/auth/cooldown';
import { trustedClientIp } from '@/infrastructure/auth/client-ip';
import { problemResponse } from '@/infrastructure/auth/problem';

export const dynamic = 'force-dynamic';

const OAUTH_START_WINDOW_MS = 60_000;
const OAUTH_START_MAX_PER_IP = 10;
const OAUTH_START_MAX_SHARED = 100;

/**
 * `POST /api/v1/auth/google/start`: public Google sign-in start. The server
 * derives every return path from `intent`; client URLs are never trusted.
 */
export async function POST(request: Request): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;
  // Each start writes a short-lived OAuth state row. With an explicitly
  // trusted ingress the bucket is per client address; the shared bucket bounds
  // total writes so one address cannot exhaust the provider quota. A
  // distributed limiter remains a deployment prerequisite (O-09), like the
  // other in-memory auth guards.
  const clientIp = trustedClientIp(request.headers);
  const allowed = clientIp
    ? consumeAuthRateLimit(`google-oauth-start:${clientIp}`, {
        max: OAUTH_START_MAX_PER_IP,
        windowMs: OAUTH_START_WINDOW_MS,
      }) &&
      consumeAuthRateLimit('google-oauth-start:all', {
        max: OAUTH_START_MAX_SHARED,
        windowMs: OAUTH_START_WINDOW_MS,
      })
    : consumeAuthRateLimit('google-oauth-start:all', {
        max: OAUTH_START_MAX_SHARED,
        windowMs: OAUTH_START_WINDOW_MS,
      });
  if (!allowed) {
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
