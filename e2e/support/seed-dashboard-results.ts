import { SQL } from 'bun';
import { markEmailVerified } from './db';
import {
  writeDashboardFixtures,
  type DashboardE2eFixtures,
  type DashboardFixtureAccount,
} from './dashboard-fixtures';
import {
  assertRunCookiePrefix,
  fixtureAuthRequest,
  withFixtureAuthEnvironment,
} from './fixture-auth';
import { createDatabaseClient } from '../../src/infrastructure/database/client';
import { recomputeStatisticsForSession } from '../../src/features/statistics/statistics-service';
import { registerPublishedE2eProvenance } from './seed-practice';

const PASSWORD = 'QaDashboard!Passw0rd-2026';

const STUDENT_A: DashboardFixtureAccount = {
  name: 'QA Dashboard Student A',
  email: 'e2e-dashboard-student-a@example.test',
  password: PASSWORD,
};

const STUDENT_B: DashboardFixtureAccount = {
  name: 'QA Dashboard Student B',
  email: 'e2e-dashboard-student-b@example.test',
  password: PASSWORD,
};

function readCookieHeader(response: Response): string {
  const cookies =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];
  const raw = cookies.length
    ? cookies
    : [response.headers.get('set-cookie') ?? ''].filter(Boolean);
  return raw
    .map((cookie) => cookie.split(';')[0]?.trim() ?? '')
    .filter(Boolean)
    .join('; ');
}

async function ensureFixtureAccount(
  databaseUrl: string,
  sql: SQL,
  baseUrl: string,
  account: DashboardFixtureAccount,
): Promise<string> {
  const existing = await sql<{ id: string }[]>`
    SELECT id FROM app.users WHERE email = ${account.email} LIMIT 1
  `;
  if (existing.length === 0) {
    const signup = await withFixtureAuthEnvironment(databaseUrl, baseUrl, () =>
      fixtureAuthRequest(baseUrl, '/sign-up/email', account),
    );
    if (!signup.ok) {
      throw new Error(
        `Dashboard fixture sign-up failed for ${account.email} with ${signup.status}`,
      );
    }
  }
  const verified = await markEmailVerified(account.email);
  if (verified !== 1) {
    throw new Error(
      `Dashboard fixture account was not created for ${account.email}`,
    );
  }
  const { response, cookie } = await withFixtureAuthEnvironment(
    databaseUrl,
    baseUrl,
    async () => {
      const signinResponse = await fixtureAuthRequest(
        baseUrl,
        '/sign-in/email',
        {
          email: account.email,
          password: account.password,
        },
      );
      const sessionCookie = readCookieHeader(signinResponse);
      if (signinResponse.ok && sessionCookie) {
        assertRunCookiePrefix(
          sessionCookie,
          `Dashboard fixture ${account.email}`,
        );
      }
      return { response: signinResponse, cookie: sessionCookie };
    },
  );
  if (!response.ok || !cookie) {
    throw new Error(
      `Dashboard fixture sign-in failed for ${account.email} with ${response.status}`,
    );
  }
  return cookie;
}

async function createSession(
  baseUrl: string,
  cookie: string,
  input: {
    idempotencyKey: string;
    activityType: 'conversation' | 'activity' | 'vocab_focus';
    unitSlug: string;
    scenarioSlug: string;
  },
): Promise<string> {
  const response = await fetch(`${baseUrl}/api/v1/sessions`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: baseUrl,
      cookie,
      'idempotency-key': input.idempotencyKey,
    },
    body: JSON.stringify({
      unitSlug: input.unitSlug,
      scenarioSlug: input.scenarioSlug,
      activityType: input.activityType,
    }),
  });
  const body = (await response.json().catch(() => null)) as {
    summary?: { status?: { sessionSlug?: string } };
  } | null;
  const slug = body?.summary?.status?.sessionSlug;
  if (!response.ok || !slug) {
    throw new Error(
      `Dashboard fixture session ${input.idempotencyKey} failed with ${response.status}`,
    );
  }
  return slug;
}

interface SessionRow {
  id: string;
  activityType: 'conversation' | 'activity' | 'vocab_focus';
  aiConfigurationVersionId: string;
}

