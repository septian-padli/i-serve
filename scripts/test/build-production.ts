import { withFileLock } from '../test-env/flock';
import {
  artifactGuardPath,
  assertBuildInputsStable,
  computeBuildFingerprint,
  createBuildManifest,
  removeBuildManifest,
  writeBuildManifest,
} from './build-freshness';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function run(
  command: string[],
  label: string,
  extraEnv: Record<string, string> = {},
): number {
  const result = Bun.spawnSync(command, {
    cwd: process.cwd(),
    env: { ...process.env, ...extraEnv },
    stdout: 'inherit',
    stderr: 'inherit',
    stdin: 'inherit',
  });
  if (result.exitCode !== 0) {
    console.error(`${label} failed with exit ${result.exitCode}`);
  }
  return result.exitCode;
}

/**
 * Production build wrapper: serializes build/serve use of the canonical `.next`
 * directory, computes the content key before and after the build, refuses to
 * publish an artifact whose inputs changed mid-build, and verifies the bundle
 * boundaries before leaving a reusable manifest behind.
 */
export function main(): number {
  const root = process.cwd();
  const guardPath = artifactGuardPath(root);
  return withFileLock(guardPath, () => {
    const before = computeBuildFingerprint(root);
    // Never leave a prior manifest claiming freshness while `.next` is being
    // rewritten or after the build fails/interrupts.
    removeBuildManifest(root);
    console.log(
      `production build inputs: ${before.buildKey.slice(0, 12)} (${before.sourceFileCount} source files)`,
    );
    const buildStarted = Date.now();
    const exitCode = run(['bun', '--bun', 'next', 'build'], 'next build');
    if (exitCode !== 0) {
      removeBuildManifest(root);
      return exitCode;
    }
    let after: ReturnType<typeof computeBuildFingerprint>;
    try {
      after = computeBuildFingerprint(root);
      assertBuildInputsStable(before, after);
    } catch (error) {
      removeBuildManifest(root);
      console.error(
        `${errorMessage(error)}. Re-run \`bun run build\` with a stable working tree.`,
      );
      return 1;
    }
    const manifest = createBuildManifest(root, after);
    writeBuildManifest(root, manifest);
    const verifyCode = run(
      ['bun', 'scripts/test/verify-artifacts.ts'],
      'artifact verification',
      { ISE_ARTIFACT_GUARD_HELD: '1' },
    );
    if (verifyCode !== 0) {
      removeBuildManifest(root);
      return verifyCode;
    }
    console.log(
      `production build published: key ${manifest.buildKey.slice(0, 12)}, BUILD_ID ${manifest.buildId}, ${Date.now() - buildStarted}ms`,
    );
    return 0;
  });
}

if (import.meta.main) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(`production build failed: ${errorMessage(error)}`);
    process.exitCode = 1;
  }
}
