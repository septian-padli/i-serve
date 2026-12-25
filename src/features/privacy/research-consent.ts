import { and, desc, eq } from 'drizzle-orm';
import { uuidV7Schema } from '../../contracts/dto';
import {
  researchConsents,
  userProfiles,
  type DatabaseClient,
} from '../../infrastructure/database/client';
import type { DomainFailure } from '../conversation/policy-gate';
type SelectDb = Pick<DatabaseClient['db'], 'select'>;
type WriteDb = Pick<DatabaseClient['db'], 'select' | 'insert'>;
export const RESEARCH_CONSENT_POLICY_VERSION_ENV =
  'RESEARCH_CONSENT_POLICY_VERSION';
export const RESEARCH_CONSENT_POLICY_TEXT_EN_ENV =
  'RESEARCH_CONSENT_POLICY_TEXT_EN';
export const RESEARCH_CONSENT_POLICY_TEXT_ID_ENV =
  'RESEARCH_CONSENT_POLICY_TEXT_ID';
export const RESEARCH_CONSENT_DECISIONS = ['granted', 'withdrawn'] as const;
export type ResearchConsentDecision =
  (typeof RESEARCH_CONSENT_DECISIONS)[number];
export const RESEARCH_CONSENT_SCOPES = ['protected_processing'] as const;
export type ResearchConsentScope = (typeof RESEARCH_CONSENT_SCOPES)[number];
/** Scope required before any real-participant protected processing. */
export const PROTECTED_PROCESSING_CONSENT_SCOPE: ResearchConsentScope =
  'protected_processing';
const MAX_VERSION_LENGTH = 120;
const MAX_RECORDED_BY_LENGTH = 120;

/**
 * UUID syntax guard before any SQL cast. Malformed subjects must never reach
 * PostgreSQL `uuid` parameters, which would surface a database error.
 */
export function isValidResearchConsentSubject(value: unknown): value is string {
  return typeof value === 'string' && uuidV7Schema.safeParse(value).success;
}

function invalidSubjectFailure(): DomainFailure {
  return {
    status: 422,
    code: 'VALIDATION_FAILED',
    detail: 'Research consent subject identifier is invalid',
    issues: [
      {
        path: 'subjectProfileId',
        code: 'invalid_format',
        message: 'Expected a valid UUID v7 subject identifier',
      },
    ],
  };
}

export interface ResearchConsentPolicyText {
  en: string;
  id: string;
}

export interface ResearchConsentPolicyConfig {
  configured: boolean;
  version: string | null;
  scope: ResearchConsentScope;
  text: ResearchConsentPolicyText | null;
}

/** Read server-owned policy configuration; never fabricate legal copy. */
export function readResearchConsentPolicyConfig(
  env: NodeJS.ProcessEnv = process.env,
): ResearchConsentPolicyConfig {
  const version = normalizedText(
    env[RESEARCH_CONSENT_POLICY_VERSION_ENV],
    MAX_VERSION_LENGTH,
  );
  const en = normalizedText(env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV], 10_000);
  const id = normalizedText(env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV], 10_000);
  const configured = version !== null && en !== null && id !== null;
  return {
    configured,
    version: configured ? version : null,
    scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
    text: configured ? { en: en!, id: id! } : null,
  };
}

export interface ResearchConsentSubjectRecord {
  id: string;
  policyVersion: string;
  scope: string;
  decision: string;
  recordedAt: Date;
}

export type ResearchConsentState =
  | 'active'
  | 'missing'
  | 'withdrawn'
  | 'stale_policy'
  | 'scope_mismatch'
  | 'invalid';

export interface ResearchConsentEvaluation {
  active: boolean;
  state: ResearchConsentState;
  effectiveRecordId: string | null;
}

function normalizedText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) return null;
  return trimmed;
}

/**
 * Reads the configured current consent policy version; absent or incomplete
 * policy configuration means fail closed.
 */
export function currentResearchConsentPolicyVersion(): string | null {
  return readResearchConsentPolicyConfig().version;
}

/**
 * Pure fail-closed evaluator over a subject's recorded consent decisions.
 * Only the latest decision for the exact scope and current policy version can
 * authorize protected processing. Unknown decisions or malformed records for
 * the requested scope fail closed instead of inheriting an earlier grant.
 */
