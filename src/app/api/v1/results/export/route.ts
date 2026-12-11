import {
  domainFailureResponse,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { exportLecturerResultsCsv } from '@/features/results/lecturer-results';
import { getAuthDb } from '@/infrastructure/auth/database';
import { requestIdFrom } from '@/infrastructure/auth/problem';

export const dynamic = 'force-dynamic';

/** Export authorized CSV dataset (`exportResults`), gated by O-07/O-08. */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const outcome = await exportLecturerResultsCsv(
    getAuthDb(),
    new URL(request.url).searchParams,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return new Response(outcome.csv, {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${outcome.filename}"`,
      'cache-control': 'no-store',
      'x-request-id': requestIdFrom(request),
    },
  });
}
