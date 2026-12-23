import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import { startTestSmtpServer } from '../tests/setup/test-smtp-server';
import {
  completeConversation,
  createConversation,
  createVocabSession,
  enqueueAssessment,
  expireEvidenceRefs,
  finishSession,
  readResultRow,
  signInAsNewStudent,
  startWorker,
  stopWorker,
  submitVocabAttempt,
  waitForResultStatus,
  waitForWorkerReady,
  workerEnv,
} from './support/run-3-1-h5r';

/**
 * Run 4.1 dedicated browser acceptance journeys.
 *
 * Every result is produced by the local deterministic worker against the real
 * isolated E2E PostgreSQL database. No live AI, speech, TTS, OAuth, SMTP or
 * cloud service is used.
 */
export const RUN_4_1_CONSENT_POLICY_VERSION = 'r41-browser-consent-v1';
const PENDING_NOTICE =
  'Assessment is pending or still processing. No score has been computed.';
const WITHHELD_NOTICE =
  'Assessment is withheld because there is not enough evidence for a reliable score.';
const FAILED_NOTICE =
  'This attempt encountered a technical or assessment failure. Technical failures are kept separate from numeric zero scores.';

interface SessionTuple {
  unitVersionId: string;
  scenarioVersionId: string;
  configurationVersionId: string;
  aiConfigurationVersionId: string;
  rubricVersionId: string;
}

async function withSql<T>(work: (sql: SQL) => Promise<T>): Promise<T> {
  const sql = new SQL(e2eDatabaseUrl(), { max: 2 });
  try {
    return await work(sql);
  } finally {
    await sql.close({ timeout: 1 });
  }
}

async function grantResearchConsent(email: string): Promise<void> {
  await withSql(async (sql) => {
    const rows = (await sql`
      SELECT profile.id
        FROM app.user_profiles AS profile
        JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
       WHERE auth_user.email = ${email}
         AND profile.role = 'student'
       LIMIT 1
    `) as Array<{ id: string }>;
    expect(rows.length, `student profile missing for ${email}`).toBe(1);
    await sql`
      INSERT INTO app.research_consents (
        subject_profile_id, policy_version, scope, decision, recorded_by
      )
      VALUES (
        ${rows[0]!.id}, ${RUN_4_1_CONSENT_POLICY_VERSION},
        'protected_processing', 'granted', 'e2e:run-4-1-consent-fixture'
      )
    `;
  });
}

/**
 * Creates an isolated non-synthetic published Vocab Focus tuple. Because the
 * A09 real-participant scoring policy is intentionally unapproved, creation
 * succeeds (with a recorded consent) while the worker withholds any score.
 * The fixture has no registered synthetic provenance for its exact version
 * tuple, so `synthetic_provenance` resolves to `unknown`.
 */