export function evaluateResearchConsent(input: {
  records: readonly ResearchConsentSubjectRecord[];
  policyVersion: string | null | undefined;
  scope: string;
}): ResearchConsentEvaluation {
  const policyVersion = normalizedText(input.policyVersion, MAX_VERSION_LENGTH);
  const scope = normalizedText(input.scope, MAX_VERSION_LENGTH);
  if (!policyVersion || !scope) {
    return { active: false, state: 'invalid', effectiveRecordId: null };
  }
  const matchingScope: ResearchConsentSubjectRecord[] = [];
  let sawOtherScope = false;
  for (const record of input.records) {
    const recordScope = normalizedText(record.scope, MAX_VERSION_LENGTH);
    if (!recordScope) {
      return { active: false, state: 'invalid', effectiveRecordId: null };
    }
    if (recordScope !== scope) {
      sawOtherScope = true;
      continue;
    }
    const recordPolicy = normalizedText(
      record.policyVersion,
      MAX_VERSION_LENGTH,
    );
    if (
      !recordPolicy ||
      !(record.recordedAt instanceof Date) ||
      Number.isNaN(record.recordedAt.getTime()) ||
      (record.decision !== 'granted' && record.decision !== 'withdrawn') ||
      typeof record.id !== 'string' ||
      record.id.length === 0
    ) {
      return { active: false, state: 'invalid', effectiveRecordId: null };
    }
    matchingScope.push(record);
  }
  if (matchingScope.length === 0) {
    return {
      active: false,
      state: sawOtherScope ? 'scope_mismatch' : 'missing',
      effectiveRecordId: null,
    };
  }
  const currentPolicy = matchingScope.filter(
    (record) => record.policyVersion.trim() === policyVersion,
  );
  if (currentPolicy.length === 0) {
    return { active: false, state: 'stale_policy', effectiveRecordId: null };
  }
  const latest = [...currentPolicy].sort(
    (left, right) =>
      right.recordedAt.getTime() - left.recordedAt.getTime() ||
      right.id.localeCompare(left.id),
  )[0]!;
  if (latest.decision === 'granted') {
    return {
      active: true,
      state: 'active',
      effectiveRecordId: latest.id,
    };
  }
  return {
    active: false,
    state: 'withdrawn',
    effectiveRecordId: latest.id,
  };
}

function validationFailure(detail: string): DomainFailure {
  return { status: 422, code: 'VALIDATION_FAILED', detail };
}

function consentRequiredFailure(state: ResearchConsentState): DomainFailure {
  const detail =
    state === 'missing'
      ? 'Active research consent is required before protected real-participant processing'
      : state === 'stale_policy'
        ? 'Research consent does not cover the current consent policy version; protected processing fails closed'
        : state === 'withdrawn'
          ? 'Research consent was withdrawn; protected processing fails closed'
          : state === 'scope_mismatch'
            ? 'Research consent does not cover the required processing scope'
            : state === 'invalid'
              ? 'Research consent policy configuration or records are invalid; protected processing fails closed'
              : 'Protected real-participant processing requires approved privacy and retention policies';
  return { status: 403, code: 'PRIVACY_APPROVAL_REQUIRED', detail };
}

export async function recordResearchConsent(
  db: WriteDb,
  input: {
    subjectProfileId: string;
    policyVersion: string;
    scope: ResearchConsentScope;
    decision: ResearchConsentDecision;
    recordedBy: string;
    recordedAt?: Date;
  },
): Promise<
  | { ok: true; record: ResearchConsentSubjectRecord }
  | { ok: false; failure: DomainFailure }
