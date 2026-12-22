import { acquireFileLock } from '../test-env/flock';
import { artifactGuardPath } from './build-freshness';

/**
 * Production start wrapper. Holds the shared artifact guard while the server
 * runs so a managed `bun run build` cannot rewrite `.next` underneath it.
 * Managed E2E already holds the guard and marks it with
 * `ISE_ARTIFACT_GUARD_HELD=1` to avoid taking it twice.
 */
const guardHeld = process.env.ISE_ARTIFACT_GUARD_HELD === '1';
const lock = guardHeld
  ? null
  : acquireFileLock(artifactGuardPath(process.cwd()));
const child = Bun.spawn({
  cmd: [
    'bun',
    '--bun',
    './node_modules/.bin/next',
    'start',
    ...process.argv.slice(2),
  ],
  cwd: process.cwd(),
  env: process.env,
  stdout: 'inherit',
  stderr: 'inherit',
  stdin: 'inherit',
});
const forward = (signal: 'SIGINT' | 'SIGTERM'): void => {
  if (child.exitCode === null) child.kill(signal);
};
process.on('SIGINT', () => forward('SIGINT'));
process.on('SIGTERM', () => forward('SIGTERM'));
try {
  process.exitCode = await child.exited;
} finally {
  lock?.release();
}
