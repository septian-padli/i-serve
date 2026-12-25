import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..', '..');
const dockerfile = readFileSync(join(root, 'Dockerfile'), 'utf8');
const dockerignore = readFileSync(join(root, '.dockerignore'), 'utf8');
const gitignore = readFileSync(join(root, '.gitignore'), 'utf8');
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
  'scripts/runtime/ai-deployment-preflight.ts',
  'scripts/storage/backup-object.ts',
  'scripts/storage/backup-garage-assets.ts',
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

  test('excludes downloaded nested TTS WAVs from both Docker context and Git', () => {
    const rule = 'public/assets/audio/tts/questions/*/*/*.wav';
    expect(dockerignore.split(/\r?\n/)).toContain(rule);
    expect(gitignore.split(/\r?\n/)).toContain(rule);
  });

  test('keep required app assets and deployed scripts in the build context', () => {
    const ignored = dockerignore.split(/\r?\n/);
    expect(ignored).not.toContain('public');
    expect(ignored).not.toContain('src');
    expect(ignored).not.toContain('scripts');
    expect(ignored).not.toContain('drizzle');
    for (const path of ['public', 'src', 'drizzle', 'scripts', 'tests']) {
      expect(dockerfile).toContain(`COPY ${path} ./${path}`);
    }
    expect(checker).toContain('/app/scripts/storage/purge-staging-bucket.ts');
  });

  test('final-image checker must reject downloaded audio shipped in the release', () => {
    expect(checker).toContain('/app/public');
    // Static proof that the checker inspects the audio directory, fails on any
    // WAV found there, and propagates that failure through the missing flag.
    // The branch's runtime behavior still needs a Docker image to verify.
    expect(checker).toMatch(
      /if test -d \/app\/public\/assets\/audio\/tts\/questions && find \/app\/public\/assets\/audio\/tts\/questions -type f -name "\*\.wav" \| grep -q \.; then[\s\S]*?printf "Final image exposes local fixture or downloaded question audio\\n" >&2\s*missing=1\s*fi/,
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

  test('includes guarded package start wrapper dependencies in runner', () => {
    const copies = runnerCopies();
    expect(copies).toContain('scripts/runtime');
    expect(copies).toContain('scripts/test');
    expect(copies).toContain('scripts/test-env');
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
    expect(checker).toContain(
      '/app/scripts/runtime/ai-deployment-preflight.ts',
    );
    expect(checker).toContain('/app/src/worker/heartbeat.ts');
    expect(checker).toContain('/app/scripts/storage/backup-object.ts');
    expect(checker).toContain('/app/scripts/storage/backup-garage-assets.ts');
    expect(checker).toContain('.Config.User');
  });

  test('fails closed when one required path is absent', () => {
    // A checker that inspects the image without failing on a missing path
    // would let an incomplete digest reach the VPS.
    expect(checker).toMatch(/missing=1[\s\S]*exit "\$missing"/);
    expect(checker).toContain('test -r "$path"');
  });
});
