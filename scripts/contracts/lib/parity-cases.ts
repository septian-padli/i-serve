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

const authoredCases: DtoParityCase[] = [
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
