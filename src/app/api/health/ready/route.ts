import { NextResponse } from 'next/server';
import { healthSchema } from '@/contracts/dto/health';
import { isReady } from '../_lib/capabilities';
import { problemResponse } from '../_lib/problem-response';
import { resolveRequestId } from '../_lib/request-id';

export const dynamic = 'force-dynamic';

/**
 * Readiness for the required capability set of this environment.
 *
 * The policy is explicit (`ISERVE_REQUIRED_CAPABILITIES`, S3 driver, queue
 * dispatch) rather than inferred from `NODE_ENV`. A healthy response keeps the
 * canonical Health payload; a failure returns one generic RFC 9457 problem,
 * because hosts, providers and probe errors are internal.
 */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);

  if (await isReady()) {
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
    detail: 'A required capability is unavailable.',
    requestId,
  });
}
