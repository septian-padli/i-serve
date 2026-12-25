import { afterEach, describe, expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acquireFileLock } from '../../scripts/test-env/flock';
import {
  artifactGuardPath,
  assertBuildInputsStable,
  computeBuildFingerprint,
  createBuildManifest,
  inspectBuildFreshness,
  manifestPath,
  readBuildManifest,
  writeBuildManifest,
} from '../../scripts/test/build-freshness';

const roots: string[] = [];

function fixture(): { root: string; stateRoot: string } {
  const root = mkdtempSync(join(tmpdir(), 'iserve-build-freshness-'));
  const stateRoot = mkdtempSync(join(tmpdir(), 'iserve-build-state-'));
  roots.push(root, stateRoot);
  mkdirSync(join(root, 'src', 'app'), { recursive: true });
  mkdirSync(join(root, 'public'), { recursive: true });
  mkdirSync(join(root, '.next', 'static', 'chunks'), { recursive: true });
  mkdirSync(join(root, '.next', 'server', 'app'), { recursive: true });
  mkdirSync(join(root, '.next', 'server', 'chunks'), { recursive: true });
  writeFileSync(
    join(root, '.next', 'server', 'chunks', 'runtime.js'),
    'module.exports = 1;\n',
  );
  writeFileSync(
    join(root, '.next', 'static', 'chunks', 'chunk.js'),
    'export {};\n',
  );
  writeFileSync(
    join(root, '.next', 'server', 'app', 'page.js'),
    'module.exports = {};\n',
  );
  writeFileSync(join(root, 'package.json'), '{"name":"fixture"}\n');
  writeFileSync(join(root, 'bun.lock'), 'lock-v1\n');
  writeFileSync(join(root, 'tsconfig.json'), '{}\n');
  writeFileSync(join(root, 'next.config.ts'), 'export default {};\n');
  writeFileSync(join(root, 'src', 'app', 'page.tsx'), 'export default 1;\n');
  writeFileSync(join(root, 'public', 'asset.txt'), 'asset-v1\n');
  writeFileSync(join(root, '.next', 'BUILD_ID'), 'build-1\n');
  writeFileSync(join(root, '.next', 'build-manifest.json'), '{"a":1}\n');
  writeFileSync(join(root, '.next', 'routes-manifest.json'), '{"b":2}\n');
  return { root, stateRoot };
}

function publish(root: string, env: Record<string, string | undefined> = {}) {
  const fingerprint = computeBuildFingerprint(root, env);
  const manifest = createBuildManifest(root, fingerprint);
  writeBuildManifest(root, manifest);
  return manifest;
}

afterEach(() => {
  while (roots.length > 0) {
    rmSync(roots.pop()!, { recursive: true, force: true });
  }
});

