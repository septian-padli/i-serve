import {
  problemSchema,
  type Problem,
  type ProblemCode,
} from '../../contracts/dto';

export type ProblemStatus =
  | 400
  | 401
  | 403
  | 404
  | 405
  | 409
  | 412
  | 413
  | 415
  | 422
  | 428
  | 429
  | 500
  | 503;

const TITLES: Record<ProblemStatus, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  409: 'Conflict',
  412: 'Precondition Failed',
  413: 'Content Too Large',
  415: 'Unsupported Media Type',
  422: 'Unprocessable Content',
  428: 'Precondition Required',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  503: 'Service Unavailable',
};

export interface ProblemResponseOptions {
  type?: string;
  issues?: Problem['issues'];
  headers?: Record<string, string>;
}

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
  status: ProblemStatus,
  code: ProblemCode,
  detail: string,
  options?: ProblemResponseOptions,
): Response {
  const problem = problemSchema.parse({
    type: options?.type ?? 'about:blank',
    title: TITLES[status] ?? 'Error',
    status,
    code,
    detail,
    instance: new URL(request.url).pathname,
    requestId: requestIdFrom(request),
    ...(options?.issues && options.issues.length > 0
      ? { issues: options.issues }
      : {}),
  });

  return new Response(JSON.stringify(problem), {
    status,
    headers: {
      ...(options?.headers ?? {}),
      'content-type': 'application/problem+json',
      'cache-control': 'no-store',
      'x-request-id': problem.requestId,
    },
  });
}
