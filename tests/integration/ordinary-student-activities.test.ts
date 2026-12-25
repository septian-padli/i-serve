import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { assertIsolatedTestDatabase } from '../../scripts/database/guard';
import { runMigrations } from '../../scripts/database/migrate';
import type { ActivityType } from '../../src/contracts/dto';
import { createActivitySession } from '../../src/features/activity/activity-lifecycle';
import { sessionEtag } from '../../src/features/conversation/session-etag';
import { createConversationSession } from '../../src/features/conversation/session-lifecycle';
import {
  getActivityConfig,
  publishActivityConfig,
  putActivityConfig,
} from '../../src/features/learning-content/activity-config-service';
import {
  exportLecturerResultsCsv,
  getLecturerResultDetail,
  listLecturerResults,
} from '../../src/features/results/lecturer-results';
import {
  createVocabSession,
  finishVocabSession,
} from '../../src/features/vocab-focus/vocab-lifecycle';
import {
  createDatabaseClient,
  type DatabaseClient,
} from '../../src/infrastructure/database/client';
import { processAssessVocabJob } from '../../src/worker/handlers/assess-vocab';
import { createConversationSessionFixture } from '../activity/helpers/conversation-fixture';
import { createPublishedActivityFixture } from '../activity/helpers/sealed-activity-fixture';
import { createPublishedConversationFixture } from '../conversation/helpers/sealed-fixture';
import { createProfile } from '../database/helpers';
import { seedLegacyAssessedAttempts } from '../vocab-focus/helpers/real-vocab-session';
import { createPublishedVocabFixture } from '../vocab-focus/helpers/sealed-vocab-fixture';

const originalDevUrl = process.env.DATABASE_URL;
const originalExportFlag = process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;

let sql: SQL;
let client: DatabaseClient;
let studentId = '';
let lecturerProfileId = '';

interface Target {
  unitSlug: string;
  scenarioSlug: string;
}

/** Saves the published configuration as a new version, as a Lecturer would. */
async function editAndPublish(
  target: Target,
  activityType: ActivityType,
): Promise<string> {
  const { unitSlug, scenarioSlug } = target;
  const current = await getActivityConfig(
    client.db,
    unitSlug,
    scenarioSlug,
    activityType,
  );
  if (!current.ok) throw new Error(JSON.stringify(current.failure));
  const draft = await putActivityConfig(
    client.db,
    unitSlug,
    scenarioSlug,
    activityType,
    null,
    current.etag,
    current.config.published?.content,
  );
  if (!draft.ok) throw new Error(JSON.stringify(draft.failure));
  const published = await publishActivityConfig(
    client.db,
    unitSlug,
    scenarioSlug,
    activityType,
    draft.etag,
  );
  if (!published.ok) throw new Error(JSON.stringify(published.failure));
  expect(published.config.published?.version).toBeGreaterThan(
    current.config.published!.version,
  );
  const [row] = (await sql`
    SELECT ac.published_version_id
      FROM app.activity_configurations ac
      JOIN app.scenarios s ON s.id = ac.scenario_id
     WHERE s.slug = ${scenarioSlug} AND ac.activity_type = ${activityType}
  `) as Array<{ published_version_id: string }>;
  return row!.published_version_id;
}

const request = (target: Target, activityType: ActivityType) => ({
  studentId,
  creationKey: `ordinary-${crypto.randomUUID()}`,
  rawBody: { ...target, activityType },
});

const slugs = ({ unitSlug, scenarioSlug }: Target): Target => ({
  unitSlug,
  scenarioSlug,
});

async function readSession(studentProfileId: string, activityType: string) {
  const rows = (await sql`
    SELECT id, slug, synthetic, activity_configuration_version_id
      FROM app.practice_sessions
     WHERE student_id = ${studentProfileId}
       AND activity_type = ${activityType}
     ORDER BY created_at DESC
     LIMIT 1
  `) as Array<{
    id: string;
    slug: string;
    synthetic: boolean;
    activity_configuration_version_id: string;
  }>;
  return rows[0]!;
}