describe('content-based build freshness', () => {
  test('keeps the key stable for unchanged source and ignores docs/tests', () => {
    const { root } = fixture();
    const baseline = computeBuildFingerprint(root, {});
    writeFileSync(join(root, 'README.md'), 'docs\n');
    writeFileSync(join(root, 'src', 'app', 'page.test.tsx'), 'test\n');
    writeFileSync(join(root, 'src', 'app', 'page.spec.ts'), 'test\n');
    mkdirSync(join(root, 'docs'), { recursive: true });
    writeFileSync(join(root, 'docs', 'notes.md'), 'notes\n');
    const after = computeBuildFingerprint(root, {});
    expect(after.buildKey).toBe(baseline.buildKey);
  });

  test('invalidates on edited, untracked, deleted, renamed and lockfile inputs', () => {
    const { root } = fixture();
    let previous = computeBuildFingerprint(root, {});
    writeFileSync(join(root, 'src', 'app', 'page.tsx'), 'export default 2;\n');
    let next = computeBuildFingerprint(root, {});
    expect(next.buildKey).not.toBe(previous.buildKey);
    const editedKey = next.buildKey;
    previous = next;
    writeFileSync(
      join(root, 'src', 'app', 'extra.ts'),
      'export const x = 1;\n',
    );
    next = computeBuildFingerprint(root, {});
    expect(next.buildKey).not.toBe(previous.buildKey);
    previous = next;
    rmSync(join(root, 'src', 'app', 'extra.ts'));
    next = computeBuildFingerprint(root, {});
    expect(next.buildKey).toBe(editedKey);
    previous = next;
    writeFileSync(
      join(root, 'src', 'app', 'renamed.ts'),
      'export const x = 1;\n',
    );
    next = computeBuildFingerprint(root, {});
    expect(next.buildKey).not.toBe(previous.buildKey);
    previous = next;
    writeFileSync(join(root, 'bun.lock'), 'lock-v2\n');
    next = computeBuildFingerprint(root, {});
    expect(next.buildKey).not.toBe(previous.buildKey);
  });

  test('matches Next environment precedence and dotenv expansion', () => {
    const { root } = fixture();
    writeFileSync(join(root, '.env'), 'NEXT_PUBLIC_BASE=base\n');
    writeFileSync(
      join(root, '.env.production'),
      'NEXT_PUBLIC_BASE=production\n',
    );
    writeFileSync(
      join(root, '.env.local'),
      'NEXT_PUBLIC_BASE=local\nNEXT_PUBLIC_EXPANDED=${NEXT_PUBLIC_BASE}-suffix\n',
    );
    const localKey = computeBuildFingerprint(root, {}).buildKey;
    writeFileSync(
      join(root, '.env.local'),
      'NEXT_PUBLIC_BASE=local-two\nNEXT_PUBLIC_EXPANDED=${NEXT_PUBLIC_BASE}-suffix\n',
    );
    const changedKey = computeBuildFingerprint(root, {}).buildKey;
    expect(changedKey).not.toBe(localKey);
    writeFileSync(join(root, '.env.production'), 'NEXT_PUBLIC_BASE=prod-two\n');
    expect(computeBuildFingerprint(root, {}).buildKey).toBe(changedKey);
  });

  test('keeps env loader baseline isolated across calls and uses production mode', () => {
    const { root } = fixture();
    writeFileSync(join(root, '.env.local'), 'NEXT_PUBLIC_X=${BASE}\n');
    const first = computeBuildFingerprint(root, { BASE: 'alpha' }).buildKey;
    const second = computeBuildFingerprint(root, { BASE: 'beta' }).buildKey;
    expect(second).not.toBe(first);
    writeFileSync(join(root, '.env.development'), 'NEXT_PUBLIC_DEV_ONLY=yes\n');
    const production = computeBuildFingerprint(root, { BASE: 'beta' });
    const development = computeBuildFingerprint(root, {
      BASE: 'beta',
      NODE_ENV: 'development',
    });
    expect(development.buildKey).toBe(production.buildKey);
  });

  test('separates build-affecting from runtime environment', () => {
    const { root } = fixture();
    const baseline = computeBuildFingerprint(root, {
      DATABASE_URL: 'postgres://one',
      NEXT_PUBLIC_LABEL: 'one',
    });
    const runtimeChanged = computeBuildFingerprint(root, {
      DATABASE_URL: 'postgres://two',
      NEXT_PUBLIC_LABEL: 'one',
    });
    const publicChanged = computeBuildFingerprint(root, {
      DATABASE_URL: 'postgres://one',
      NEXT_PUBLIC_LABEL: 'two',
    });
    expect(runtimeChanged.buildKey).toBe(baseline.buildKey);
    expect(publicChanged.buildKey).not.toBe(baseline.buildKey);
    writeFileSync(join(root, '.env.local'), 'NEXT_PUBLIC_THEME=dark\n');
    const envFileChanged = computeBuildFingerprint(root, {
      DATABASE_URL: 'postgres://one',
      NEXT_PUBLIC_LABEL: 'one',
    });
    expect(envFileChanged.buildKey).not.toBe(baseline.buildKey);
  });

  test('records public assets separately without forcing a rebuild key', () => {
    const { root } = fixture();
    const baseline = computeBuildFingerprint(root, {});
    writeFileSync(join(root, 'public', 'asset.txt'), 'asset-v2\n');
    const after = computeBuildFingerprint(root, {});
    expect(after.buildKey).toBe(baseline.buildKey);
    expect(after.runtimeAssetsHash).not.toBe(baseline.runtimeAssetsHash);
  });

  test('refuses input mutation during a build', () => {
    const { root } = fixture();
    const before = computeBuildFingerprint(root, {});
    writeFileSync(join(root, 'src', 'app', 'page.tsx'), 'export default 3;\n');
    const after = computeBuildFingerprint(root, {});
    expect(() => assertBuildInputsStable(before, after)).toThrow(
      /Build inputs changed during production build/,
    );
  });
});

