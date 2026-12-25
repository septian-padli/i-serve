import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { createConversationSession } from '../../src/features/conversation/session-lifecycle';
import {
  PROTECTED_PROCESSING_CONSENT_SCOPE,
  RESEARCH_CONSENT_POLICY_TEXT_EN_ENV,
  RESEARCH_CONSENT_POLICY_TEXT_ID_ENV,
  RESEARCH_CONSENT_POLICY_VERSION_ENV,
  readResearchConsentRecords,
  recordResearchConsent,
  requireActiveResearchConsent,
} from '../../src/features/privacy/research-consent';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { createProfile } from '../database/helpers';

const originalDevUrl = process.env.DATABASE_URL;
const originalPrivacyFlag = process.env.ISERVE_PRIVACY_APPROVED;
const originalPolicyVersion = process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV];
const originalPolicyTextEn = process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
const originalPolicyTextId = process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

let sql: SQL;
const client = () => createDatabaseClient(testUrl, { max: 2 });

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
}, 30_000);

afterAll(async () => {
  if (originalPrivacyFlag === undefined)
    delete process.env.ISERVE_PRIVACY_APPROVED;
  else process.env.ISERVE_PRIVACY_APPROVED = originalPrivacyFlag;
  if (originalPolicyVersion === undefined) {
    delete process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV];
  } else {
    process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = originalPolicyVersion;
  }
  if (originalPolicyTextEn === undefined) {
    delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
  } else {
    process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = originalPolicyTextEn;
  }
  if (originalPolicyTextId === undefined) {
    delete process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
  } else {
    process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = originalPolicyTextId;
  }
  if (originalDevUrl) process.env.DATABASE_URL = originalDevUrl;
  if (sql) await sql.close();
}, 30_000);

function failureOf(outcome: {
  ok: boolean;
  failure?: { status: number; code: string };
}) {
  if (outcome.ok) throw new Error('expected failure');
  return outcome.failure!;
}

