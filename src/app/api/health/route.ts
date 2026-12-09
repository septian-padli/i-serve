import { NextResponse } from 'next/server';
import { healthSchema } from '@/contracts/dto/health';
import { resolveRequestId } from './_lib/request-id';

export const dynamic = 'force-dynamic';

/**
 * Liveness only: no database, auth or configuration dependency, so a broken
 * deployment is still distinguishable from a dead process. The public payload
 * carries no operational detail.
 */
export function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const body = healthSchema.parse({ status: 'ok' });

  return NextResponse.json(body, {
    status: 200,
    headers: {
      'Cache-Control': 'no-store',
      'X-Request-Id': requestId,
    },
  });
}