async function createDirectSyntheticVocabSession(
  sql: SQL,
  studentEmail: string,
  unitSlug: string,
  scenarioSlug: string,
): Promise<string> {
  const [fixture] = await sql<
    {
      student_id: string;
      unit_version_id: string;
      scenario_version_id: string;
      config_version_id: string;
      ai_configuration_version_id: string;
    }[]
  >`
    SELECT profile.id AS student_id,
           lu.published_version_id AS unit_version_id,
           ls.published_version_id AS scenario_version_id,
           ac.published_version_id AS config_version_id,
           acv.ai_configuration_version_id
      FROM app.users auth_user
      JOIN app.user_profiles profile ON profile.auth_user_id = auth_user.id
      JOIN app.learning_units lu ON lu.slug = ${unitSlug}
      JOIN app.scenarios ls ON ls.unit_id = lu.id AND ls.slug = ${scenarioSlug}
      JOIN app.activity_configurations ac
        ON ac.scenario_id = ls.id AND ac.activity_type = 'vocab_focus'
      JOIN app.activity_configuration_versions acv
        ON acv.id = ac.published_version_id
     WHERE auth_user.email = ${studentEmail}
       AND ac.enabled = true
       AND lu.published_version_id IS NOT NULL
       AND ls.published_version_id IS NOT NULL
       AND ac.published_version_id IS NOT NULL
     LIMIT 1
  `;
  if (!fixture) {
    throw new Error(
      `Dashboard vocab fixture is unavailable for ${unitSlug}/${scenarioSlug}`,
    );
  }
  const slug = `ses-${crypto.randomUUID().replaceAll('-', '')}`;
  await sql.begin(async (tx) => {
    const [session] = (await tx`
      INSERT INTO app.practice_sessions (
        student_id, slug, unit_version_id, scenario_version_id,
        activity_configuration_version_id, activity_type,
        ai_configuration_version_id, creation_key, interaction_status,
        state_revision, synthetic
      )
      VALUES (
        ${fixture.student_id}, ${slug}, ${fixture.unit_version_id},
        ${fixture.scenario_version_id}, ${fixture.config_version_id},
        'vocab_focus', ${fixture.ai_configuration_version_id},
        ${`dashboard-vocab-${crypto.randomUUID()}`}, 'created', 0, true
      )
      RETURNING id
    `) as Array<{ id: string }>;
    await tx`
      INSERT INTO app.vocab_sessions (
        session_id, configuration_version_id, target_item_count
      )
      VALUES (${session.id}, ${fixture.config_version_id}, 1)
    `;
    const [reference] = (await tx`
      SELECT id
        FROM app.vocab_references
       WHERE configuration_version_id = ${fixture.config_version_id}
         AND eligible = true
       ORDER BY position ASC
       LIMIT 1
    `) as Array<{ id: string }>;
    if (!reference) {
      throw new Error('Dashboard vocab fixture has no eligible reference');
    }
    await tx`
      INSERT INTO app.vocab_session_items (
        session_id, configuration_version_id, reference_id, position, status
      )
      VALUES (
        ${session.id}, ${fixture.config_version_id}, ${reference.id}, 1, 'pending'
      )
    `;
  });
  return slug;
}

async function loadSession(sql: SQL, slug: string): Promise<SessionRow> {
  const [row] = await sql<
    {
      id: string;
      activity_type: 'conversation' | 'activity' | 'vocab_focus';
      ai_configuration_version_id: string;
    }[]
  >`
    SELECT id, activity_type, ai_configuration_version_id
      FROM app.practice_sessions
     WHERE slug = ${slug}
     LIMIT 1
  `;
  if (!row) {
    throw new Error(`Dashboard fixture session not found: ${slug}`);
  }
  return {
    id: row.id,
    activityType: row.activity_type,
    aiConfigurationVersionId: row.ai_configuration_version_id,
  };
}

