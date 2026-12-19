import { z } from 'zod';

/**
 * Runtime mirrors for the JSON Schema formats used by scoped DTOs.
 *
 * The predicates are differential-tested against the pinned Ajv 2020 /
 * ajv-formats 3.0.1 full formats (the repository's reference validator).
 * JSON Schema remains authoritative; Ajv is never a runtime dependency.
 * Unknown characters, malformed percent octets and broken IP literals are
 * rejected instead of being accepted by a broad "no whitespace" regex.
 */

const ipv6 = z.ipv6();

const INVALID_PERCENT = /%(?![0-9A-Fa-f]{2})/;
const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;
const IPV_FUTURE = /^[Vv][0-9A-Fa-f]+\.[A-Za-z0-9\-._~!$&'()*+,;=:]+$/;
const PATH_CHARS = /^[A-Za-z0-9\-._~!$&'()*+,;=:@/]*$/;
const QUERY_CHARS = /^[A-Za-z0-9\-._~!$&'()*+,;=:@/?]*$/;
const FRAGMENT_CHARS = /^[A-Za-z0-9\-._~!$&'()*+,;=:@/?]*$/;
const AUTHORITY_CHARS = /^[A-Za-z0-9\-._~!$&'()*+,;=:@]*$/;
const PORT_DIGITS = /^[0-9]*$/;

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME =
  /^(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)(z|([+-])(\d{2})(?::?(\d{2}))?)?$/i;
const DATE_TIME_SEPARATOR = /t|\s/i;

/** Replace valid percent octets so component character sets ignore the '%'. */
function withoutPercentOctets(value: string): string {
  return value.replace(/%[0-9A-Fa-f]{2}/g, 'x');
}

function isAuthority(value: string): boolean {
  const decoded = withoutPercentOctets(value);
  if (!decoded.startsWith('[')) return AUTHORITY_CHARS.test(decoded);

  const close = decoded.indexOf(']');
  if (close < 0) return false;
  const literal = decoded.slice(1, close);
  const remainder = decoded.slice(close + 1);
  if (remainder !== '') {
    if (!remainder.startsWith(':') || !PORT_DIGITS.test(remainder.slice(1))) {
      return false;
    }
  }
  return ipv6.safeParse(literal).success || IPV_FUTURE.test(literal);
}

function isUriReference(value: string): boolean {
  if (/[\s\\]/.test(value) || INVALID_PERCENT.test(value)) return false;

  const hashIndex = value.indexOf('#');
  const fragment = hashIndex < 0 ? '' : value.slice(hashIndex + 1);
  const beforeFragment = hashIndex < 0 ? value : value.slice(0, hashIndex);
  if (fragment.includes('#')) return false;
  if (!FRAGMENT_CHARS.test(withoutPercentOctets(fragment))) return false;

  const queryIndex = beforeFragment.indexOf('?');
  const query = queryIndex < 0 ? '' : beforeFragment.slice(queryIndex + 1);
  const hierarchical =
    queryIndex < 0 ? beforeFragment : beforeFragment.slice(0, queryIndex);
  if (!QUERY_CHARS.test(withoutPercentOctets(query))) return false;

  const scheme = SCHEME.exec(hierarchical);
  const rest =
    scheme === null ? hierarchical : hierarchical.slice(scheme[0].length);

  if (!rest.startsWith('//')) {
    return PATH_CHARS.test(withoutPercentOctets(rest));
  }

  const slash = rest.indexOf('/', 2);
  const authority = slash < 0 ? rest.slice(2) : rest.slice(2, slash);
  const path = slash < 0 ? '' : rest.slice(slash);
  return isAuthority(authority) && PATH_CHARS.test(withoutPercentOctets(path));
}

function isUri(value: string): boolean {
  if (!SCHEME.test(value)) return false;
  const hashIndex = value.indexOf('#');
  const beforeFragment = hashIndex < 0 ? value : value.slice(0, hashIndex);
  const queryIndex = beforeFragment.indexOf('?');
  const hierarchical =
    queryIndex < 0 ? beforeFragment : beforeFragment.slice(0, queryIndex);
  // The reference requires a non-empty hierarchical part after the scheme.
  const scheme = SCHEME.exec(hierarchical);
  if (scheme === null || hierarchical.length === scheme[0].length) return false;
  return isUriReference(value);
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

const DAYS_IN_MONTH = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function isDate(value: string): boolean {
  const match = DATE.exec(value);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const maxDay = month === 2 && isLeapYear(year) ? 29 : DAYS_IN_MONTH[month];
  return month >= 1 && month <= 12 && day >= 1 && day <= maxDay;
}

function isTime(value: string): boolean {
  const match = TIME.exec(value);
  if (match === null) return false;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3]);
  const zone = match[4];
  const zoneSign = match[5] === '-' ? -1 : 1;
  const zoneHour = Number(match[6] ?? 0);
  const zoneMinute = Number(match[7] ?? 0);

  if (zoneHour > 23 || zoneMinute > 59 || zone === undefined) return false;
  if (hour <= 23 && minute <= 59 && second < 60) return true;

  // Leap-second allowance: 23:59:60 in UTC, expressed in any valid offset.
  const utcMinute = minute - zoneMinute * zoneSign;
  const utcHour = hour - zoneHour * zoneSign - (utcMinute < 0 ? 1 : 0);
  return (
    (utcHour === 23 || utcHour === -1) &&
    (utcMinute === 59 || utcMinute === -1) &&
    second < 61
  );
}

function isDateTime(value: string): boolean {
  const parts = value.split(DATE_TIME_SEPARATOR);
  return parts.length === 2 && isDate(parts[0]) && isTime(parts[1]);
}

const EMAIL =
  /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i;

export function uriReference() {
  return z
    .string()
    .refine(isUriReference, { message: 'Invalid URI reference' });
}

export function uri() {
  return z.string().refine(isUri, { message: 'Invalid URI' });
}

export function date() {
  return z.string().refine(isDate, { message: 'Invalid date' });
}

export function dateTime() {
  return z.string().refine(isDateTime, { message: 'Invalid date-time' });
}

export function email() {
  return z.string().refine((value) => EMAIL.test(value), {
    message: 'Invalid email address',
  });
}
