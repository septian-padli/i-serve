import { NextResponse } from 'next/server';
import { capabilityDocument, checkHealthToken } from '../_lib/capabilities';
import { problemResponse } from '../_lib/problem-response';
import { resolveRequestId } from '../_lib/request-id';

export const dynamic = 'force-dynamic';

/**
 * Internal capability report for operators.
 *
 * Hidden entirely while `HEALTH_INTERNAL_TOKEN` is unset, so a deployment that
 * does not need diagnostics exposes nothing new. The token is compared in
 * constant time; the document carries states only, never hosts, credentials or
 * provider error text.
 */
export async function GET(request: Request) {
  const requestId = resolveRequestId(request);
  const access = checkHealthToken(request.headers.get('x-iserve-health-token'));

  if (access === 'unset') {
    return problemResponse({
      status: 404,
      code: 'RESOURCE_NOT_FOUND',
      title: 'Not Found',
      detail: 'Resource not found.',
      requestId,
    });
  }

  if (access === 'unauthorized') {
    return problemResponse({
      status: 401,
      code: 'UNAUTHENTICATED',
      title: 'Unauthorized',
      detail: 'A valid health token is required.',
      requestId,
    });
  }

  try {
    const document = await capabilityDocument();
    return NextResponse.json(document, {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
        'X-Request-Id': requestId,
      },
    });
  } catch {
    // A probe that escaped its own bound must not leak its error either.
    return problemResponse({
      status: 503,
      code: 'TECHNICAL_FAILURE',
      title: 'Service Unavailable',
      detail: 'Capability inspection is unavailable.',
      requestId,
    });
  }
}