async function finishSession(
  sql: SQL,
  slug: string,
  input: {
    createdAt: string;
    endReason: string;
    interactionStatus?: 'finished' | 'cancelled';
  },
): Promise<SessionRow> {
  const row = await loadSession(sql, slug);
  if (
    row.activityType === 'activity' &&
    input.interactionStatus !== 'cancelled'
  ) {
    const [existing] = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count
        FROM app.activity_answers
       WHERE session_question_id IN (
         SELECT id FROM app.activity_session_questions WHERE session_id = ${row.id}
       )
    `;
    if ((existing?.count ?? 0) === 0) {
      await sql`
        INSERT INTO app.activity_answers
          (session_question_id, submission_key, submission_no, status, submitted_at, accepted_at)
        SELECT id, 'dashboard-seed-' || position, 1, 'accepted', now(), now()
          FROM app.activity_session_questions
         WHERE session_id = ${row.id}
      `;
    }
  }
  const created = new Date(input.createdAt);
  const started = new Date(created.getTime() + 1000);
  const ended = new Date(created.getTime() + 2000);
  await sql`
    UPDATE app.practice_sessions
       SET created_at = ${created},
           interaction_status = ${input.interactionStatus ?? 'finished'},
           end_reason = ${input.endReason},
           started_at = ${started},
           ended_at = ${ended},
           last_activity_at = ${ended}
     WHERE id = ${row.id}
  `;
  return row;
}

async function rubricId(
  sql: SQL,
  activityType: 'conversation' | 'activity' | 'vocab_focus',
  rubricKey: string,
  versionNo: number,
): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    SELECT id
      FROM app.rubric_versions
     WHERE activity_type = ${activityType}
       AND rubric_key = ${rubricKey}
       AND version_no = ${versionNo}
     LIMIT 1
  `;
  if (!row) {
    throw new Error(
      `Dashboard fixture rubric not found: ${activityType}/${rubricKey}/v${versionNo}`,
    );
  }
  return row.id;
}

async function insertAssessment(
  sql: SQL,
  session: SessionRow,
  input: {
    rubricVersionId: string;
    status: 'completed' | 'pending' | 'withheld';
    finalScore?: string;
    cefrLevel?: string;
  },
): Promise<void> {
  const completed = input.status === 'completed';
  const finalScore = completed ? (input.finalScore ?? '0') : null;
  const cefrLevel = completed && input.cefrLevel ? input.cefrLevel : null;
  const weightedMean = cefrLevel ? finalScore : null;
  const assessedAt = input.status === 'pending' ? null : new Date();
  await sql`
    INSERT INTO app.assessment_results (
      session_id, rubric_version_id, ai_configuration_version_id,
      status, final_score, weighted_mean, cefr_level, feedback_status,
      score_schema_version, assessed_at
    )
    VALUES (
      ${session.id}, ${input.rubricVersionId}, ${session.aiConfigurationVersionId},
      ${input.status}, ${finalScore}, ${weightedMean}, ${cefrLevel},
      'pending', 1, ${assessedAt}
    )
    ON CONFLICT (session_id) DO NOTHING
  `;
}

async function bumpTelephoneCourtesyUnitVersion(sql: SQL): Promise<void> {
  const [unit] = await sql<
    { id: string; published_version_id: string | null }[]
  >`
    SELECT id, published_version_id
      FROM app.learning_units
     WHERE slug = 'telephone-courtesy'
     LIMIT 1
  `;
  if (!unit) {
    throw new Error('Telephone Courtesy unit is missing for E2E seeding');
  }
  const [existingV2] = await sql<{ id: string }[]>`
    SELECT id
      FROM app.learning_unit_versions
     WHERE unit_id = ${unit.id}
       AND version_no = 2
     LIMIT 1
  `;
  let version2Id = existingV2?.id;
  if (!version2Id) {
    const [inserted] = await sql<{ id: string }[]>`
      INSERT INTO app.learning_unit_versions
        (unit_id, version_no, sealed_at, title, summary, objectives, materials)
      SELECT unit_id, 2, now(), title, summary, objectives, materials
        FROM app.learning_unit_versions
       WHERE unit_id = ${unit.id}
         AND version_no = 1
      RETURNING id
    `;
    version2Id = inserted?.id;
  }
  if (!version2Id) {
    throw new Error('Could not create the historical unit version fixture');
  }
  if (unit.published_version_id !== version2Id) {
    await sql`
      UPDATE app.learning_units
         SET published_version_id = ${version2Id}
       WHERE id = ${unit.id}
    `;
  }
}

async function ensureUnpublishedContent(sql: SQL): Promise<void> {
  await sql`
    INSERT INTO app.learning_units (slug)
    VALUES ('dashboard-unpublished-unit')
    ON CONFLICT (slug) DO NOTHING
  `;
  const [menuTalk] = await sql<{ id: string }[]>`
    SELECT id FROM app.learning_units WHERE slug = 'menu-talk' LIMIT 1
  `;
  if (menuTalk) {
    await sql`
      INSERT INTO app.scenarios (unit_id, slug)
      VALUES (${menuTalk.id}, 'dashboard-unpublished-scenario')
      ON CONFLICT (unit_id, slug) DO NOTHING
    `;
  }
}

async function ensureCustomActivityRubric(sql: SQL): Promise<void> {
  await sql`
    INSERT INTO app.rubric_versions (
      activity_type, rubric_key, version_no, label, source_reference,
      score_min, score_max, formula_key, sealed_at
    )
    VALUES (
      'activity',
      'e2e-synthetic-activity-rubric',
      2,
      '[SYNTHETIC] E2E activity rubric v2',
      'synthetic-e2e-dashboard-v2',
      '0',
      '10',
      'cefr-weighted-v1',
      now()
    )
    ON CONFLICT (activity_type, rubric_key, version_no) DO NOTHING
  `;
}

/**
 * Seeds persisted dashboard fixtures into the isolated E2E database. The data
 * deliberately covers all activity types, repeated attempts, pending/withheld/
 * cancelled states, compatible and incompatible rubric definitions, a genuine
 * zero score, unpublished content and a historical unit content version.
 */
export async function seedDashboardResultsFixtures(
  databaseUrl: string,
  baseUrl: string,
): Promise<DashboardE2eFixtures> {
  const client = createDatabaseClient(databaseUrl);
  const sql = client.sql as unknown as SQL;

  try {
    const cookieA = await ensureFixtureAccount(
      databaseUrl,
      sql,
      baseUrl,
      STUDENT_A,
    );
    const cookieB = await ensureFixtureAccount(
      databaseUrl,
      sql,
      baseUrl,
      STUDENT_B,
    );
    await ensureUnpublishedContent(sql);
    await ensureCustomActivityRubric(sql);

    const conversationSlugOld = await createSession(baseUrl, cookieA, {
      idempotencyKey: 'e2e-dashboard-a-conv-old-v1',
      activityType: 'conversation',
      unitSlug: 'telephone-courtesy',
      scenarioSlug: 'reservation-call',
    });
    const conversationSlugCancelled = await createSession(baseUrl, cookieA, {
      idempotencyKey: 'e2e-dashboard-a-conv-cancelled-v1',
      activityType: 'conversation',
      unitSlug: 'telephone-courtesy',
      scenarioSlug: 'reservation-call',
    });

    // Publish a newer content version only after the historical session is
    // pinned to version 1, preserving the same logical Unit and Scenario.
    await bumpTelephoneCourtesyUnitVersion(sql);
    await registerPublishedE2eProvenance(
      sql,
      'telephone-courtesy',
      'reservation-call',
    );
    const conversationSlugLatestPending = await createSession(
      baseUrl,
      cookieA,
      {
        idempotencyKey: 'e2e-dashboard-a-conv-latest-v1',
        activityType: 'conversation',
        unitSlug: 'telephone-courtesy',
        scenarioSlug: 'reservation-call',
      },
    );
    const activitySlugWithheld = await createSession(baseUrl, cookieA, {
      idempotencyKey: 'e2e-dashboard-a-activity-withheld-v1',
      activityType: 'activity',
      unitSlug: 'telephone-courtesy',
      scenarioSlug: 'reservation-call',
    });
    // The seeded menu-talk Vocab configuration intentionally exercises the
    // honest invalid-configuration state in Student journeys. Its published
    // session cannot pass the B12 real-participant policy gate through the API,
    // so the dashboard's synthetic pending fixture is persisted directly.
    const vocabSlugPending = await createDirectSyntheticVocabSession(
      sql,
      STUDENT_A.email,
      'menu-talk',
      'menu-explanation',
    );
    const catchConversationSlugPending = await createSession(baseUrl, cookieA, {
      idempotencyKey: 'e2e-dashboard-a-catch-conv-pending-v1',
      activityType: 'conversation',
      unitSlug: 'catch-the-point',
      scenarioSlug: 'categorized-activity',
    });

    const conversationSlugCompleted = await createSession(baseUrl, cookieB, {
      idempotencyKey: 'e2e-dashboard-b-conv-completed-v1',
      activityType: 'conversation',
      unitSlug: 'telephone-courtesy',
      scenarioSlug: 'reservation-call',
    });
    const activitySlugZero = await createSession(baseUrl, cookieB, {
      idempotencyKey: 'e2e-dashboard-b-activity-zero-v1',
      activityType: 'activity',
      unitSlug: 'telephone-courtesy',
      scenarioSlug: 'reservation-call',
    });
    const activitySlugCustomRubric = await createSession(baseUrl, cookieB, {
      idempotencyKey: 'e2e-dashboard-b-activity-v2-v1',
      activityType: 'activity',
      unitSlug: 'telephone-courtesy',
      scenarioSlug: 'reservation-call',
    });

    const conversationRubric = await rubricId(
      sql,
      'conversation',
      'e2e-synthetic-conversation-rubric',
      1,
    );
    const activityRubricV1 = await rubricId(
      sql,
      'activity',
      'e2e-synthetic-activity-rubric',
      1,
    );
    const activityRubricV2 = await rubricId(
      sql,
      'activity',
      'e2e-synthetic-activity-rubric',
      2,
    );

    const oldConversation = await finishSession(sql, conversationSlugOld, {
      createdAt: '2026-12-08T09:00:00.000Z',
      endReason: 'manual_finish',
    });
    await insertAssessment(sql, oldConversation, {
      rubricVersionId: conversationRubric,
      status: 'completed',
      finalScore: '84.5',
      cefrLevel: 'B2',
    });

    await finishSession(sql, conversationSlugCancelled, {
      createdAt: '2026-12-05T09:00:00.000Z',
      endReason: 'cancelled',
      interactionStatus: 'cancelled',
    });

    const latestConversation = await finishSession(
      sql,
      conversationSlugLatestPending,
      {
        createdAt: '2026-12-14T09:00:00.000Z',
        endReason: 'manual_finish',
      },
    );
    await insertAssessment(sql, latestConversation, {
      rubricVersionId: conversationRubric,
      status: 'pending',
    });

    const activityWithheld = await finishSession(sql, activitySlugWithheld, {
      createdAt: '2026-12-10T09:00:00.000Z',
      endReason: 'all_answers',
    });
    await insertAssessment(sql, activityWithheld, {
      rubricVersionId: activityRubricV1,
      status: 'withheld',
    });

    await finishSession(sql, vocabSlugPending, {
      createdAt: '2026-12-12T09:00:00.000Z',
      endReason: 'vocab_policy',
    });

    const catchConversation = await finishSession(
      sql,
      catchConversationSlugPending,
      {
        createdAt: '2026-12-13T09:00:00.000Z',
        endReason: 'manual_finish',
      },
    );
    await insertAssessment(sql, catchConversation, {
      rubricVersionId: conversationRubric,
      status: 'pending',
    });

    const completedConversation = await finishSession(
      sql,
      conversationSlugCompleted,
      {
        createdAt: '2026-12-09T09:00:00.000Z',
        endReason: 'manual_finish',
      },
    );
    await insertAssessment(sql, completedConversation, {
      rubricVersionId: conversationRubric,
      status: 'completed',
      finalScore: '72.5',
      cefrLevel: 'B1',
    });

    const zeroActivity = await finishSession(sql, activitySlugZero, {
      createdAt: '2026-12-11T09:00:00.000Z',
      endReason: 'all_answers',
    });
    await insertAssessment(sql, zeroActivity, {
      rubricVersionId: activityRubricV1,
      status: 'completed',
      finalScore: '0',
    });

    const customRubricActivity = await finishSession(
      sql,
      activitySlugCustomRubric,
      {
        createdAt: '2026-12-12T09:00:00.000Z',
        endReason: 'all_answers',
      },
    );
    await insertAssessment(sql, customRubricActivity, {
      rubricVersionId: activityRubricV2,
      status: 'completed',
      finalScore: '6',
    });

    const allSlugs = [
      conversationSlugOld,
      conversationSlugCancelled,
      conversationSlugLatestPending,
      activitySlugWithheld,
      vocabSlugPending,
      catchConversationSlugPending,
      conversationSlugCompleted,
      activitySlugZero,
      activitySlugCustomRubric,
    ];
    for (const slug of allSlugs) {
      const session = await loadSession(sql, slug);
      const recomputed = await recomputeStatisticsForSession(
        client.db,
        session.id,
      );
      if (!recomputed) {
        throw new Error(
          `Dashboard fixture statistics recompute failed for ${slug}`,
        );
      }
    }

    const fixtures: DashboardE2eFixtures = {
      studentA: STUDENT_A,
      studentB: STUDENT_B,
      studentASessionSlugs: {
        conversationOld: conversationSlugOld,
        conversationLatestPending: conversationSlugLatestPending,
        conversationCancelled: conversationSlugCancelled,
        activityWithheld: activitySlugWithheld,
        vocabPending: vocabSlugPending,
        catchConversationPending: catchConversationSlugPending,
      },
      studentBSessionSlugs: {
        conversationCompleted: conversationSlugCompleted,
        activityZero: activitySlugZero,
        activityCustomRubric: activitySlugCustomRubric,
      },
    };
    writeDashboardFixtures(fixtures);
    return fixtures;
  } finally {
    await client.close();
  }
}
