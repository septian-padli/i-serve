import { SQL } from 'bun';
import {
  R05_DATABASE_NAMES,
  R05_STUDENT_A,
  r05DatabaseUrl,
  withAdminSql,
  type R05Label,
} from './lib';

const label = (process.argv[2] as R05Label | undefined) ?? 'before';
const templateName = R05_DATABASE_NAMES[label];
const baseName = templateName.replace(/_test$/, '');
const scaleName = (size: number) => `${baseName}_scale${size}_test`;

function deterministicId(sequence: number): string {
  return `01900000-0000-7000-8000-${sequence.toString(16).padStart(12, '0')}`;
}

async function cloneTemplate(size: number): Promise<string> {
  const target = scaleName(size);
  await withAdminSql('postgres', async (sql) => {
    const exists = (await sql`
      SELECT 1 AS found FROM pg_database WHERE datname = ${target}
    `) as { found: number }[];
    if (exists.length > 0) return;
    await sql.unsafe(
      `CREATE DATABASE "${target}" WITH TEMPLATE "${templateName}"`,
    );
  });
  return target;
}

interface ConfigRow {
  unit_id: string;
  unit_version_id: string;
  scenario_id: string;
  scenario_version_id: string;
  config_version_id: string;
  activity_type: string;
}

interface PrototypeRow {
  ai_configuration_version_id: string;
  rubric_version_id: string;
}

interface ScaleRow {
  student_id: string;
  slug: string;
}

function isoMinutes(baseMs: number, minutes: number): Date {
  return new Date(baseMs + minutes * 60_000);
}