async function createRealParticipantVocabTuple(
  suffix: string,
): Promise<SessionTuple> {
  return withSql(async (sql) => {
    const unitSlug = `r41-real-vocab-${suffix}`;
    const scenarioSlug = `r41-real-vocab-sc-${suffix}`;
    const unitRows = (await sql`
      INSERT INTO app.learning_units (slug) VALUES (${unitSlug}) RETURNING id
    `) as Array<{ id: string }>;
    const unitId = unitRows[0]!.id;
    const unitVersionRows = (await sql`
      INSERT INTO app.learning_unit_versions
        (unit_id, version_no, sealed_at, title, summary, objectives, materials)
      VALUES (
        ${unitId}, 1, now(),
        ${`[LABELED FIXTURE] Real participant vocab ${suffix}`},
        'Labeled non-synthetic browser consent fixture',
        '[{"key":"pronounce","text":"Pronounce reference phrases"}]'::jsonb,
        '{"schemaVersion":1,"type":"doc","content":[]}'::jsonb
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await sql`
      UPDATE app.learning_units
         SET published_version_id = ${unitVersionRows[0]!.id}, slug_locked_at = now()
       WHERE id = ${unitId}
    `;
    const scenarioRows = (await sql`
      INSERT INTO app.scenarios (unit_id, slug)
      VALUES (${unitId}, ${scenarioSlug}) RETURNING id
    `) as Array<{ id: string }>;
    const scenarioId = scenarioRows[0]!.id;
    const scenarioVersionRows = (await sql`
      INSERT INTO app.scenario_versions
        (scenario_id, version_no, sealed_at, title, summary, objectives, context)
      VALUES (
        ${scenarioId}, 1, now(),
        ${`[LABELED FIXTURE] Real participant vocab scenario ${suffix}`},
        'Labeled non-synthetic browser consent fixture',
        '[{"key":"pronounce","text":"Pronounce reference phrases"}]'::jsonb,
        '{"publicContext":{"setting":"Synthetic hotel front desk","studentRole":"Guest Relations Agent","brief":"Practice reference pronunciation"},"facts":[],"notes":null}'::jsonb
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await sql`
      UPDATE app.scenarios
         SET published_version_id = ${scenarioVersionRows[0]!.id}, slug_locked_at = now()
       WHERE id = ${scenarioId}
    `;
    const rubricRows = (await sql`
      INSERT INTO app.rubric_versions
        (activity_type, rubric_key, version_no, label, source_reference,
         sealed_at, approved_at, approval_reference)
      VALUES (
        'vocab_focus', ${`r41-real-vocab-rubric-${suffix}`}, 1,
        ${`[LABELED FIXTURE] Rubric ${suffix}`}, 'browser-consent-fixture',
        now(), now(), 'e2e:run-4-1-consent-fixture'
      )
      RETURNING id
    `) as Array<{ id: string }>;
    const rubricId = rubricRows[0]!.id;
    const aiRows = (await sql`
      INSERT INTO app.ai_configuration_versions
        (activity_type, configuration_key, version_no, rubric_version_id,
         capabilities, config_digest, sealed_at)
      VALUES (
        'vocab_focus', ${`r41-real-vocab-ai-${suffix}`}, 1, ${rubricId},
        '{"speech_assessment":{"provider":"azure"},"vocab_feedback":{"provider":"google"}}'::jsonb,
        ${'a'.repeat(64)}, now()
      )
      RETURNING id
    `) as Array<{ id: string }>;
    const aiBundleId = aiRows[0]!.id;
    const activityRows = (await sql`
      INSERT INTO app.activity_configurations (scenario_id, activity_type, enabled)
      VALUES (${scenarioId}, 'vocab_focus', true) RETURNING id
    `) as Array<{ id: string }>;
    const activityId = activityRows[0]!.id;
    const configRows = (await sql`
      INSERT INTO app.activity_configuration_versions
        (configuration_id, version_no, activity_type, ai_configuration_version_id, sealed_at)
      VALUES (
        ${activityId}, 1, 'vocab_focus', ${aiBundleId}, now()
      )
      RETURNING id
    `) as Array<{ id: string }>;
    const configVersionId = configRows[0]!.id;
    await sql`
      UPDATE app.activity_configurations
         SET published_version_id = ${configVersionId}
       WHERE id = ${activityId}
    `;
    await sql`
      INSERT INTO app.vocab_configurations
        (configuration_version_id, item_count, minimum_score,
         max_academic_attempts, reference_audio_enabled)
      VALUES (${configVersionId}, 2, '80', 2, false)
    `;
    const references = [
      'Please confirm the reservation.',
      'Could we have a table by the window?',
    ];
    for (const [index, text] of references.entries()) {
      await sql`
        INSERT INTO app.vocab_references
          (configuration_version_id, reference_text, text_kind, eligible, position)
        VALUES (${configVersionId}, ${text}, 'phrase', true, ${index + 1})
      `;
    }
    return {
      unitVersionId: unitVersionRows[0]!.id,
      scenarioVersionId: scenarioVersionRows[0]!.id,
      configurationVersionId: configVersionId,
      aiConfigurationVersionId: aiBundleId,
      rubricVersionId: rubricId,
    };
  });
}

/** Inserts a directly constructed non-synthetic vocab session and assessment row. */
async function createPendingRealVocabSession(
  email: string,
  tuple: SessionTuple,
  suffix: string,
): Promise<string> {
  return withSql(async (sql) => {
    const rows = (await sql`
      SELECT profile.id
        FROM app.user_profiles AS profile
        JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
       WHERE auth_user.email = ${email}
         AND profile.role = 'student'
       LIMIT 1
    `) as Array<{ id: string }>;
    expect(rows.length, `student profile missing for ${email}`).toBe(1);
    const slug = `ses-r41-${suffix}-${randomUUID().replaceAll('-', '')}`;
    const sessionRows = (await sql`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        state_revision, synthetic
      )
      VALUES (
        ${rows[0]!.id}, ${slug}, ${tuple.unitVersionId},
        ${tuple.scenarioVersionId}, ${tuple.configurationVersionId},
        'vocab_focus', ${tuple.aiConfigurationVersionId},
        ${`r41-pending-${suffix}-${randomUUID()}`}, 'finished', 1, false
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await sql`
      INSERT INTO app.assessment_results (
        session_id, rubric_version_id, ai_configuration_version_id,
        status, feedback_status
      )
      VALUES (
        ${sessionRows[0]!.id}, ${tuple.rubricVersionId},
        ${tuple.aiConfigurationVersionId}, 'pending', 'pending'
      )
    `;
    return slug;
  });
}

async function assertNoPrivateLeak(page: Page): Promise<void> {
  const body = await page.locator('body').innerText();
  expect(body).not.toMatch(
    /private answer|hidden guest fact|internal synthetic|synthetic-e2e-default/i,
  );
}

async function assertStatusBadge(page: Page, label: string): Promise<void> {
  await expect(page.getByText(label, { exact: true }).first()).toBeVisible({
    timeout: 30_000,
  });
}

test.describe.serial('RUN 4.1 dedicated browser acceptance', () => {
  test.beforeAll(async () => {
    const smtp = await startTestSmtpServer();
    const env = workerEnv(String(smtp.port));
    const worker = startWorker(env);
    await waitForWorkerReady(worker);
    const extra = test.info().project as unknown as Record<string, unknown>;
    extra.__r41Worker = worker;
    extra.__r41Smtp = smtp;
  });
  test.afterAll(async () => {
    const extra = test.info().project as unknown as Record<string, unknown>;
    await stopWorker(extra.__r41Worker as Parameters<typeof stopWorker>[0]);
    await (
      extra.__r41Smtp as { close: () => Promise<void> } | undefined
    )?.close();
  });

  test('FA02/P05-A19: consented non-synthetic Vocab Focus is withheld with no fabricated score', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const email = await signInAsNewStudent(page);
    await grantResearchConsent(email);
    const suffix = randomUUID().slice(0, 8);
    const tuple = await createRealParticipantVocabTuple(suffix);
    const slug = `ses-r41-real-${suffix}-${randomUUID().replaceAll('-', '')}`;

    await withSql(async (sql) => {
      const rows = (await sql`
        SELECT profile.id
          FROM app.user_profiles AS profile
          JOIN app.users AS auth_user ON auth_user.id = profile.auth_user_id
         WHERE auth_user.email = ${email} AND profile.role = 'student'
         LIMIT 1
      `) as Array<{ id: string }>;
      await sql`
        INSERT INTO app.practice_sessions (
          student_id, slug, unit_version_id, scenario_version_id,
          activity_configuration_version_id, activity_type,
          ai_configuration_version_id, creation_key, interaction_status,
          state_revision, synthetic
        )
        VALUES (
          ${rows[0]!.id}, ${slug}, ${tuple.unitVersionId},
          ${tuple.scenarioVersionId}, ${tuple.configurationVersionId},
          'vocab_focus', ${tuple.aiConfigurationVersionId},
          ${`r41-real-${suffix}`}, 'created', 0, false
        )
      `;
      await sql`
        INSERT INTO app.vocab_sessions
          (session_id, configuration_version_id, target_item_count)
        VALUES (${(await sql`SELECT id FROM app.practice_sessions WHERE slug = ${slug}`)[0]!.id}, ${tuple.configurationVersionId}, 2)
      `;
      const refs = (await sql`
        SELECT id FROM app.vocab_references
         WHERE configuration_version_id = ${tuple.configurationVersionId}
         ORDER BY position ASC
      `) as Array<{ id: string }>;
      const sessionId = (
        await sql`SELECT id FROM app.practice_sessions WHERE slug = ${slug}`
      )[0]!.id;
      for (const [index, ref] of refs.entries()) {
        await sql`
          INSERT INTO app.vocab_session_items
            (session_id, configuration_version_id, reference_id, position, status)
          VALUES (
            ${sessionId}, ${tuple.configurationVersionId}, ${ref.id},
            ${index + 1}, 'passed'
          )
        `;
      }
    });

    // Finish through the real API and let the worker commit the withheld row.
    await finishSession(page, slug);
    await enqueueAssessment('vocab', slug);
    const row = await waitForResultStatus(slug, ['withheld', 'completed']);
    expect(row.status, 'non-synthetic vocab must be withheld').toBe('withheld');
    expect(row.final_score).toBeNull();
    expect(row.synthetic).toBe(false);
    const dbRow = await withSql(async (sql) => {
      const rows = (await sql`
        SELECT ar.status, ar.final_score, ar.feedback_status, ar.feedback,
               ar.assessed_at, ps.synthetic,
               (SELECT count(*)::int FROM app.ai_usage_records au
                 WHERE au.session_id = ps.id AND au.capability = 'vocab_feedback') AS feedback_usage
          FROM app.assessment_results ar
          JOIN app.practice_sessions ps ON ps.id = ar.session_id
         WHERE ps.slug = ${slug}
      `) as Array<{
        status: string;
        final_score: string | null;
        feedback_status: string;
        feedback: string | null;
        assessed_at: Date | null;
        synthetic: boolean;
        feedback_usage: number;
      }>;
      return rows[0]!;
    });
    expect(dbRow.status).toBe('withheld');
    expect(dbRow.final_score).toBeNull();
    expect(dbRow.feedback_status).toBe('not_applicable');
    expect(dbRow.feedback).toBeNull();
    expect(dbRow.assessed_at).not.toBeNull();
    expect(dbRow.synthetic).toBe(false);
    expect(dbRow.feedback_usage).toBe(0);

    // Browser result detail must reconcile with DB and show no fabricated score.
    await page.goto(`/app/history/${slug}`);
    await assertStatusBadge(page, 'Withheld (NE)');
    await expect(page.getByText(WITHHELD_NOTICE)).toBeVisible();
    const detailText = await page.locator('body').innerText();
    expect(detailText).not.toContain('Numeric 0 is an assessed result');
    expect(detailText).not.toMatch(/\b\d{1,3}\.\d{3}\b/);

    await page.goto('/app/history');
    await expect(page.getByText('Withheld (NE)').first()).toBeVisible();
    await assertNoPrivateLeak(page);
  });

  test('FA04/A19: pending -> completed refreshes automatically then stops polling', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await signInAsNewStudent(page);
    const slug = await createVocabSession(page, 'r41-pending-completed');
    await submitVocabAttempt(page, slug, 1);
    await submitVocabAttempt(page, slug, 2);
    await finishSession(page, slug);

    const pendingRow = await readResultRow(slug);
    expect(pendingRow.status).toBe('pending');

    await page.goto(`/app/history/${slug}`);
    await expect(
      page.getByText('Assessment pending', { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(PENDING_NOTICE).first()).toBeVisible();

    // Hold the assessment job while the browser observes the pending state.
    await enqueueAssessment('vocab', slug);
    await waitForResultStatus(slug, ['completed']);

    await expect(
      page.getByText('Assessed', { exact: true }).first(),
    ).toBeVisible({
      timeout: 30_000,
    });
    const dbRow = await readResultRow(slug);
    expect(dbRow.status).toBe('completed');
    expect(dbRow.final_score).not.toBeNull();

    // Terminal state stops polling: count status requests over a bounded window.
    let statusRequests = 0;
    page.on('request', (request) => {
      if (
        new URL(request.url()).pathname === `/api/v1/sessions/${slug}/status`
      ) {
        statusRequests += 1;
      }
    });
    await expect(
      page.getByText('Assessed', { exact: true }).first(),
    ).toBeVisible();
    await page.waitForTimeout(1_500);
    expect(statusRequests).toBe(0);
    await assertNoPrivateLeak(page);
  });

  test('FA04/A19: pending -> withheld refreshes automatically from worker result', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const email = await signInAsNewStudent(page);
    await grantResearchConsent(email);
    const suffix = randomUUID().slice(0, 8);
    const tuple = await createRealParticipantVocabTuple(suffix);
    const slug = await createPendingRealVocabSession(
      email,
      tuple,
      `wh-${suffix}`,
    );

    await page.goto(`/app/history/${slug}`);
    await expect(
      page.getByText('Assessment pending', { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(PENDING_NOTICE).first()).toBeVisible();

    await enqueueAssessment('vocab', slug);
    await waitForResultStatus(slug, ['withheld']);
    await assertStatusBadge(page, 'Withheld (NE)');
    await expect(page.getByText(WITHHELD_NOTICE)).toBeVisible();
    const dbRow = await readResultRow(slug);
    expect(dbRow.status).toBe('withheld');
    expect(dbRow.final_score).toBeNull();
    expect(dbRow.synthetic).toBe(false);
    await assertNoPrivateLeak(page);
  });

  test('FA04/FA05/B08-B17: pending -> failed, navigation, stale response and session switching', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const studentEmail = await signInAsNewStudent(page);
    const failedSlug = await createConversation(page, 'r41-failed');
    await completeConversation(page, failedSlug);
    expect((await readResultRow(failedSlug)).status).toBe('pending');

    // Expire evidence so the worker produces a genuine `failed` terminal row.
    await expireEvidenceRefs(failedSlug);
    await page.goto(`/app/history/${failedSlug}`);
    await expect(
      page.getByText('Assessment pending', { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(PENDING_NOTICE).first()).toBeVisible();
    await enqueueAssessment('conversation', failedSlug);
    await waitForResultStatus(failedSlug, ['failed']);
    await assertStatusBadge(page, 'Assessment failed');
    await expect(page.getByText(FAILED_NOTICE)).toBeVisible();
    expect((await readResultRow(failedSlug)).final_score).toBeNull();

    // Second session for stale-response and switching assertions.
    const secondSlug = await createConversation(page, 'r41-switch');
    await completeConversation(page, secondSlug);
    await enqueueAssessment('conversation', secondSlug);
    await waitForResultStatus(secondSlug, ['completed']);

    let blockedFirstResult = false;
    const firstResultGate = Promise.withResolvers<void>();
    await page.route(`**/api/v1/sessions/${failedSlug}**`, async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue();
        return;
      }
      blockedFirstResult = true;
      await firstResultGate.promise;
      await route.continue();
    });

    // Navigate away during an active assessment result request.
    await page.goto(`/app/history/${failedSlug}`);
    await expect.poll(() => blockedFirstResult, { timeout: 10_000 }).toBe(true);
    await page.goto(`/app/history/${secondSlug}`);
    await assertStatusBadge(page, 'Assessed');
    firstResultGate.resolve();
    // Delayed response from the first session must not overwrite the second.
    await expect(page).toHaveURL(new RegExp(`/app/history/${secondSlug}`));
    await assertStatusBadge(page, 'Assessed');
    await expect(page.getByText(WITHHELD_NOTICE)).toHaveCount(0);
    await page.unroute(`**/api/v1/sessions/${failedSlug}**`);

    // Repeated navigation must not accumulate polling loops.
    let statusRequests = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.endsWith('/status')) {
        statusRequests += 1;
      }
    });
    for (let i = 0; i < 3; i += 1) {
      await page.goto(`/app/history/${secondSlug}`);
      await assertStatusBadge(page, 'Assessed');
    }
    await page.waitForTimeout(1_500);
    expect(statusRequests).toBe(0);

    // Returning to the existing failed session shows its persisted status.
    await page.goto(`/app/history/${failedSlug}`);
    await assertStatusBadge(page, 'Assessment failed');
    await expect(page.getByText(FAILED_NOTICE)).toBeVisible();
    expect((await readResultRow(failedSlug)).status).toBe('failed');
    expect(studentEmail).toContain('@example.test');
    await assertNoPrivateLeak(page);
  });
});
