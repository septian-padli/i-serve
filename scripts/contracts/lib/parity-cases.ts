import {
  ASSESSMENT_SOURCE_ID,
  CLIENT_EVENT_SOURCE_ID,
  CONNECTION_TICKET_SOURCE_ID,
  CONVERSATION_SESSION_SOURCE_ID,
  CURRENT_USER_SOURCE_ID,
  DIMENSION_RESULT_SOURCE_ID,
  HEALTH_SOURCE_ID,
  HISTORY_PAGE_SOURCE_ID,
  NORMALIZED_SPEECH_EVIDENCE_SOURCE_ID,
  PROBLEM_SOURCE_ID,
  PROVIDER_JUDGMENT_SOURCE_ID,
  RESULT_DETAIL_SOURCE_ID,
  SERVER_EVENT_SOURCE_ID,
  SESSION_CREATE_SOURCE_ID,
  SESSION_FINISH_SOURCE_ID,
  SESSION_STATUS_SOURCE_ID,
  assessmentSchema,
  clientEventSchema,
  connectionTicketSchema,
  conversationSessionSchema,
  currentUserSchema,
  dimensionResultSchema,
  healthSchema,
  historyPageSchema,
  normalizedSpeechEvidenceSchema,
  problemSchema,
  providerJudgmentSchema,
  resultDetailSchema,
  serverEventSchema,
  sessionCreateSchema,
  sessionFinishSchema,
  sessionStatusSchema,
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
  sessionCreate: sessionCreateSchema,
  sessionStatus: sessionStatusSchema,
  conversationSession: conversationSessionSchema,
  sessionFinish: sessionFinishSchema,
  historyPage: historyPageSchema,
  connectionTicket: connectionTicketSchema,
  clientEvent: clientEventSchema,
  serverEvent: serverEventSchema,
  providerJudgment: providerJudgmentSchema,
  normalizedSpeechEvidence: normalizedSpeechEvidenceSchema,
  assessment: assessmentSchema,
  dimensionResult: dimensionResultSchema,
  resultDetail: resultDetailSchema,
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

  // Session, Conversation, Realtime & Assessment parity cases
  {
    dto: 'sessionCreate',
    schemaId: SESSION_CREATE_SOURCE_ID,
    data: {
      unitSlug: 'create',
      scenarioSlug: 'reservation',
      activityType: 'conversation',
    },
    expectedValid: false,
    note: 'reserved slug "create" rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'sessionStatus',
    schemaId: SESSION_STATUS_SOURCE_ID,
    data: {
      sessionSlug: 'ses-ABCDEFGHIJKLMNOPQRSTUV',
      activityType: 'conversation',
      interactionStatus: 'finished',
      endReason: 'manual_finish',
      assessmentStatus: 'pending',
      feedbackStatus: 'pending',
      stateRevision: '3',
      startedAt: '2026-12-09T00:00:00Z',
      endedAt: '2026-12-09T00:05:00Z',
      createdAt: '2026-12-09T00:00:00Z',
      updatedAt: '2026-12-09T00:05:00Z',
      pollAfterMs: 1000,
    },
    expectedValid: true,
    note: 'finished conversation with pending assessment',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'sessionStatus',
    schemaId: SESSION_STATUS_SOURCE_ID,
    data: {
      sessionSlug: 'ses-ABCDEFGHIJKLMNOPQRSTUV',
      activityType: 'conversation',
      interactionStatus: 'active',
      endReason: null,
      assessmentStatus: null,
      feedbackStatus: 'pending',
      stateRevision: '1',
      startedAt: '2026-12-09T00:00:00Z',
      endedAt: null,
      createdAt: '2026-12-09T00:00:00Z',
      updatedAt: '2026-12-09T00:00:00Z',
      pollAfterMs: null,
    },
    expectedValid: false,
    note: 'feedbackStatus must be null when assessmentStatus is null',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'conversationSession',
    schemaId: CONVERSATION_SESSION_SOURCE_ID,
    data: {
      activityType: 'conversation',
      summary: {
        status: {
          sessionSlug: 'ses-ABCDEFGHIJKLMNOPQRSTUV',
          activityType: 'conversation',
          interactionStatus: 'created',
          endReason: null,
          assessmentStatus: null,
          feedbackStatus: null,
          stateRevision: '0',
          startedAt: null,
          endedAt: null,
          createdAt: '2026-12-09T00:00:00Z',
          updatedAt: '2026-12-09T00:00:00Z',
          pollAfterMs: null,
        },
        unitSlug: 'synthetic-foundation-unit',
        scenarioSlug: 'synthetic-demo-scenario',
        unitTitle: '[SYNTHETIC] Foundation Unit',
        scenarioTitle: '[SYNTHETIC] Demo Scenario',
        finalScore: null,
      },
      versions: {
        unitVersion: 1,
        scenarioVersion: 1,
        configurationVersion: 1,
        aiConfigurationVersionId: '019b0000-0000-7000-8000-000000000001',
        rubricVersionId: '019b0000-0000-7000-8000-000000000002',
      },
      progress: {
        initiator: 'ai',
        studentTurnCount: 0,
        interruptionCount: 0,
        objectiveProgress: [{ key: 'greet', status: 'pending' }],
      },
    },
    expectedValid: true,
    note: 'conversation session baseline',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'conversationSession',
    schemaId: CONVERSATION_SESSION_SOURCE_ID,
    data: {
      activityType: 'activity',
      summary: {
        status: {
          sessionSlug: 'ses-ABCDEFGHIJKLMNOPQRSTUV',
          activityType: 'conversation',
          interactionStatus: 'created',
          endReason: null,
          assessmentStatus: null,
          feedbackStatus: null,
          stateRevision: '0',
          startedAt: null,
          endedAt: null,
          createdAt: '2026-12-09T00:00:00Z',
          updatedAt: '2026-12-09T00:00:00Z',
          pollAfterMs: null,
        },
        unitSlug: 'synthetic-foundation-unit',
        scenarioSlug: 'synthetic-demo-scenario',
        unitTitle: '[SYNTHETIC] Foundation Unit',
        scenarioTitle: '[SYNTHETIC] Demo Scenario',
        finalScore: null,
      },
      versions: {
        unitVersion: 1,
        scenarioVersion: 1,
        configurationVersion: 1,
        aiConfigurationVersionId: '019b0000-0000-7000-8000-000000000001',
        rubricVersionId: '019b0000-0000-7000-8000-000000000002',
      },
      progress: {
        initiator: 'ai',
        studentTurnCount: 0,
        interruptionCount: 0,
        objectiveProgress: null,
      },
    },
    expectedValid: false,
    note: 'conversationSession rejects non-conversation activityType',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'sessionFinish',
    schemaId: SESSION_FINISH_SOURCE_ID,
    data: {},
    expectedValid: true,
    note: 'empty finish payload',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'sessionFinish',
    schemaId: SESSION_FINISH_SOURCE_ID,
    data: { endReason: 'manual_finish' },
    expectedValid: false,
    note: 'caller cannot supply endReason',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'historyPage',
    schemaId: HISTORY_PAGE_SOURCE_ID,
    data: {
      items: [],
      pagination: { nextCursor: null, hasMore: false },
    },
    expectedValid: true,
    note: 'empty history page',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'historyPage',
    schemaId: HISTORY_PAGE_SOURCE_ID,
    data: {
      items: [],
      pagination: { nextCursor: 123, hasMore: false },
    },
    expectedValid: false,
    note: 'non-string nextCursor rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'connectionTicket',
    schemaId: CONNECTION_TICKET_SOURCE_ID,
    data: {
      url: 'wss://example.invalid/ws/v1/conversation/ses-ABCDEFGHIJKLMNOPQRSTUV',
      ticket: 'abcdefghijklmnopqrstuvwxyz012345',
      expiresAt: '2026-12-09T00:01:00Z',
      protocolVersion: '1.0',
    },
    expectedValid: true,
    note: 'valid connection ticket',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'connectionTicket',
    schemaId: CONNECTION_TICKET_SOURCE_ID,
    data: {
      url: '/ws/v1/conversation/ses-ABCDEFGHIJKLMNOPQRSTUV',
      ticket: 'short',
      expiresAt: '2026-12-09T00:01:00Z',
      protocolVersion: '1.0',
    },
    expectedValid: false,
    note: 'relative url and short ticket rejected',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'normalizedSpeechEvidence',
    schemaId: NORMALIZED_SPEECH_EVIDENCE_SOURCE_ID,
    data: {
      sessionId: '019b0000-0000-7000-8000-000000000001',
      aiConfigurationVersionId: '019b0000-0000-7000-8000-000000000002',
      source: {
        kind: 'conversation',
        conversationSessionId: '019b0000-0000-7000-8000-000000000001',
      },
      segmentNo: 1,
      status: 'valid',
      provider: 'azure',
      actualModel: 'azure-speech-v1',
      locale: 'en-US',
      assessmentMode: 'unscripted',
      metrics: {
        accuracyScore: '85.5',
        fluencyScore: '82',
        completenessScore: null,
        prosodyScore: '80',
        pronunciationScore: '83',
        words: [],
      },
      audioDurationMs: '4200',
      failureCode: null,
    },
    expectedValid: true,
    note: 'valid conversation speech evidence',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'normalizedSpeechEvidence',
    schemaId: NORMALIZED_SPEECH_EVIDENCE_SOURCE_ID,
    data: {
      sessionId: '019b0000-0000-7000-8000-000000000001',
      aiConfigurationVersionId: '019b0000-0000-7000-8000-000000000002',
      source: {
        kind: 'conversation',
        conversationSessionId: '019b0000-0000-7000-8000-000000000001',
      },
      segmentNo: 1,
      status: 'technical_failed',
      provider: 'azure',
      actualModel: null,
      locale: 'en-US',
      assessmentMode: 'unscripted',
      metrics: {
        accuracyScore: '85.5',
        fluencyScore: '82',
        completenessScore: null,
        prosodyScore: null,
        pronunciationScore: '83',
        words: [],
      },
      audioDurationMs: '4200',
      failureCode: null,
    },
    expectedValid: false,
    note: 'technical_failed speech evidence forbids metrics and requires failureCode',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'resultDetail',
    schemaId: RESULT_DETAIL_SOURCE_ID,
    data: {
      session: {
        status: {
          sessionSlug: 'ses-ABCDEFGHIJKLMNOPQRSTUV',
          activityType: 'conversation',
          interactionStatus: 'finished',
          endReason: 'manual_finish',
          assessmentStatus: 'completed',
          feedbackStatus: 'completed',
          stateRevision: '2',
          startedAt: '2026-12-09T00:00:00Z',
          endedAt: '2026-12-09T00:03:00Z',
          createdAt: '2026-12-09T00:00:00Z',
          updatedAt: '2026-12-09T00:03:05Z',
          pollAfterMs: null,
        },
        unitSlug: 'synthetic-foundation-unit',
        scenarioSlug: 'synthetic-demo-scenario',
        unitTitle: '[SYNTHETIC] Foundation Unit',
        scenarioTitle: '[SYNTHETIC] Demo Scenario',
        finalScore: '60.833333',
      },
      versions: {
        unitVersion: 1,
        scenarioVersion: 1,
        configurationVersion: 1,
        aiConfigurationVersionId: '019b0000-0000-7000-8000-000000000001',
        rubricVersionId: '019b0000-0000-7000-8000-000000000002',
      },
      assessment: {
        status: 'completed',
        finalScore: '60.833333',
        weightedMean: '3.65',
        cefrLevel: 'B2',
        feedbackStatus: 'completed',
        feedback: 'Synthetic feedback.',
        feedbackLanguage: 'en',
        assessedAt: '2026-12-09T00:03:05Z',
        dimensions: [],
      },
      speechMetrics: [],
      activityQuestions: [],
      vocabItems: [],
      provenance: {
        rubricLabel: '[SYNTHETIC] Conversation Rubric',
        rubricVersion: 1,
        aiConfigurationVersion: 1,
        capabilities: [
          {
            capability: 'evaluation',
            provider: 'google',
            model: 'synthetic-model',
          },
        ],
      },
    },
    expectedValid: true,
    note: 'completed conversation result detail',
    origin: 'tests/contracts authored case',
  },
  {
    dto: 'resultDetail',
    schemaId: RESULT_DETAIL_SOURCE_ID,
    data: {
      session: {
        status: {
          sessionSlug: 'ses-ABCDEFGHIJKLMNOPQRSTUV',
          activityType: 'conversation',
          interactionStatus: 'finished',
          endReason: 'manual_finish',
          assessmentStatus: null,
          feedbackStatus: null,
          stateRevision: '2',
          startedAt: '2026-12-09T00:00:00Z',
          endedAt: '2026-12-09T00:03:00Z',
          createdAt: '2026-12-09T00:00:00Z',
          updatedAt: '2026-12-09T00:03:05Z',
          pollAfterMs: 1000,
        },
        unitSlug: 'synthetic-foundation-unit',
        scenarioSlug: 'synthetic-demo-scenario',
        unitTitle: '[SYNTHETIC] Foundation Unit',
        scenarioTitle: '[SYNTHETIC] Demo Scenario',
        finalScore: null,
      },
      versions: {
        unitVersion: 1,
        scenarioVersion: 1,
        configurationVersion: 1,
        aiConfigurationVersionId: '019b0000-0000-7000-8000-000000000001',
        rubricVersionId: '019b0000-0000-7000-8000-000000000002',
      },
      assessment: null,
      speechMetrics: [],
      activityQuestions: [],
      vocabItems: [],
      provenance: {
        rubricLabel: '[SYNTHETIC] Conversation Rubric',
        rubricVersion: 1,
        aiConfigurationVersion: 1,
        capabilities: [
          {
            capability: 'evaluator',
            provider: 'google',
            model: null,
          },
        ],
      },
    },
    expectedValid: false,
    note: 'raw DB capability name "evaluator" rejected in ResultProvenance',
    origin: 'tests/contracts authored case',
  },
];

