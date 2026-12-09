/**
 * Safe request fields for structured logs. Deliberately excludes the body,
 * query string and headers; correlation comes from the request identifier.
 */
export interface RequestLogContext {
  requestId: string;
  method: string;
  path: string;
}

export function requestLogContext(
  request: Request,
  requestId: string,
): RequestLogContext {
  return {
    requestId,
    method: request.method,
    path: new URL(request.url).pathname,
  };
}
