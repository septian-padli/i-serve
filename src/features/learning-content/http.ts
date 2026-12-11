import type { ZodError } from 'zod';
import {
  activityTypeSchema,
  slugSchema,
  userSlugSchema,
  uuidV7Schema,
  type ProblemCode,
} from '../../contracts/dto';
import {
  requireRole,
  type CurrentIdentity,
  type Role,
} from '../../infrastructure/auth/guard';
import {
  problemResponse,
  requestIdFrom,
  type ProblemStatus,
} from '../../infrastructure/auth/problem';
import { getServerEnvironment } from '../../infrastructure/config/env';

export interface DomainFailure {
  status: ProblemStatus;
  code: ProblemCode;
  detail: string;
  issues?: Array<{ path: string; code: string; message: string }>;
  headers?: Record<string, string>;
}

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

export function noContentResponse(
  request: Request,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...(extraHeaders ?? {}),
      'cache-control': 'no-store',
      'x-request-id': requestIdFrom(request),
    },
  });
}

async function requireRoles(
  request: Request,
  roles: readonly Role[],
): Promise<
  { ok: true; identity: CurrentIdentity } | { ok: false; response: Response }
> {
  const result = await requireRole(request.headers, roles);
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

export function requireLecturerIdentity(request: Request) {
  return requireRoles(request, ['lecturer']);
}

export function requireStudentIdentity(request: Request) {
  return requireRoles(request, ['student']);
}

export function requireActiveIdentity(request: Request) {
  return requireRoles(request, ['student', 'lecturer']);
}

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

export function zodIssues(error: ZodError) {
  return error.issues.map((issue) => ({
    path: issue.path.join('.') || 'body',
    code: issue.code,
    message: issue.message,
  }));
}

export function parseSlugParam(
  raw: string,
  label: string,
): { ok: true; slug: string } | { ok: false; failure: DomainFailure } {
  const parsed = slugSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: `Malformed ${label} path parameter`,
      },
    };
  }
  return { ok: true, slug: parsed.data };
}

export function parseUserSlugParam(
  raw: string,
  label = 'userSlug',
): { ok: true; slug: string } | { ok: false; failure: DomainFailure } {
  const parsed = userSlugSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: `Malformed ${label} path parameter`,
      },
    };
  }
  return { ok: true, slug: parsed.data };
}

export function parseUuidParam(
  raw: string,
  label: string,
): { ok: true; id: string } | { ok: false; failure: DomainFailure } {
  const parsed = uuidV7Schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: `Malformed ${label} path parameter`,
      },
    };
  }
  return { ok: true, id: parsed.data };
}

export function parseVersionParam(
  raw: string,
): { ok: true; version: number } | { ok: false; failure: DomainFailure } {
  if (!/^[1-9][0-9]*$/.test(raw)) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Malformed version path parameter',
      },
    };
  }
  const version = Number(raw);
  if (!Number.isSafeInteger(version) || version < 1) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid version path parameter',
      },
    };
  }
  return { ok: true, version };
}

export function parseActivityTypeParam(
  raw: string,
):
  | { ok: true; activityType: 'conversation' | 'activity' | 'vocab_focus' }
  | { ok: false; failure: DomainFailure } {
  const parsed = activityTypeSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        status: 400,
        code: 'VALIDATION_FAILED',
        detail: 'Invalid activityType path parameter',
      },
    };
  }
  return { ok: true, activityType: parsed.data };
}

export interface OffsetPaginationParams {
  page: number;
  pageSize: number;
  offset: number;
}

export function parseOffsetPagination(
  searchParams: URLSearchParams,
):
  | { ok: true; pagination: OffsetPaginationParams }
  | { ok: false; failure: DomainFailure } {
  const rawPage = searchParams.get('page');
  const rawPageSize = searchParams.get('pageSize');

  let page = 1;
  if (rawPage !== null) {
    if (!/^[1-9][0-9]*$/.test(rawPage)) {
      return {
        ok: false,
        failure: {
          status: 400,
          code: 'VALIDATION_FAILED',
          detail: 'page query parameter must be an integer >= 1',
        },
      };
    }
    page = Number(rawPage);
  }

  let pageSize = 20;
  if (rawPageSize !== null) {
    if (!/^[1-9][0-9]*$/.test(rawPageSize)) {
      return {
        ok: false,
        failure: {
          status: 400,
          code: 'VALIDATION_FAILED',
          detail:
            'pageSize query parameter must be an integer between 1 and 100',
        },
      };
    }
    pageSize = Number(rawPageSize);
    if (pageSize < 1 || pageSize > 100) {
      return {
        ok: false,
        failure: {
          status: 400,
          code: 'VALIDATION_FAILED',
          detail: 'pageSize query parameter must be between 1 and 100',
        },
      };
    }
  }

  return {
    ok: true,
    pagination: {
      page,
      pageSize,
      offset: (page - 1) * pageSize,
    },
  };
}
