import {
  domainFailureResponse,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { exportLecturerResultsCsv } from '@/features/results/lecturer-results';
import { getAuthDb } from '@/infrastructure/auth/database';
import { requestIdFrom } from '@/infrastructure/auth/problem';
import { getLogger } from '@/infrastructure/observability/logger';
import { toTimeZone } from '@/lib/time-zone';
export const dynamic = 'force-dynamic';
/** Export authorized CSV dataset (`exportResults`), gated by O-07/O-08. */
export async function GET(request: Request): Promise<Response> {
  const logger = getLogger().child({
    component: 'results-export',
    requestId: requestIdFrom(request),
  });
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) {
    logger.warn(
      { outcome: 'denied', status: authResult.response.status },
      'Results export denied',
    );
    return authResult.response;
  }
  const outcome = await exportLecturerResultsCsv(
    getAuthDb(),
    new URL(request.url).searchParams,
    toTimeZone(authResult.identity.profile.preferredTimeZone),
  );
  if (!outcome.ok) {
    logger.warn(
      {
        outcome: 'denied',
        status: outcome.failure.status,
        code: outcome.failure.code,
      },
      'Results export denied',
    );
    return domainFailureResponse(request, outcome.failure);
  }
  // Audit only safe metadata: never export rows, names or pseudonym values.
  logger.info(
    { outcome: 'exported', format: 'csv', rowCount: outcome.rowCount },
    'Synthetic results export completed',
  );
  return new Response(outcome.csv, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${outcome.filename}"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'x-request-id': requestIdFrom(request),
    },
  });
}
