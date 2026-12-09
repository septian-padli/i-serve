import { z } from 'zod';

/**
 * Conservative RFC 3986 equivalents for the canonical JSON Schema formats.
 * JSON Schema remains authoritative; tests/contracts/dto-parity.test.ts checks
 * these validators against the Ajv reference on positive and negative cases.
 */
const URI_REFERENCE =
  /^(?:[A-Za-z][A-Za-z0-9+.-]*:)?(?:\/\/[^\s\\]*)?[^\s\\#]*(?:#[^\s\\]*)?$/;
const URI = /^[A-Za-z][A-Za-z0-9+.-]*:(?:\/\/[^\s\\]*|[^\s\\]*)$/;

export function uriReference() {
  return z.string().refine((value) => URI_REFERENCE.test(value), {
    message: 'Invalid URI reference',
  });
}

export function uri() {
  return z
    .string()
    .refine((value) => URI.test(value), { message: 'Invalid URI' });
}

export function dateTime() {
  return z.iso.datetime({ offset: true });
}

export function email() {
  return z.email();
}