describe('build manifest publication and integrity', () => {
  test('persists a verified manifest and leaves no temporary file', () => {
    const { root } = fixture();
    const manifest = publish(root);
    const loaded = readBuildManifest(root);
    expect(loaded.buildKey).toBe(manifest.buildKey);
    expect(loaded.buildId).toBe('build-1');
    expect(existsSync(`${manifestPath(root)}.tmp`)).toBe(false);
    expect(inspectBuildFreshness(root, {}).ok).toBe(true);
  });

  test('fails closed on missing, malformed and corrupted manifests/artifacts', () => {
    const { root } = fixture();
    expect(inspectBuildFreshness(root, {}).ok).toBe(false);
    publish(root);
    const path = manifestPath(root);
    writeFileSync(path, '{bad json');
    expect(inspectBuildFreshness(root, {}).ok).toBe(false);
    writeFileSync(path, JSON.stringify({ schemaVersion: 1 }));
    expect(inspectBuildFreshness(root, {}).ok).toBe(false);
    publish(root);
    writeFileSync(join(root, '.next', 'build-manifest.json'), '{"a":2}\n');
    const tampered = inspectBuildFreshness(root, {});
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) expect(tampered.reason).toMatch(/modified|integrity/);
  });

  test('detects chunk corruption and missing static/server files on reuse', () => {
    const { root } = fixture();
    publish(root);
    writeFileSync(
      join(root, '.next', 'static', 'chunks', 'chunk.js'),
      'x();\n',
    );
    const changed = inspectBuildFreshness(root, {});
    expect(changed.ok).toBe(false);
    if (!changed.ok) expect(changed.reason).toMatch(/inventory changed/);
    publish(root);
    rmSync(join(root, '.next', 'server', 'app', 'page.js'));
    const missing = inspectBuildFreshness(root, {});
    expect(missing.ok).toBe(false);
    if (!missing.ok)
      expect(missing.reason).toMatch(/missing|inventory changed/);
    publish(root);
    writeFileSync(
      join(root, '.next', 'server', 'chunks', 'runtime.js'),
      'module.exports = 2;\n',
    );
    const serverChunkCorrupt = inspectBuildFreshness(root, {});
    expect(serverChunkCorrupt.ok).toBe(false);
    if (!serverChunkCorrupt.ok) {
      expect(serverChunkCorrupt.reason).toMatch(/inventory changed/);
    }
    publish(root);
    rmSync(join(root, '.next', 'server', 'chunks', 'runtime.js'));
    const serverChunkMissing = inspectBuildFreshness(root, {});
    expect(serverChunkMissing.ok).toBe(false);
    if (!serverChunkMissing.ok) {
      expect(serverChunkMissing.reason).toMatch(/missing|inventory changed/);
    }
  });

  test('rejects a manifest copied from another worktree root', () => {
    const first = fixture();
    const second = fixture();
    const manifest = publish(first.root);
    writeBuildManifest(second.root, { ...manifest, root: first.root });
    const result = inspectBuildFreshness(second.root, {});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/different worktree root/);
  });

  test('prevents concurrent build/serve lock holders', () => {
    const { root, stateRoot } = fixture();
    const guard = artifactGuardPath(root, stateRoot);
    const held = acquireFileLock(guard);
    try {
      expect(() => acquireFileLock(guard, { timeoutMs: 20 })).toThrow(
        /Timed out/,
      );
    } finally {
      held.release();
    }
    const reacquired = acquireFileLock(guard, { timeoutMs: 100 });
    reacquired.release();
  });
});
