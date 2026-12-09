const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/**
 * Reuses a well-formed correlation header from the caller, otherwise generates
 * one. Values that could break log or header formatting are discarded.
 */
export function resolveRequestId(request: Request): string {
  const candidate = request.headers.get('x-request-id')?.trim();
  if (candidate && REQUEST_ID_PATTERN.test(candidate)) {
    return candidate;
  }
  return crypto.randomUUID();
}