const SCHEMA_TO_DTO: Record<string, DtoName> = {
  [PROBLEM_SOURCE_ID]: 'problem',
  [SESSION_CREATE_SOURCE_ID]: 'sessionCreate',
  [SESSION_STATUS_SOURCE_ID]: 'sessionStatus',
  [CLIENT_EVENT_SOURCE_ID]: 'clientEvent',
  [SERVER_EVENT_SOURCE_ID]: 'serverEvent',
  [PROVIDER_JUDGMENT_SOURCE_ID]: 'providerJudgment',
  [DIMENSION_RESULT_SOURCE_ID]: 'dimensionResult',
  [ASSESSMENT_SOURCE_ID]: 'assessment',
};

/**
 * Canonical fixtures for scoped DTOs are reused verbatim. Authored cases cover
 * canonical keywords that the historical fixture set does not exercise
 * (required keys, additionalProperties, formats, ranges, nullability).
 */
export function loadDtoParityCases(): DtoParityCase[] {
  const canonical = loadFixtures().flatMap((fixture) => {
    const dto = SCHEMA_TO_DTO[fixture.schemaId];
    if (!dto) return [];
    return [
      {
        dto,
        schemaId: fixture.schemaId,
        data: fixture.data,
        expectedValid: fixture.expectedValid,
        note: `canonical fixture ${fixture.kind}`,
        origin: fixture.file,
      } satisfies DtoParityCase,
    ];
  });
  return [...authoredCases, ...canonical];
}
