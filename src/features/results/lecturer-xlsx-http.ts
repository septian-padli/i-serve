import {
  domainFailureResponse,
  requireLecturerIdentity,
  type DomainFailure,
} from '../learning-content/http';
import { parseSessionSlugParam } from '../conversation/http';
import { getAuthDb } from '@/infrastructure/auth/database';
import { requestIdFrom } from '@/infrastructure/auth/problem';
import { requireRole } from '@/infrastructure/auth/guard';
import type { Logger } from 'pino';
import { getLogger } from '@/infrastructure/observability/logger';
import { toTimeZone } from '@/lib/time-zone';
import type { DatabaseClient } from '@/infrastructure/database/client';
import {
  authorizeLecturerXlsxExport,
  type LecturerXlsxAuthorizationResult,
  type LecturerXlsxEnv,
} from './lecturer-xlsx-policy';
import {
  generateLecturerXlsxBulkExport,
  generateLecturerXlsxDetailExport,
  type LecturerXlsxExportOutcome,
} from './lecturer-xlsx-export';
import {
  LECTURER_XLSX_MAX_SESSIONS,
  LECTURER_XLSX_MIME,
  type LecturerXlsxRelease,
  type LecturerXlsxWorkbookRenderer,
} from './lecturer-xlsx-types';

type AppDb = DatabaseClient['db'];

export interface LecturerXlsxHttpDeps {
  renderer: LecturerXlsxWorkbookRenderer;
  db?: AppDb;
  env?: LecturerXlsxEnv;
  now?: Date;
}

function localizeFailure(
  failure: DomainFailure,
  preferredLocale: string | null,
): DomainFailure {
  if (failure.status === 413 && failure.code === 'PAYLOAD_TOO_LARGE') {
    return {
      ...failure,
      detail:
        preferredLocale === 'id'
          ? `Ekspor melebihi batas ${LECTURER_XLSX_MAX_SESSIONS} sesi; persempit filter`
          : `Export exceeds the ${LECTURER_XLSX_MAX_SESSIONS}-session limit; narrow filters`,
    };
  }
  return failure;
}

