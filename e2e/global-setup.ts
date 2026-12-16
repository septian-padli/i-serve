import { runMigrations } from '../scripts/database/migrate';
import { e2eDatabaseUrl } from '../tests/integration/helpers';
import { seedE2eLearningFixtures } from './support/seed-learning';
import { seedBrowserFixtures } from './support/browser-fixtures';
import { seedDashboardResultsFixtures } from './support/seed-dashboard-results';
import {
  LECTURER_EMAIL,
  LECTURER_NAME,
  LECTURER_PASSWORD,
  setProfileStatus,
} from './support/accounts';

function bootstrapLecturer(databaseUrl: string): void {
  if (!process.env.BETTER_AUTH_SECRET) {
    throw new Error('BETTER_AUTH_SECRET is required for the browser suite');
  }
  if (!LECTURER_EMAIL || !LECTURER_PASSWORD) {
    throw new Error(
      'BOOTSTRAP_LECTURER_EMAIL and BOOTSTRAP_LECTURER_PASSWORD are required to provision the synthetic Lecturer',
    );
  }

  const script =
    process.env.E2E_BOOTSTRAP_SCRIPT ?? 'scripts/auth/bootstrap-lecturer.ts';
  const result = Bun.spawnSync({
    cmd: ['bun', script],
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      BOOTSTRAP_LECTURER_EMAIL: LECTURER_EMAIL,
      BOOTSTRAP_LECTURER_PASSWORD: LECTURER_PASSWORD,
      BOOTSTRAP_LECTURER_NAME: LECTURER_NAME,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  if (result.exitCode === 0) {
    return;
  }

  const output = `${result.stdout.toString()}\n${result.stderr.toString()}`;
  if (output.includes('LECTURER_EXISTS')) {
    return;
  }
  throw new Error(
    `First-Lecturer bootstrap failed with exit ${result.exitCode}: ${output.slice(0, 500)}`,
  );
}

/**
 * Prepares the browser suite's own isolated database. Refuses any URL that is
 * not test-named, not e2e-owned, or that normalizes to the development target.
 */
export default async function globalSetup(): Promise<void> {
  const databaseUrl = e2eDatabaseUrl();
  await runMigrations(databaseUrl);
  // Content seeding needs the bootstrap Lecturer profile for reviewed audio.
  bootstrapLecturer(databaseUrl);
  await seedE2eLearningFixtures(databaseUrl);
  const reset = await setProfileStatus(LECTURER_EMAIL, 'active');
  if (reset !== 1) {
    throw new Error('Synthetic Lecturer profile was not found after bootstrap');
  }
  const baseUrl =
    process.env.E2E_BASE_URL ??
    `http://127.0.0.1:${process.env.E2E_PORT ?? 3100}`;
  await seedBrowserFixtures(baseUrl);
  await seedDashboardResultsFixtures(databaseUrl, baseUrl);
}
