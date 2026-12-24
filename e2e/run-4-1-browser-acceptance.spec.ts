import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { SQL } from 'bun';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import { startTestSmtpServer } from '../tests/setup/test-smtp-server';
import {
  completeConversationViaBrowser,
  enqueueAssessment,
  expireEvidenceRefs,
  readResultRow,
  signInAsNewStudent,
  startWorker,
  stopWorker,
  waitForResultStatus,
  waitForWorkerReady,
  workerEnv,
  type H5rResultRow,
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
         sealed_at, approved_at, approval_reference, formula_key,
         score_min, score_max)
      VALUES (
        'vocab_focus', ${`r41-real-vocab-rubric-${suffix}`}, 1,
        ${`[LABELED FIXTURE] Rubric ${suffix}`}, 'browser-consent-fixture',
        now(), now(), 'e2e:run-4-1-consent-fixture',
        'r41-real-vocab-formula', '0', '100'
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
        (configuration_id, version_no, activity_type, ai_configuration_version_id)
      VALUES (
        ${activityId}, 1, 'vocab_focus', ${aiBundleId}
      )
      RETURNING id
    `) as Array<{ id: string }>;
    const configVersionId = configRows[0]!.id;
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
    await sql`
      UPDATE app.activity_configuration_versions
         SET sealed_at = now()
       WHERE id = ${configVersionId}
    `;
    await sql`
      UPDATE app.activity_configurations
         SET published_version_id = ${configVersionId}
       WHERE id = ${activityId}
    `;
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
    await sql.begin(async (tx) => {
      const sessionRows = (await tx`
        INSERT INTO app.practice_sessions (
          student_id, slug, unit_version_id, scenario_version_id,
          activity_configuration_version_id, activity_type,
          ai_configuration_version_id, creation_key, interaction_status,
          end_reason, started_at, ended_at, state_revision, synthetic
        )
        VALUES (
          ${rows[0]!.id}, ${slug}, ${tuple.unitVersionId},
          ${tuple.scenarioVersionId}, ${tuple.configurationVersionId},
          'vocab_focus', ${tuple.aiConfigurationVersionId},
          ${`r41-pending-${suffix}-${randomUUID()}`}, 'finished',
          'vocab_policy', now(), now(), 1, false
        )
        RETURNING id
      `) as Array<{ id: string }>;
      await tx`
        INSERT INTO app.vocab_sessions
          (session_id, configuration_version_id, target_item_count)
        VALUES (${sessionRows[0]!.id}, ${tuple.configurationVersionId}, 2)
      `;
      await tx`
        INSERT INTO app.assessment_results (
          session_id, rubric_version_id, ai_configuration_version_id,
          status, feedback_status
        )
        VALUES (
          ${sessionRows[0]!.id}, ${tuple.rubricVersionId},
          ${tuple.aiConfigurationVersionId}, 'pending', 'pending'
        )
      `;
    });
    return slug;
  });
}

/** Pending synthetic vocab fixture with assessed item inputs; the worker still
 * computes and commits the final assessment result. */
async function createPendingSyntheticVocabSession(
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
    const slug = `ses-r41-syn-${suffix}-${randomUUID().replaceAll('-', '')}`;
    await sql.begin(async (tx) => {
      const sessionRows = (await tx`
        INSERT INTO app.practice_sessions (
          student_id, slug, unit_version_id, scenario_version_id,
          activity_configuration_version_id, activity_type,
          ai_configuration_version_id, creation_key, interaction_status,
          end_reason, started_at, ended_at, state_revision, synthetic
        )
        VALUES (
          ${rows[0]!.id}, ${slug}, ${tuple.unitVersionId},
          ${tuple.scenarioVersionId}, ${tuple.configurationVersionId},
          'vocab_focus', ${tuple.aiConfigurationVersionId},
          ${`r41-syn-${suffix}`}, 'finished', 'vocab_policy',
          now(), now(), 1, true
        )
        RETURNING id
      `) as Array<{ id: string }>;
      const sessionId = sessionRows[0]!.id;
      await tx`
        INSERT INTO app.assessment_results (
          session_id, rubric_version_id, ai_configuration_version_id,
          status, feedback_status
        )
        VALUES (
          ${sessionId}, ${tuple.rubricVersionId},
          ${tuple.aiConfigurationVersionId}, 'pending', 'pending'
        )
      `;
      await tx`
        INSERT INTO app.vocab_sessions
          (session_id, configuration_version_id, target_item_count)
        VALUES (${sessionId}, ${tuple.configurationVersionId}, 2)
      `;
      const refs = (await tx`
        SELECT id FROM app.vocab_references
         WHERE configuration_version_id = ${tuple.configurationVersionId}
         ORDER BY position ASC
      `) as Array<{ id: string }>;
      for (const [index, ref] of refs.entries()) {
        const [item] = (await tx`
          INSERT INTO app.vocab_session_items
            (session_id, configuration_version_id, reference_id, position, status)
          VALUES (
            ${sessionId}, ${tuple.configurationVersionId}, ${ref.id},
            ${index + 1}, 'pending'
          )
          RETURNING id
        `) as Array<{ id: string }>;
        const [attempt] = (await tx`
          INSERT INTO app.vocab_item_attempts (
            item_id, submission_key, submission_no, academic_attempt_no,
            status, item_score, meets_threshold, assessed_at
          )
          VALUES (
            ${item!.id}, ${`r41-att-${suffix}-${index + 1}`}, 1, 1,
            'assessed', '92', true, now()
          )
          RETURNING id
        `) as Array<{ id: string }>;
        await tx`
          UPDATE app.vocab_session_items
             SET status = 'passed',
                 selected_attempt_id = ${attempt!.id},
                 resolved_at = now()
           WHERE id = ${item!.id}
        `;
      }
    });
    return slug;
  });
}

async function readResultRowMaybe(slug: string): Promise<H5rResultRow | null> {
  return withSql(async (sql) => {
    const rows = (await sql`
      SELECT ar.status, ar.final_score, ar.assessed_at, ar.failure_code,
             ps.synthetic, ps.activity_type
        FROM app.assessment_results ar
        JOIN app.practice_sessions ps ON ps.id = ar.session_id
       WHERE ps.slug = ${slug}
       LIMIT 1
    `) as Array<{
      status: string;
      final_score: string | null;
      assessed_at: string | null;
      failure_code: string | null;
      synthetic: boolean;
      activity_type: string;
    }>;
    return (rows[0] as H5rResultRow | undefined) ?? null;
  });
}

async function completeConversationInBrowser(page: Page): Promise<string> {
  await completeConversationViaBrowser(page);
  const historyLink = page.getByRole('link', {
    name: 'View session in history',
  });
  await expect(historyLink).toBeVisible();
  const href = await historyLink.getAttribute('href');
  expect(href).toMatch(/\/app\/history\/[^/?]+/);
  return href!.split('/').filter(Boolean).pop()!.split('?')[0]!;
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
      await sql.begin(async (tx) => {
        const sessionRows = (await tx`
          INSERT INTO app.practice_sessions (
            student_id, slug, unit_version_id, scenario_version_id,
            activity_configuration_version_id, activity_type,
            ai_configuration_version_id, creation_key, interaction_status,
            end_reason, started_at, ended_at, state_revision, synthetic
          )
          VALUES (
            ${rows[0]!.id}, ${slug}, ${tuple.unitVersionId},
            ${tuple.scenarioVersionId}, ${tuple.configurationVersionId},
            'vocab_focus', ${tuple.aiConfigurationVersionId},
            ${`r41-real-${suffix}`}, 'finished', 'vocab_policy',
            now(), now(), 1, false
          )
          RETURNING id
        `) as Array<{ id: string }>;
        const sessionId = sessionRows[0]!.id;
        await tx`
          INSERT INTO app.assessment_results (
            session_id, rubric_version_id, ai_configuration_version_id,
            status, feedback_status
          )
          VALUES (
            ${sessionId}, ${tuple.rubricVersionId},
            ${tuple.aiConfigurationVersionId}, 'pending', 'pending'
          )
        `;
        await tx`
          INSERT INTO app.vocab_sessions
            (session_id, configuration_version_id, target_item_count)
          VALUES (${sessionId}, ${tuple.configurationVersionId}, 2)
        `;
        const refs = (await tx`
          SELECT id FROM app.vocab_references
           WHERE configuration_version_id = ${tuple.configurationVersionId}
           ORDER BY position ASC
        `) as Array<{ id: string }>;
        for (const [index, ref] of refs.entries()) {
          await tx`
            INSERT INTO app.vocab_session_items
              (session_id, configuration_version_id, reference_id, position, status)
            VALUES (
              ${sessionId}, ${tuple.configurationVersionId}, ${ref.id},
              ${index + 1}, 'pending'
            )
          `;
        }
      });
    });

    // Let the local deterministic worker commit the withheld row from the
    // pending assessment result; no final result is injected by the fixture.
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
    await expect(
      page.getByText('Withheld (NE)').filter({ visible: true }).first(),
    ).toBeVisible();
    await assertNoPrivateLeak(page);
  });

  test('FA04/A19: pending -> completed refreshes automatically then stops polling', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const email = await signInAsNewStudent(page);
    const suffix = randomUUID().slice(0, 8);
    const tuple = await createRealParticipantVocabTuple(suffix);
    const slug = await createPendingSyntheticVocabSession(
      email,
      tuple,
      `done-${suffix}`,
    );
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
    const extra = test.info().project as unknown as Record<string, unknown>;
    const smtp = extra.__r41Smtp as { port: number };
    await stopWorker(extra.__r41Worker as Parameters<typeof stopWorker>[0]);
    const failedSlug = await completeConversationInBrowser(page);
    await expect
      .poll(async () => (await readResultRowMaybe(failedSlug))?.status, {
        timeout: 15_000,
      })
      .toBe('pending');
    // Expire evidence so the worker produces a genuine `failed` terminal row.
    await expireEvidenceRefs(failedSlug);
    // Second session for stale-response and switching assertions (worker is
    // still stopped, so both assessments remain pending deterministically).
    const secondSlug = await completeConversationInBrowser(page);
    await expect
      .poll(async () => (await readResultRowMaybe(secondSlug))?.status, {
        timeout: 15_000,
      })
      .toBe('pending');
    await page.goto(`/app/history/${failedSlug}`);
    await expect(
      page.getByText('Assessment pending', { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(PENDING_NOTICE).first()).toBeVisible();
    const worker = startWorker(workerEnv(String(smtp.port)));
    await waitForWorkerReady(worker);
    extra.__r41Worker = worker;
    await assertStatusBadge(page, 'Assessment failed');
    await expect(page.getByText(FAILED_NOTICE)).toBeVisible();
    await waitForResultStatus(failedSlug, ['failed']);
    await waitForResultStatus(secondSlug, ['completed']);
    expect((await readResultRow(failedSlug)).final_score).toBeNull();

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
