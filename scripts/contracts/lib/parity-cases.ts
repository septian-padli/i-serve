import {
  CURRENT_USER_SOURCE_ID,
  HEALTH_SOURCE_ID,
  PROBLEM_SOURCE_ID,
  currentUserSchema,
  healthSchema,
  problemSchema,
} from '../../../src/contracts/dto';
import type { DtoName } from '../../../src/contracts/dto';
import type { ZodType } from 'zod';
import { loadFixtures } from './validation';

export interface DtoParityCase {
  dto: DtoName;
  schemaId: string;
  data: unknown;
  expectedValid: boolean;
  note: string;
  origin: string;
}

export const dtoValidators: Record<DtoName, ZodType> = {
  currentUser: currentUserSchema,
  health: healthSchema,
  problem: problemSchema,
};

const validProfile = {
  slug: 'usr-0123456789abcdefghijkl',
  name: 'Synthetic Learner',
  email: 'learner@example.invalid',
  image: null,
  role: 'student',
  status: 'active',
  preferredLocale: 'id',
  createdAt: '2026-12-09T00:00:00Z',
  updatedAt: '2026-12-09T00:00:00.123Z',
};

function profileCase(
  note: string,
  data: unknown,
  expectedValid: boolean,
  origin = 'tests/contracts authored case',
): DtoParityCase {
  return {
    dto: 'currentUser',
    schemaId: CURRENT_USER_SOURCE_ID,
    data,
    expectedValid,
    note,
    origin,
  };
}

function healthCase(
  note: string,
  data: unknown,
  expectedValid: boolean,
): DtoParityCase {
  return {
    dto: 'health',
    schemaId: HEALTH_SOURCE_ID,
    data,
    expectedValid,
    note,
    origin: 'tests/contracts authored case',
  };
}

function problemCase(
  note: string,
  data: unknown,
  expectedValid: boolean,
): DtoParityCase {
  return {
    dto: 'problem',
    schemaId: PROBLEM_SOURCE_ID,
    data,
    expectedValid,
    note,
    origin: 'tests/contracts authored case',
  };
}

const validProblem = {
  type: '/problems/content-not-available',
  title: 'Content unavailable',
  status: 409,
  code: 'CONTENT_NOT_AVAILABLE',
  requestId: 'synthetic-request',
};

type FormatCase = [note: string, value: string, expectedValid: boolean];

const imageUriCases: FormatCase[] = [
  ['http absolute', 'http://example.invalid/avatar.png', true],
  [
    'https with port, query and fragment',
    'https://example.invalid:8443/a/b?x=1#frag',
    true,
  ],
  ['mailto', 'mailto:learner@example.invalid', true],
  ['asset urn', 'urn:iserve:asset:01HZZZZZZZZZZZZZZZZZZZZZZZ', true],
  ['contract urn', 'urn:iserve:contract:1:Profile', true],
  ['ftp', 'ftp://example.invalid/file.txt', true],
  ['tag', 'tag:example.invalid,2026:asset', true],
  ['ipv6 host', 'http://[2001:db8::1]/avatar.png', true],
  ['compressed ipv6 host', 'http://[::1]/', true],
  ['ipvfuture host', 'http://[v1.fe80::]/', true],
  ['uppercase scheme and host', 'HTTP://EXAMPLE.INVALID/A', true],
  ['userinfo', 'https://user:pass@example.invalid/avatar.png', true],
  ['empty authority accepted by reference', 'http://', true],
  ['malformed percent escape', 'https://example.invalid/%ZZ', false],
  ['truncated percent escape', 'https://example.invalid/%2', false],
  ['unclosed ipv6 literal', 'http://[::1', false],
  ['invalid ipv6 literal', 'http://[gg::1]/', false],
  ['trailing bytes after ipv6', 'http://[2001:db8::1]extra/', false],
  ['empty ipv6 literal', 'http://[]', false],
  ['unclosed empty literal', 'http://[', false],
  ['stray closing bracket', 'http://]', false],
  ['non-numeric port after literal', 'http://[::1]:abc/', false],
  ['scheme without payload', 'mailto:', false],
  ['urn without payload', 'urn:', false],
  ['relative path is not a URI', '/relative.png', false],
  ['relative reference is not a URI', 'relative/path', false],
  ['host with whitespace', 'http://exa mple.com', false],
];