> {
  if (!isValidResearchConsentSubject(input.subjectProfileId)) {
    return { ok: false, failure: invalidSubjectFailure() };
  }
  const subjectProfileId = input.subjectProfileId;
  const policyVersion = normalizedText(input.policyVersion, MAX_VERSION_LENGTH);
  const scope = normalizedText(input.scope, MAX_VERSION_LENGTH);
  const recordedBy = normalizedText(input.recordedBy, MAX_RECORDED_BY_LENGTH);
  const recordedAt = input.recordedAt ?? new Date();
  if (
    !policyVersion ||
    !scope ||
    !recordedBy ||
    !(recordedAt instanceof Date) ||
    Number.isNaN(recordedAt.getTime()) ||
    !RESEARCH_CONSENT_SCOPES.includes(scope as ResearchConsentScope) ||
    !RESEARCH_CONSENT_DECISIONS.includes(input.decision)
  ) {
    return {
      ok: false,
      failure: validationFailure(
        'Research consent requires a valid subject, policyVersion, scope, decision and recordedBy',
      ),
    };
  }
  const [subject] = await db
    .select({ id: userProfiles.id, role: userProfiles.role })
    .from(userProfiles)
    .where(eq(userProfiles.id, subjectProfileId))
    .limit(1);
  if (!subject) {
    return {
      ok: false,
      failure: {
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
        detail: 'Research consent subject profile was not found',
      },
    };
  }
  if (subject.role !== 'student') {
    return {
      ok: false,
      failure: validationFailure(
        'Research consent subject must be a student profile',
      ),
    };
  }
  const [inserted] = await db
    .insert(researchConsents)
    .values({
      subjectProfileId,
      policyVersion,
      scope,
      decision: input.decision,
      recordedBy,
      recordedAt,
    })
    .returning({
      id: researchConsents.id,
      policyVersion: researchConsents.policyVersion,
      scope: researchConsents.scope,
      decision: researchConsents.decision,
      recordedAt: researchConsents.recordedAt,
    });
  return {
    ok: true,
    record: {
      id: inserted.id,
      policyVersion: inserted.policyVersion,
      scope: inserted.scope,
      decision: inserted.decision,
      recordedAt: inserted.recordedAt,
    },
  };
}

export async function readResearchConsentRecords(
  db: SelectDb,
  input: { subjectProfileId: string; scope?: ResearchConsentScope },
): Promise<ResearchConsentSubjectRecord[]> {
  if (!isValidResearchConsentSubject(input.subjectProfileId)) return [];
  const conditions = [
    eq(researchConsents.subjectProfileId, input.subjectProfileId),
  ];
  if (input.scope) {
    conditions.push(eq(researchConsents.scope, input.scope));
  }
  return db
    .select({
      id: researchConsents.id,
      policyVersion: researchConsents.policyVersion,
      scope: researchConsents.scope,
      decision: researchConsents.decision,
      recordedAt: researchConsents.recordedAt,
    })
    .from(researchConsents)
    .where(and(...conditions))
    .orderBy(desc(researchConsents.recordedAt), desc(researchConsents.id));
}

/**
 * Server-side authorization check for protected real-participant actions.
 * Never trusts a client flag; absent policy configuration or consent fails closed.
 */
export async function requireActiveResearchConsent(
  db: SelectDb,
  input: {
    subjectProfileId: string;
    scope?: ResearchConsentScope;
    policyVersion?: string | null;
  },
): Promise<
  | { ok: true; evaluation: ResearchConsentEvaluation }
  | { ok: false; failure: DomainFailure }
> {
  if (!isValidResearchConsentSubject(input.subjectProfileId)) {
    return { ok: false, failure: invalidSubjectFailure() };
  }
  const scope = input.scope ?? PROTECTED_PROCESSING_CONSENT_SCOPE;
  const configuredPolicy = readResearchConsentPolicyConfig();
  if (!configuredPolicy.configured || !configuredPolicy.version) {
    return {
      ok: false,
      failure: consentRequiredFailure('invalid'),
    };
  }
  const policyVersion =
    input.policyVersion === undefined
      ? configuredPolicy.version
      : normalizedText(input.policyVersion, MAX_VERSION_LENGTH);
  if (!policyVersion) {
    return {
      ok: false,
      failure: consentRequiredFailure('invalid'),
    };
  }
  const records = await readResearchConsentRecords(db, {
    subjectProfileId: input.subjectProfileId,
    scope,
  });
  const evaluation = evaluateResearchConsent({
    records,
    policyVersion,
    scope,
  });
  if (!evaluation.active) {
    return {
      ok: false,
      failure: consentRequiredFailure(evaluation.state),
    };
  }
  return { ok: true, evaluation };
}