async function seedWorkload(
  dbName: string,
  size: number,
): Promise<{ students: number; sessions: number; fixtureSessions: number }> {
  const sql = new SQL(r05DatabaseUrl(dbName), { max: 1 });
  try {
    if (size === 6) {
      const [students] = (await sql`
        SELECT count(*)::int AS count FROM app.user_profiles WHERE role = 'student'
      `) as { count: number }[];
      const [sessions] = (await sql`
        SELECT count(*)::int AS count FROM app.practice_sessions
      `) as { count: number }[];
      return {
        students: students?.count ?? 0,
        sessions: sessions?.count ?? 0,
        fixtureSessions: 0,
      };
    }

    const [existing] = (await sql`
      SELECT count(*)::int AS count
        FROM app.practice_sessions
       WHERE slug LIKE ${`ses-s${size}-%`}
    `) as { count: number }[];
    if ((existing?.count ?? 0) > 0) {
      const [students] = (await sql`
        SELECT count(*)::int AS count
          FROM app.user_profiles
         WHERE slug LIKE ${`usr-scale-${size}-%`}
      `) as { count: number }[];
      return {
        students: (students?.count ?? 0) + 2,
        sessions: existing?.count ?? 0,
        fixtureSessions: 0,
      };
    }

    const configs = (await sql`
      SELECT lu.id AS unit_id,
             lu.published_version_id AS unit_version_id,
             s.id AS scenario_id,
             s.published_version_id AS scenario_version_id,
             acv.id AS config_version_id,
             acv.activity_type
        FROM app.learning_units lu
        JOIN app.learning_unit_versions luv
          ON luv.id = lu.published_version_id
         AND luv.unit_id = lu.id
        JOIN app.scenarios s ON s.unit_id = lu.id
        JOIN app.scenario_versions sv
          ON sv.id = s.published_version_id
         AND sv.scenario_id = s.id
        JOIN app.activity_configurations ac ON ac.scenario_id = s.id
        JOIN app.activity_configuration_versions acv
          ON acv.id = ac.published_version_id
         AND acv.configuration_id = ac.id
       WHERE lu.slug LIKE ${`scale-${size}-%`}
         AND lu.published_version_id IS NOT NULL
         AND s.published_version_id IS NOT NULL
         AND ac.published_version_id IS NOT NULL
       ORDER BY lu.slug, s.slug, acv.activity_type
       LIMIT 60
    `) as unknown as ConfigRow[];
    if (configs.length === 0) {
      throw new Error(
        `No published scale configurations found for size ${size}`,
      );
    }

    const prototypes = (await sql`
      SELECT ps.activity_type,
             ps.ai_configuration_version_id,
             ar.rubric_version_id
        FROM app.practice_sessions ps
        JOIN app.assessment_results ar ON ar.session_id = ps.id
       WHERE ar.status = 'completed'
       ORDER BY ps.activity_type
    `) as unknown as (PrototypeRow & { activity_type: string })[];
    const prototypeByType = new Map<string, PrototypeRow>();
    for (const row of prototypes) {
      if (!prototypeByType.has(row.activity_type)) {
        prototypeByType.set(row.activity_type, row);
      }
    }
    const fallbackPrototype = prototypes[0];
    if (!fallbackPrototype) {
      throw new Error('No completed assessment prototype found in template');
    }

    const fixtureStudentRows = (await sql`
      SELECT p.id AS student_id, p.slug
        FROM app.users u
        JOIN app.user_profiles p ON p.auth_user_id = u.id
       WHERE u.email = ${R05_STUDENT_A.email}
       LIMIT 1
    `) as unknown as ScaleRow[];
    const fixtureStudent = fixtureStudentRows[0];
    if (!fixtureStudent) throw new Error('QA student A not found');

    let sequence = 2_000_000;
    const userRows: Record<string, unknown>[] = [];
    const profileRows: Record<string, unknown>[] = [];
    const students: ScaleRow[] = [];
    const now = new Date('2026-12-20T12:00:00Z').getTime();
    for (let i = 0; i < size; i += 1) {
      const userId = deterministicId(sequence++);
      const profileId = deterministicId(sequence++);
      const slug = `usr-scale-${size}-${String(i + 1).padStart(12, '0')}`;
      const email = `${slug}@example.test`;
      userRows.push({
        id: userId,
        name: `Scale Student ${size} ${i + 1}`,
        email,
        createdAt: isoMinutes(now, -60 * 24 * 180),
        updatedAt: isoMinutes(now, -60 * 24 * 180),
      });
      profileRows.push({
        id: profileId,
        auth_user_id: userId,
        slug,
        role: 'student',
        status: 'active',
      });
      students.push({ student_id: profileId, slug });
    }
    const insertUsers = async (rows: Record<string, unknown>[]) => {
      for (let i = 0; i < rows.length; i += 400) {
        const batch = rows.slice(i, i + 400);
        await sql`INSERT INTO app.users ${sql(batch)}`;
      }
    };
    await insertUsers(userRows);
    for (let i = 0; i < profileRows.length; i += 400) {
      const batch = profileRows.slice(i, i + 400);
      await sql`INSERT INTO app.user_profiles ${sql(batch)}`;
    }

    const sessionTotal = size * 3;
    const fixtureShare = Math.floor(sessionTotal / 6);
    const sessionRows: Record<string, unknown>[] = [];
    const conversationRows: Record<string, unknown>[] = [];
    const activityRows: Record<string, unknown>[] = [];
    const vocabRows: Record<string, unknown>[] = [];
    const assessmentRows: Record<string, unknown>[] = [];
    const base = now - 60 * 60 * 1000;
    for (let i = 0; i < sessionTotal; i += 1) {
      const owner =
        i < fixtureShare
          ? fixtureStudent
          : students[(i - fixtureShare) % students.length]!;
      const config = configs[i % configs.length]!;
      const prototype =
        prototypeByType.get(config.activity_type) ?? fallbackPrototype;
      const createdAt = isoMinutes(base, -i * 25);
      const startedAt = isoMinutes(createdAt.getTime(), 1);
      const endedAt = isoMinutes(createdAt.getTime(), 6);
      const lastActivityAt = endedAt;
      const statusPattern = i % 12;
      const cancelled = statusPattern === 0;
      const sessionId = deterministicId(sequence++);
      const assessmentId = deterministicId(sequence++);
      const slug = `ses-s${size}-${String(i + 1).padStart(18, '0')}`;
      sessionRows.push({
        id: sessionId,
        student_id: owner.student_id,
        slug,
        unit_version_id: config.unit_version_id,
        scenario_version_id: config.scenario_version_id,
        activity_configuration_version_id: config.config_version_id,
        activity_type: config.activity_type,
        ai_configuration_version_id: prototype.ai_configuration_version_id,
        creation_key: `scale-${size}-${i + 1}`,
        interaction_status: cancelled ? 'cancelled' : 'finished',
        end_reason: cancelled ? 'cancelled' : 'manual_finish',
        started_at: startedAt,
        ended_at: endedAt,
        last_activity_at: lastActivityAt,
        state_revision: 4,
        synthetic: true,
        created_at: createdAt,
        updated_at: endedAt,
      });
      if (config.activity_type === 'conversation') {
        conversationRows.push({ session_id: sessionId });
      } else if (config.activity_type === 'activity') {
        activityRows.push({
          session_id: sessionId,
          configuration_version_id: config.config_version_id,
          selection_completed_at: endedAt,
        });
      } else {
        vocabRows.push({
          session_id: sessionId,
          configuration_version_id: config.config_version_id,
          target_item_count: 5,
        });
      }
      const assessedAt = isoMinutes(endedAt.getTime(), 2);
      const assessmentStatus =
        cancelled || statusPattern === 1
          ? 'pending'
          : statusPattern === 2
            ? 'processing'
            : statusPattern === 3
              ? 'withheld'
              : statusPattern === 4
                ? 'failed'
                : statusPattern === 5
                  ? 'not_applicable'
                  : 'completed';
      const terminal = [
        'completed',
        'withheld',
        'failed',
        'not_applicable',
      ].includes(assessmentStatus);
      const failed = assessmentStatus === 'failed';
      const notApplicable = assessmentStatus === 'not_applicable';
      const score = assessmentStatus === 'completed' ? 55 + (i % 41) : null;
      assessmentRows.push({
        id: assessmentId,
        session_id: sessionId,
        rubric_version_id: prototype.rubric_version_id,
        ai_configuration_version_id: prototype.ai_configuration_version_id,
        status: assessmentStatus,
        final_score: score === null ? null : score.toFixed(2),
        weighted_mean: score === null ? null : score.toFixed(2),
        cefr_level:
          score === null
            ? null
            : score >= 85
              ? 'B2'
              : score >= 70
                ? 'B1'
                : 'A2',
        feedback_status: failed
          ? 'failed'
          : notApplicable
            ? 'not_applicable'
            : 'pending',
        feedback: null,
        feedback_language: null,
        score_details: score === null ? null : { overall: score },
        score_schema_version: 1,
        assessed_at: terminal ? assessedAt : null,
        feedback_at: failed || notApplicable ? assessedAt : null,
        failure_code: failed ? 'synthetic_failure' : null,
        processing_revision: 0,
        created_at: endedAt,
        updated_at: terminal ? assessedAt : endedAt,
      });
    }
    await sql.begin(async (tx) => {
      for (let i = 0; i < sessionRows.length; i += 250) {
        await tx`INSERT INTO app.practice_sessions ${sql(sessionRows.slice(i, i + 250))}`;
      }
      for (let i = 0; i < conversationRows.length; i += 400) {
        await tx`INSERT INTO app.conversation_sessions ${sql(conversationRows.slice(i, i + 400))}`;
      }
      for (let i = 0; i < activityRows.length; i += 400) {
        await tx`INSERT INTO app.activity_sessions ${sql(activityRows.slice(i, i + 400))}`;
      }
      for (let i = 0; i < vocabRows.length; i += 400) {
        await tx`INSERT INTO app.vocab_sessions ${sql(vocabRows.slice(i, i + 400))}`;
      }
      for (let i = 0; i < assessmentRows.length; i += 250) {
        await tx`INSERT INTO app.assessment_results ${sql(assessmentRows.slice(i, i + 250))}`;
      }
    });
    await sql`ANALYZE app.practice_sessions`;
    await sql`ANALYZE app.assessment_results`;
    return {
      students: students.length + 2,
      sessions: sessionTotal,
      fixtureSessions: fixtureShare,
    };
  } finally {
    await sql.close({ timeout: 1 });
  }
}

const sizes = [6, 100, 1000] as const;
const summary: Array<Record<string, unknown>> = [];
for (const size of sizes) {
  const name = await cloneTemplate(size);
  const seeded = await seedWorkload(name, size);
  summary.push({ size, database: name, ...seeded });
  console.log(
    `[${label}] scale ${size}: database=${name} students=${seeded.students} sessions=${seeded.sessions} fixtureA=${seeded.fixtureSessions}`,
  );
}
console.log(JSON.stringify({ label, summary }));