const relativeUriCases: FormatCase[] = [
  ['absolute path', '/problems/validation-failed', true],
  ['relative path', 'problems/validation-failed', true],
  ['query only', '?requestId=synthetic', true],
  ['fragment only', '#validation', true],
  ['empty reference', '', true],
  ['network-path reference', '//example.invalid/path', true],
  ['dot segments', '../problems/validation-failed', true],
  ['urn absolute', 'urn:iserve:problem:validation', true],
  ['https absolute', 'https://example.invalid/problems/x', true],
  ['mailto absolute', 'mailto:ops@example.invalid', true],
  ['malformed percent escape', '%ZZ', false],
  ['truncated percent escape', 'a%2', false],
  ['unclosed ipv6 literal', 'http://[::1', false],
  ['invalid ipv6 literal', 'http://[gg::1]/', false],
  ['empty ipv6 literal', 'http://[]', false],
  ['backslash', 'a\\b', false],
  ['host with whitespace', 'http://exa mple', false],
  ['multiple fragments', 'a#b#c', false],
  ['trailing bytes after ipv6', 'http://[2001:db8::1]extra/', false],
];

const emailCases: FormatCase[] = [
  ['baseline', 'learner@example.invalid', true],
  ['uppercase', 'USER@EXAMPLE.COM', true],
  ['plus tag', 'user.name+tag@example.co.uk', true],
  ['underscore local part', 'user_name@example.com', true],
  ['single-character tld', 'a@b.c', true],
  ['hyphenated label', 'a@b.c-d', true],
  ['subdomain', 'user@sub.example.com', true],
  ['trailing hyphen in label', 'user@example-.com', false],
  ['leading hyphen in label', 'user@-example.com', false],
  ['consecutive dots in local part', 'user..dot@example.com', false],
  ['leading dot in local part', '.user@example.com', false],
  ['trailing dot in local part', 'user.@example.com', false],
  ['empty domain label', 'user@example..com', false],
  ['trailing domain dot', 'user@example.com.', false],
  ['single-label domain', 'user@localhost', false],
  ['domain without dot', 'a@b', false],
  ['quoted local part', '"user"@example.com', false],
  ['non-ascii local part', 'üser@example.com', false],
  ['ip literal domain', 'user@[127.0.0.1]', false],
  ['double at sign', 'user@@example.com', false],
];

const dateTimeCases: FormatCase[] = [
  ['utc zulu', '2026-12-09T00:00:00Z', true],
  ['lowercase t and z', '2026-12-09t00:00:00z', true],
  ['positive colon offset', '2026-12-09T00:00:00+07:00', true],
  ['negative colon offset', '2026-12-09T00:00:00-05:30', true],
  ['nanosecond fraction', '2026-12-09T00:00:00.123456789Z', true],
  ['leap second utc', '2026-12-09T23:59:60Z', true],
  ['leap second zero offset', '2026-12-09T23:59:60+00:00', true],
  ['leap day', '2024-02-29T00:00:00Z', true],
  ['space separator accepted by reference', '2026-12-09 00:00:00Z', true],
  ['compact positive offset', '2026-12-09T00:00:00+0700', true],
  ['hour-only offset', '2026-12-09T00:00:00+07', true],
  ['compact negative offset', '2026-12-09T00:00:00-0700', true],
  ['missing offset', '2026-12-09T00:00:00', false],
  ['date only', '2026-12-09', false],
  ['invalid month', '2026-13-01T00:00:00Z', false],
  ['non-leap february', '2026-02-29T00:00:00Z', false],
  ['hour 24', '2026-12-09T24:00:00Z', false],
  ['minute 60', '2026-12-09T00:60:00Z', false],
  ['second 61', '2026-12-09T00:00:61Z', false],
  ['empty fraction', '2026-12-09T00:00:00.Z', false],
  ['offset hour out of range', '2026-12-09T00:00:00+24:00', false],
  ['offset minute out of range', '2026-12-09T00:00:00+07:60', false],
  ['non-padded date', '2026-1-1T00:00:00Z', false],
  ['missing seconds', '2026-12-09T00:00Z', false],
  ['comma fraction', '2026-12-09T00:00:00,123Z', false],
];

