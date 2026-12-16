import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..', '..');
const dockerfile = readFileSync(join(root, 'Dockerfile'), 'utf8');
const dockerignore = readFileSync(join(root, '.dockerignore'), 'utf8');
const checker = readFileSync(
  join(root, 'scripts/verification/verify-docker-image.sh'),
  'utf8',
);

/** Relative paths of files the deployed staging reset and rollout execute. */
const DEPLOYED_SCRIPTS = [
  'scripts/database/migrate.ts',
  'scripts/database/reset.ts',
  'scripts/database/seed.ts',
  'scripts/database/seed-accounts.ts',
  'scripts/database/seed-banners.ts',
  'scripts/storage/purge-staging-bucket.ts',
] as const;

function runnerCopies(): string[] {
  const runner = dockerfile.split(/^FROM .* AS runner$/m)[1] ?? '';
  return [...runner.matchAll(/^COPY .*?\/app\/(\S+) .*?\/\S+/gm)].map(
    (match) => match[1],
  );
}

describe('Docker runner packaging', () => {
  test('excludes the owner-supplied local dummy audio from release build context', () => {
    expect(dockerignore.split(/\r?\n/)).toContain(
      'public/assets/audio/tts/questions/dummy-audio.wav',
    );
  });

  test('copies every deployed script into the runner stage', () => {
    const copies = runnerCopies();
    for (const script of DEPLOYED_SCRIPTS) {
      const dir = script.slice(0, script.lastIndexOf('/'));
      expect(
        copies.some((copy) => copy === script || copy === dir),
        `Dockerfile runner must copy ${script}`,
      ).toBe(true);
    }
  });

  test('does not weaken the builder, runtime or cache invariants', () => {
    expect(dockerfile).toContain('COPY tests ./tests');
    expect(dockerfile).toContain('bun install --frozen-lockfile --production');
    expect(dockerfile).toContain('RUN bun run build && rm -rf .next/cache');
    expect(dockerfile).toContain('USER bun');
  });
});

describe('final-image checker', () => {
  test('requires the storage purge script and every other deployed artifact', () => {
    for (const script of DEPLOYED_SCRIPTS) {
      expect(checker).toContain(`/app/${script}`);
    }
    expect(checker).toContain('/app/scripts/runtime/start-realtime.ts');
    expect(checker).toContain('/app/scripts/runtime/start-worker.ts');
    expect(checker).toContain('.Config.User');
  });

  test('fails closed when one required path is absent', () => {
    // A checker that inspects the image without failing on a missing path
    // would let an incomplete digest reach the VPS.
    expect(checker).toMatch(/missing=1[\s\S]*exit "\$missing"/);
    expect(checker).toContain('test -r "$path"');
  });
});