beforeAll(async () => {
  sql = new SQL(testUrl, { max: 2 });
  await sql`DROP SCHEMA IF EXISTS app CASCADE`;
  await sql`DROP SCHEMA IF EXISTS drizzle CASCADE`;
  await sql`DROP SCHEMA IF EXISTS pgboss CASCADE`;
  await runMigrations(testUrl);
  client = createDatabaseClient(testUrl, { max: 2 });
  studentId = (await createProfile(sql, 'student')).profileId;
  lecturerProfileId = (await createProfile(sql, 'lecturer')).profileId;
}, 30_000);

afterAll(async () => {
  if (originalExportFlag === undefined) {
    delete process.env.ENABLE_SYNTHETIC_CSV_EXPORT;
  } else {
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = originalExportFlag;
  }
  await client.close();
  await sql.close();
  process.env.DATABASE_URL = originalDevUrl;
});

describe('ordinary student on content a Lecturer just edited (ADR-118)', () => {
  test('starts all three activities and the Lecturer sees the sessions', async () => {
    const conversation = await createPublishedConversationFixture(sql, {
      synthetic: false,
    });
    const activity = await createPublishedActivityFixture(sql, {
      questionCount: 7,
      lecturerProfileId,
    });
    const vocab = await createPublishedVocabFixture(sql, {
      synthetic: false,
      lecturerProfileId,
    });

    const conversationVersion = await editAndPublish(
      conversation,
      'conversation',
    );
    const activityVersion = await editAndPublish(activity, 'activity');
    const vocabVersion = await editAndPublish(vocab, 'vocab_focus');
    await createConversationSessionFixture(sql, {
      studentProfileId: studentId,
      unitVersionId: activity.unitVersionId,
      scenarioVersionId: activity.scenarioVersionId,
      scenarioId: activity.scenarioId,
    });

    const started = [
      {
        type: 'conversation',
        version: conversationVersion,
        outcome: await createConversationSession(
          client.db,
          request(slugs(conversation), 'conversation'),
        ),
      },
      {
        type: 'activity',
        version: activityVersion,
        outcome: await createActivitySession(
          client.db,
          request(slugs(activity), 'activity'),
        ),
      },
      {
        type: 'vocab_focus',
        version: vocabVersion,
        outcome: await createVocabSession(
          client.db,
          request(slugs(vocab), 'vocab_focus'),
        ),
      },
    ];
    const sessionSlugs: string[] = [];
    for (const { type, version, outcome } of started) {
      expect(outcome.ok, `${type}: ${JSON.stringify(outcome)}`).toBe(true);
      const session = await readSession(studentId, type);
      expect(session.synthetic).toBe(false);
      expect(session.activity_configuration_version_id).toBe(version);
      sessionSlugs.push(session.slug);
    }

    const listed = await listLecturerResults(
      client.db,
      new URLSearchParams('pageSize=100'),
    );
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    for (const slug of sessionSlugs) {
      expect(JSON.stringify(listed.page)).toContain(slug);
    }

    // The provisional CSV stays limited to seeded synthetic rows (O-08).
    process.env.ENABLE_SYNTHETIC_CSV_EXPORT = 'true';
    const exported = await exportLecturerResultsCsv(
      client.db,
      new URLSearchParams(),
    );
    expect(exported.ok).toBe(true);
    if (exported.ok) expect(exported.rowCount).toBe(0);
  }, 30_000);

  test('releases the Language Boost average to the Lecturer without rubric approval', async () => {
    const session = await readSession(studentId, 'vocab_focus');
    const [state] = (await sql`
      SELECT state_revision FROM app.practice_sessions WHERE id = ${session.id}
    `) as Array<{ state_revision: string }>;
    await seedLegacyAssessedAttempts(sql, session.id, '90');
    const finished = await finishVocabSession(client.db, {
      studentId,
      sessionSlug: session.slug,
      ifMatchHeader: sessionEtag(session.id, Number(state!.state_revision)),
    });
    expect(finished.ok, JSON.stringify(finished)).toBe(true);
    const outcome = await processAssessVocabJob(
      { db: client.db },
      { sessionId: session.id },
    );
    expect(outcome).toMatchObject({ outcome: 'completed', finalScore: '90' });

    const detail = await getLecturerResultDetail(client.db, {
      sessionSlug: session.slug,
    });
    expect(detail.ok).toBe(true);
    if (!detail.ok) return;
    expect(detail.detail.result.assessment).toMatchObject({
      status: 'completed',
      finalScore: '90',
    });
  });
});