const authoredCases: DtoParityCase[] = [
  ...imageUriCases.map(([note, image, expectedValid]) =>
    profileCase(
      `image format: ${note}`,
      { ...validProfile, image },
      expectedValid,
    ),
  ),
  ...emailCases.map(([note, email, expectedValid]) =>
    profileCase(
      `email format: ${note}`,
      { ...validProfile, email },
      expectedValid,
    ),
  ),
  ...dateTimeCases.map(([note, createdAt, expectedValid]) =>
    profileCase(
      `date-time format: ${note}`,
      { ...validProfile, createdAt },
      expectedValid,
    ),
  ),
  ...relativeUriCases.map(([note, type, expectedValid]) =>
    problemCase(
      `uri-reference format: ${note}`,
      { ...validProblem, type },
      expectedValid,
    ),
  ),
  profileCase('current user baseline', validProfile, true),
  profileCase(
    'current user with image and locale',
    {
      ...validProfile,
      image: 'https://example.invalid/avatar.png',
      preferredLocale: 'en',
    },
    true,
  ),
  profileCase(
    'current user with opaque image URI',
    { ...validProfile, image: 'urn:iserve:asset:01HZZZZZZZZZZZZZZZZZZZZZZZ' },
    true,
  ),
  profileCase(
    'current user with offset date-time',
    { ...validProfile, createdAt: '2026-12-09T00:00:00+07:00' },
    true,
  ),
  profileCase(
    'lecturer inactive',
    { ...validProfile, role: 'lecturer', status: 'inactive' },
    true,
  ),
  profileCase(
    'missing required field',
    { ...validProfile, updatedAt: undefined },
    false,
  ),
  profileCase(
    'unknown privilege field',
    { ...validProfile, isAdmin: true },
    false,
  ),
  profileCase(
    'invalid slug pattern',
    { ...validProfile, slug: 'usr-short' },
    false,
  ),
  profileCase('unknown role', { ...validProfile, role: 'admin' }, false),
  profileCase('non-string image', { ...validProfile, image: 42 }, false),
  profileCase(
    'relative image is not a URI',
    { ...validProfile, image: '/avatar.png' },
    false,
  ),
  profileCase(
    'invalid email',
    { ...validProfile, email: 'not-an-email' },
    false,
  ),
  profileCase(
    'unknown locale',
    { ...validProfile, preferredLocale: 'fr' },
    false,
  ),
  profileCase(
    'date-only timestamp',
    { ...validProfile, createdAt: '2026-12-09' },
    false,
  ),
  profileCase(
    'date-time without offset',
    { ...validProfile, createdAt: '2026-12-09T00:00:00' },
    false,
  ),
  profileCase('empty name', { ...validProfile, name: '' }, false),
  profileCase('unknown status', { ...validProfile, status: 'pending' }, false),

  healthCase('healthy', { status: 'ok' }, true),
  healthCase('unavailable', { status: 'unavailable' }, true),
  healthCase('missing status', {}, false),
  healthCase('unknown status', { status: 'degraded' }, false),
  healthCase('extra key', { status: 'ok', details: 'database' }, false),
  healthCase('non-string status', { status: true }, false),

  problemCase(
    'rich validation problem',
    {
      ...validProblem,
      type: '/problems/validation-failed',
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Request validation failed',
      instance: '/api/v1/me',
      issues: [
        { path: '/name', code: 'REQUIRED', message: 'Name is required' },
      ],
    },
    true,
  ),
  problemCase(
    'opaque problem type',
    {
      ...validProblem,
      type: 'urn:iserve:problem:validation',
    },
    true,
  ),
  problemCase('status below range', { ...validProblem, status: 399 }, false),
  problemCase('status above range', { ...validProblem, status: 600 }, false),
  problemCase('non-integer status', { ...validProblem, status: 409.5 }, false),
  problemCase(
    'missing request id',
    { ...validProblem, requestId: undefined },
    false,
  ),
  problemCase(
    'unknown error code',
    { ...validProblem, code: 'SOMETHING_ELSE' },
    false,
  ),
  problemCase('empty detail', { ...validProblem, detail: '' }, false),
  problemCase('empty request id', { ...validProblem, requestId: '' }, false),
  problemCase(
    'type with whitespace',
    { ...validProblem, type: 'not a uri' },
    false,
  ),
  problemCase(
    'issue with extra key',
    {
      ...validProblem,
      issues: [
        {
          path: '/name',
          code: 'REQUIRED',
          message: 'Name is required',
          debug: 'x',
        },
      ],
    },
    false,
  ),
  problemCase(
    'issue missing message',
    {
      ...validProblem,
      issues: [{ path: '/name', code: 'REQUIRED' }],
    },
    false,
  ),
];

/**
 * Canonical fixtures for scoped DTOs are reused verbatim. Authored cases cover
 * canonical keywords that the historical fixture set does not exercise
 * (required keys, additionalProperties, formats, ranges, nullability).
 */
export function loadDtoParityCases(): DtoParityCase[] {
  const canonical = loadFixtures()
    .filter((fixture) => fixture.schemaId === PROBLEM_SOURCE_ID)
    .map((fixture) => ({
      dto: 'problem' as const,
      schemaId: fixture.schemaId,
      data: fixture.data,
      expectedValid: fixture.expectedValid,
      note: `canonical fixture ${fixture.kind}`,
      origin: fixture.file,
    }));
  return [...authoredCases, ...canonical];
}