function xlsxResponse(
  request: Request,
  bytes: Uint8Array,
  filename: string,
): Response {
  return new Response(bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      'content-type': LECTURER_XLSX_MIME,
      'content-disposition': `attachment; filename="${filename}"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-request-id': requestIdFrom(request),
    },
  });
}

function abortedResponse(request: Request): Response {
  return new Response(null, {
    status: 499,
    headers: {
      'cache-control': 'no-store',
      'x-request-id': requestIdFrom(request),
    },
  });
}

interface RecheckResult {
  ok: true;
  release: LecturerXlsxRelease;
}

async function recheckLecturerAccess(
  request: Request,
  profileId: string,
  env: LecturerXlsxEnv | undefined,
): Promise<
  | RecheckResult
  | {
      ok: false;
      failure: DomainFailure;
    }
> {
  const result = await requireRole(request.headers, ['lecturer']);
  if (!result.ok) {
    return {
      ok: false,
      failure: {
        status: result.failure.status,
        code: result.failure.code,
        detail: result.failure.detail,
      },
    };
  }
  if (result.identity.profileId !== profileId) {
    return {
      ok: false,
      failure: {
        status: 403,
        code: 'PERMISSION_DENIED',
        detail: 'Identity changed during export',
      },
    };
  }
  const authorized: LecturerXlsxAuthorizationResult =
    authorizeLecturerXlsxExport(
      {
        profileId: result.identity.profileId,
        role: result.identity.profile.role,
      },
      env,
    );
  if (!authorized.ok) return authorized;
  return { ok: true, release: authorized.release };
}

async function finishOutcome(
  request: Request,
  outcome: LecturerXlsxExportOutcome,
  scope: 'bulk' | 'detail',
  preferredLocale: string | null,
  profileId: string,
  env: LecturerXlsxEnv | undefined,
  logger: Logger,
): Promise<Response> {
  if (!outcome.ok) {
    if ('aborted' in outcome) {
      logger.info(
        { outcome: 'aborted', format: 'xlsx', scope },
        'XLSX export aborted',
      );
      return abortedResponse(request);
    }
    const failure = localizeFailure(outcome.failure, preferredLocale);
    logger.warn(
      {
        outcome: 'denied',
        format: 'xlsx',
        scope,
        status: failure.status,
        code: failure.code,
      },
      'XLSX export denied',
    );
    return domainFailureResponse(request, failure);
  }
  const recheck = await recheckLecturerAccess(request, profileId, env);
  if (!recheck.ok) {
    logger.warn(
      {
        outcome: 'denied',
        format: 'xlsx',
        scope,
        status: recheck.failure.status,
        code: recheck.failure.code,
      },
      'XLSX export denied after generation',
    );
    return domainFailureResponse(request, recheck.failure);
  }
  logger.info(
    {
      outcome: 'exported',
      format: 'xlsx',
      scope,
      sessionCount: outcome.sessionCount,
      release: {
        studentName: recheck.release.studentName,
        questionText: recheck.release.questionText,
      },
    },
    'QA XLSX export completed',
  );
  return xlsxResponse(request, outcome.bytes, outcome.filename);
}

export async function handleLecturerXlsxBulkRequest(
  request: Request,
  deps: LecturerXlsxHttpDeps,
): Promise<Response> {
  const logger = getLogger().child({
    component: 'results-export-xlsx',
    requestId: requestIdFrom(request),
  });
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) {
    logger.warn(
      {
        outcome: 'denied',
        format: 'xlsx',
        scope: 'bulk',
        status: authResult.response.status,
      },
      'XLSX export denied',
    );
    return authResult.response;
  }
  const identity = authResult.identity;
  const authorized = authorizeLecturerXlsxExport(
    { profileId: identity.profileId, role: identity.profile.role },
    deps.env,
  );
  if (!authorized.ok) {
    logger.warn(
      {
        outcome: 'denied',
        format: 'xlsx',
        scope: 'bulk',
        status: authorized.failure.status,
        code: authorized.failure.code,
      },
      'XLSX export denied',
    );
    return domainFailureResponse(request, authorized.failure);
  }
  const outcome = await generateLecturerXlsxBulkExport({
    db: deps.db ?? getAuthDb(),
    searchParams: new URL(request.url).searchParams,
    timeZone: toTimeZone(identity.profile.preferredTimeZone),
    release: authorized.release,
    renderer: deps.renderer,
    now: deps.now,
    signal: request.signal,
  });
  return await finishOutcome(
    request,
    outcome,
    'bulk',
    identity.profile.preferredLocale,
    identity.profileId,
    deps.env,
    logger,
  );
}

export async function handleLecturerXlsxDetailRequest(
  request: Request,
  rawSessionSlug: string,
  deps: LecturerXlsxHttpDeps,
): Promise<Response> {
  const logger = getLogger().child({
    component: 'results-export-xlsx',
    requestId: requestIdFrom(request),
  });
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) {
    logger.warn(
      {
        outcome: 'denied',
        format: 'xlsx',
        scope: 'detail',
        status: authResult.response.status,
      },
      'XLSX export denied',
    );
    return authResult.response;
  }
  const identity = authResult.identity;
  const authorized = authorizeLecturerXlsxExport(
    { profileId: identity.profileId, role: identity.profile.role },
    deps.env,
  );
  if (!authorized.ok) {
    logger.warn(
      {
        outcome: 'denied',
        format: 'xlsx',
        scope: 'detail',
        status: authorized.failure.status,
        code: authorized.failure.code,
      },
      'XLSX export denied',
    );
    return domainFailureResponse(request, authorized.failure);
  }
  const slugCheck = parseSessionSlugParam(rawSessionSlug);
  if (!slugCheck.ok) {
    logger.warn(
      {
        outcome: 'denied',
        format: 'xlsx',
        scope: 'detail',
        status: 400,
        code: 'VALIDATION_FAILED',
      },
      'XLSX export denied',
    );
    return slugCheck.response(request);
  }
  const outcome = await generateLecturerXlsxDetailExport({
    db: deps.db ?? getAuthDb(),
    sessionSlug: slugCheck.sessionSlug,
    timeZone: toTimeZone(identity.profile.preferredTimeZone),
    release: authorized.release,
    renderer: deps.renderer,
    now: deps.now,
    signal: request.signal,
  });
  return await finishOutcome(
    request,
    outcome,
    'detail',
    identity.profile.preferredLocale,
    identity.profileId,
    deps.env,
    logger,
  );
}
