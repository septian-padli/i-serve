import { closeAuth } from '../../src/infrastructure/auth';
import {
  bootstrapFirstLecturer,
  LecturerBootstrapError,
} from '../../src/features/identity/lecturer-bootstrap';

/**
 * Restricted local first-Lecturer provisioning.
 *
 * Required environment:
 *   BOOTSTRAP_LECTURER_EMAIL
 *   BOOTSTRAP_LECTURER_PASSWORD
 *   BOOTSTRAP_LECTURER_NAME
 *
 * Run with `bun scripts/auth/bootstrap-lecturer.ts`. Credentials are read from
 * the environment only and are never printed or committed.
 */
async function main(): Promise<void> {
  const email = process.env.BOOTSTRAP_LECTURER_EMAIL;
  const password = process.env.BOOTSTRAP_LECTURER_PASSWORD;
  const name = process.env.BOOTSTRAP_LECTURER_NAME;

  if (!email || !password || !name) {
    throw new Error(
      'BOOTSTRAP_LECTURER_EMAIL, BOOTSTRAP_LECTURER_PASSWORD and BOOTSTRAP_LECTURER_NAME are required',
    );
  }

  try {
    const profile = await bootstrapFirstLecturer({ email, password, name });
    console.log(
      JSON.stringify({
        created: true,
        slug: profile.slug,
        role: profile.role,
        status: profile.status,
      }),
    );
  } finally {
    await closeAuth();
  }
}

main().catch((error: unknown) => {
  const code = error instanceof LecturerBootstrapError ? error.code : 'FAILED';
  console.error(JSON.stringify({ created: false, code }));
  process.exitCode = 1;
});
