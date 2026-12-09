import { NextResponse } from 'next/server';
import { healthSchema } from '@/contracts/dto/health';
import { isDatabaseReady } from '../_lib/database-readiness';
import { problemResponse } from '../_lib/problem-response';
import { resolveRequestId } from '../_lib/request-id';

export const dynamic = 'force-dynamic';

/**
 * Readiness for the required database dependency only. A healthy response uses
 * the canonical Health payload; a failed probe returns a generic RFC 9457
 * problem so hosts, credentials and driver errors stay private.
 */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);

  if (await isDatabaseReady()) {
    const body = healthSchema.parse({ status: 'ok' });
    return NextResponse.json(body, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'X-Request-Id': requestId,
      },
    });
  }

  return problemResponse({
    status: 503,
    code: 'TECHNICAL_FAILURE',
    title: 'Service Unavailable',
    detail: 'A required dependency is unavailable.',
    requestId,
  });
}
