import { problemSchema, type ProblemCode } from '../../contracts/dto';

const TITLES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  413: 'Payload Too Large',
  429: 'Too Many Requests',
  503: 'Service Unavailable',
};

/** Echo a bounded caller request id or generate a fresh opaque one. */
export function requestIdFrom(request: Request): string {
  const provided = request.headers.get('x-request-id');
  if (provided && /^[A-Za-z0-9._:-]{1,128}$/.test(provided)) {
    return provided;
  }
  return crypto.randomUUID();
}

/** RFC 9457 problem response with the canonical error code and request id. */
export function problemResponse(
  request: Request,
  status: 400 | 401 | 403 | 404 | 405 | 413 | 429 | 503,
  code: ProblemCode,
  detail: string,
): Response {
  const problem = problemSchema.parse({
    type: 'about:blank',
    title: TITLES[status] ?? 'Error',
    status,
    code,
    detail,
    instance: new URL(request.url).pathname,
    requestId: requestIdFrom(request),
  });

  return new Response(JSON.stringify(problem), {
    status,
    headers: {
      'content-type': 'application/problem+json',
      'cache-control': 'no-store',
      'x-request-id': problem.requestId,
    },
  });
}
