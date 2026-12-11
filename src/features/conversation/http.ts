import { sessionSlugSchema } from '../../contracts/dto';
import {
  requireRole,
  type CurrentIdentity,
} from '../../infrastructure/auth/guard';
import {
  problemResponse,
  requestIdFrom,
} from '../../infrastructure/auth/problem';
import { getServerEnvironment } from '../../infrastructure/config/env';
import type { DomainFailure } from './policy-gate';

export function domainFailureResponse(
  request: Request,
  failure: DomainFailure,
): Response {
  const typeSlug = failure.code.toLowerCase().replaceAll('_', '-');
  return problemResponse(
    request,
    failure.status,
    failure.code,
    failure.detail,
    {
      type: `/problems/${typeSlug}`,
      issues: failure.issues,
      headers: failure.headers,
    },
  );
}

export function jsonResponse(
  request: Request,
  status: 200 | 201 | 202,
  body: unknown,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...(extraHeaders ?? {}),
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'x-request-id': requestIdFrom(request),
    },
  });
}

export async function requireStudentIdentity(
  request: Request,
): Promise<
  { ok: true; identity: CurrentIdentity } | { ok: false; response: Response }
> {
  const result = await requireRole(request.headers, ['student']);
  if (!result.ok) {
    return {
      ok: false,
      response: problemResponse(
        request,
        result.failure.status,
        result.failure.code,
        result.failure.detail,
        {
          type: `/problems/${result.failure.code.toLowerCase().replaceAll('_', '-')}`,
        },
      ),
    };
  }
  return { ok: true, identity: result.identity };
}

/**
 * Validates same-origin request context for state-changing cookie-authenticated
 * routes using Origin (or Sec-Fetch-Site fallback when Origin is absent).
 */
export function verifyTrustedOrigin(
  request: Request,
): { ok: true; origin: string } | { ok: false; response: Response } {
  const expectedOrigin = new URL(getServerEnvironment().BETTER_AUTH_URL).origin;
  const requestOrigin = new URL(request.url).origin;
  const allowedOrigins = new Set([expectedOrigin, requestOrigin]);

  const originHeader = request.headers.get('origin');
  if (originHeader) {
    if (!allowedOrigins.has(originHeader)) {
      return {
        ok: false,
        response: domainFailureResponse(request, {
          status: 403,
          code: 'PERMISSION_DENIED',
          detail: 'Untrusted request origin',
        }),
      };
    }
    return { ok: true, origin: originHeader };
  }

  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && !['same-origin', 'none'].includes(secFetchSite)) {
    return {
      ok: false,
      response: domainFailureResponse(request, {
        status: 403,
        code: 'PERMISSION_DENIED',
        detail: 'Cross-site request is not permitted',
      }),
    };
  }

  return { ok: true, origin: requestOrigin };
}

export function parseSessionSlugParam(
  rawSlug: string,
):
  | { ok: true; sessionSlug: string }
  | { ok: false; response: (request: Request) => Response } {
  const parsed = sessionSlugSchema.safeParse(rawSlug);
  if (!parsed.success) {
    return {
      ok: false,
      response: (request: Request) =>
        domainFailureResponse(request, {
          status: 400,
          code: 'VALIDATION_FAILED',
          detail: 'Malformed sessionSlug path parameter',
        }),
    };
  }
  return { ok: true, sessionSlug: parsed.data };
}

export async function readJsonObjectBody(
  request: Request,
): Promise<{ ok: true; body: unknown } | { ok: false; response: Response }> {
  try {
    const body = await request.json();
    return { ok: true, body };
  } catch {
    return {
      ok: false,
      response: domainFailureResponse(request, {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Malformed JSON request body',
      }),
    };
  }
}