describe('P10 research consent lifecycle (migration + enforcement)', () => {
  test('migration exists, records append-only decisions and fails closed', async () => {
    const dbClient = client();
    try {
      const student = await createProfile(sql, 'student');
      const lecturer = await createProfile(sql, 'lecturer');
      const policyVersion = '2026-12-01-v1';

      delete process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV];
      delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
      delete process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
      const unconfigured = await requireActiveResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
      });
      expect(unconfigured.ok).toBe(false);
      expect(failureOf(unconfigured)).toMatchObject({
        status: 403,
        code: 'PRIVACY_APPROVAL_REQUIRED',
      });

      process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = policyVersion;
      process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = 'Approved EN policy';
      process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = 'Kebijakan ID';
      const missing = await requireActiveResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
      });
      expect(missing.ok).toBe(false);
      expect(failureOf(missing).status).toBe(403);

      const invalidDecision = await recordResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
        policyVersion,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
        decision: 'maybe' as never,
        recordedBy: 'test:operator',
      });
      expect(failureOf(invalidDecision)).toMatchObject({
        status: 422,
        code: 'VALIDATION_FAILED',
      });
      const nonStudent = await recordResearchConsent(dbClient.db, {
        subjectProfileId: lecturer.profileId,
        policyVersion,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
        decision: 'granted',
        recordedBy: 'test:operator',
      });
      expect(failureOf(nonStudent)).toMatchObject({
        status: 422,
        code: 'VALIDATION_FAILED',
      });
      const unknownSubject = await recordResearchConsent(dbClient.db, {
        subjectProfileId: '00000000-0000-7000-8000-000000000000',
        policyVersion,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
        decision: 'granted',
        recordedBy: 'test:operator',
      });
      expect(failureOf(unknownSubject)).toMatchObject({
        status: 404,
        code: 'RESOURCE_NOT_FOUND',
      });

      const granted = await recordResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
        policyVersion,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
        decision: 'granted',
        recordedBy: 'test:operator',
        recordedAt: new Date('2026-12-01T10:00:00.000Z'),
      });
      expect(granted.ok).toBe(true);
      const active = await requireActiveResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
      });
      expect(active.ok).toBe(true);

      delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
      delete process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV];
      const versionOnly = await requireActiveResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
      });
      expect(versionOnly.ok).toBe(false);
      expect(failureOf(versionOnly)).toMatchObject({
        status: 403,
        code: 'PRIVACY_APPROVAL_REQUIRED',
      });

      process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = 'Approved EN policy';
      const missingIdText = await requireActiveResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
      });
      expect(missingIdText.ok).toBe(false);
      expect(failureOf(missingIdText)).toMatchObject({
        status: 403,
        code: 'PRIVACY_APPROVAL_REQUIRED',
      });

      delete process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV];
      process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = 'Kebijakan ID';
      const missingEnText = await requireActiveResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
      });
      expect(missingEnText.ok).toBe(false);
      expect(failureOf(missingEnText)).toMatchObject({
        status: 403,
        code: 'PRIVACY_APPROVAL_REQUIRED',
      });

      process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = 'Approved EN policy';
      const activeWithFullPolicy = await requireActiveResearchConsent(
        dbClient.db,
        { subjectProfileId: student.profileId },
      );
      expect(activeWithFullPolicy.ok).toBe(true);

      const withdrawn = await recordResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
        policyVersion,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
        decision: 'withdrawn',
        recordedBy: 'test:operator',
        recordedAt: new Date('2026-12-02T10:00:00.000Z'),
      });
      expect(withdrawn.ok).toBe(true);
      const blocked = await requireActiveResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
      });
      expect(failureOf(blocked).status).toBe(403);

      const records = await readResearchConsentRecords(dbClient.db, {
        subjectProfileId: student.profileId,
      });
      expect(records).toHaveLength(2);
      expect(records.map((row) => row.decision).sort()).toEqual([
        'granted',
        'withdrawn',
      ]);

      process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = '2026-12-15-v2';
      const stale = await requireActiveResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
      });
      expect(failureOf(stale).status).toBe(403);

      const updateError = await sql`
        UPDATE app.research_consents SET decision = 'granted'
         WHERE subject_profile_id = ${student.profileId}
      `.then(
        () => null,
        (error: unknown) => error,
      );
      expect(String(updateError)).toMatch(/append-only/);
      const deleteError = await sql`
        DELETE FROM app.research_consents
         WHERE subject_profile_id = ${student.profileId}
      `.then(
        () => null,
        (error: unknown) => error,
      );
      expect(String(deleteError)).toMatch(/append-only/);
      const afterAttempts = await readResearchConsentRecords(dbClient.db, {
        subjectProfileId: student.profileId,
      });
      expect(afterAttempts).toHaveLength(2);
    } finally {
      await dbClient.close();
    }
  }, 30_000);

  test('real session creation requires an active server-recorded consent', async () => {
    const dbClient = client();
    const policyVersion = '2026-12-01-v1';
    process.env.ISERVE_PRIVACY_APPROVED = 'true';
    process.env[RESEARCH_CONSENT_POLICY_VERSION_ENV] = policyVersion;
    process.env[RESEARCH_CONSENT_POLICY_TEXT_EN_ENV] = 'Approved EN policy';
    process.env[RESEARCH_CONSENT_POLICY_TEXT_ID_ENV] = 'Kebijakan ID';
    try {
      const student = await createProfile(sql, 'student');
      const fixture = await createPublishedConversationFixture(sql, {
        synthetic: false,
        enabled: true,
        publishUnit: true,
        approvedAt: '2026-12-01T00:00:00.000Z',
        approvalReference: 'test-approval',
      });
      const requestBody = {
        unitSlug: fixture.unitSlug,
        scenarioSlug: fixture.scenarioSlug,
        activityType: 'conversation',
      };

      const blocked = await createConversationSession(dbClient.db, {
        studentId: student.profileId,
        creationKey: `consent-missing-${crypto.randomUUID()}`,
        rawBody: requestBody,
      });
      expect(blocked.ok).toBe(false);
      if (!blocked.ok) {
        expect(blocked.failure.status).toBe(403);
        expect(blocked.failure.code).toBe('PRIVACY_APPROVAL_REQUIRED');
      }
      const [blockedCount] = await sql`
        SELECT count(*)::int AS total
          FROM app.practice_sessions
         WHERE student_id = ${student.profileId}
           AND synthetic = false
      `;
      expect(blockedCount.total).toBe(0);

      const consent = await recordResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
        policyVersion,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
        decision: 'granted',
        recordedBy: 'test:operator',
        recordedAt: new Date('2026-12-01T10:00:00.000Z'),
      });
      expect(consent.ok).toBe(true);

      const created = await createConversationSession(dbClient.db, {
        studentId: student.profileId,
        creationKey: `consent-active-${crypto.randomUUID()}`,
        rawBody: requestBody,
      });
      expect(created.ok).toBe(true);
      const [realRows] = await sql`
        SELECT count(*)::int AS total
          FROM app.practice_sessions
         WHERE student_id = ${student.profileId}
           AND synthetic = false
      `;
      expect(realRows.total).toBe(1);

      const withdrawal = await recordResearchConsent(dbClient.db, {
        subjectProfileId: student.profileId,
        policyVersion,
        scope: PROTECTED_PROCESSING_CONSENT_SCOPE,
        decision: 'withdrawn',
        recordedBy: 'test:operator',
        recordedAt: new Date('2026-12-05T10:00:00.000Z'),
      });
      expect(withdrawal.ok).toBe(true);

      const blockedAgain = await createConversationSession(dbClient.db, {
        studentId: student.profileId,
        creationKey: `consent-withdrawn-${crypto.randomUUID()}`,
        rawBody: requestBody,
      });
      expect(blockedAgain.ok).toBe(false);
      if (!blockedAgain.ok) {
        expect(blockedAgain.failure.code).toBe('PRIVACY_APPROVAL_REQUIRED');
      }
      const [stillOne] = await sql`
        SELECT count(*)::int AS total
          FROM app.practice_sessions
         WHERE student_id = ${student.profileId}
           AND synthetic = false
      `;
      expect(stillOne.total).toBe(1);
    } finally {
      await dbClient.close();
    }
  }, 30_000);
});
