import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import {
  R04_EVIDENCE_DEFAULT,
  R04_MAIN_ROOT,
  R04_REF_AFTER,
  R04_REF_BEFORE,
  worktreeFor,
  writeJson,
  type R04Label,
} from './lib';

function git(cwd: string, args: string[]): string {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
  }
  return result.stdout.trim();
}

function sha256(buffer: Uint8Array | string): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function scriptHashes(subdir: string): Record<string, string> {
  const dir = path.join(R04_MAIN_ROOT, 'scripts', 'benchmark', subdir);
  const hashes: Record<string, string> = {};
  for (const entry of readdirSync(dir).sort()) {
    if (!entry.endsWith('.ts') && !entry.endsWith('.md')) continue;
    hashes[`${subdir}/${entry}`] = sha256(readFileSync(path.join(dir, entry)));
  }
  return hashes;
}
type HistoricalManifest = {
  files: Record<string, string>;
};
function verifyHistoricalHashes(): {
  checked: number;
  mismatches: string[];
  missing: string[];
} {
  const manifestPath = path.join(
    R04_EVIDENCE_DEFAULT,
    'historical-integrity.json',
  );
  if (!existsSync(manifestPath)) {
    return { checked: 0, mismatches: [], missing: [manifestPath] };
  }
  const manifest = JSON.parse(
    readFileSync(manifestPath, 'utf8'),
  ) as HistoricalManifest;
  const mismatches: string[] = [];
  const missing: string[] = [];
  for (const [file, expected] of Object.entries(manifest.files)) {
    const absolute = path.join(R04_MAIN_ROOT, file);
    if (!existsSync(absolute)) {
      missing.push(file);
      continue;
    }
    if (sha256(readFileSync(absolute)) !== expected) mismatches.push(file);
  }
  return { checked: Object.keys(manifest.files).length, mismatches, missing };
}

const snapshots: Record<string, unknown> = {};
for (const label of ['before', 'after'] as R04Label[]) {
  const dir = worktreeFor(label);
  const ref = label === 'before' ? R04_REF_BEFORE : R04_REF_AFTER;
  snapshots[label] = {
    ref,
    head: git(dir, ['rev-parse', 'HEAD']),
    trackedStatus: git(dir, ['status', '--porcelain']),
    trackedDiffAgainstRef: git(dir, ['diff', '--name-only', ref]),
    lockfileSha256: sha256(readFileSync(path.join(dir, 'bun.lock'))),
    packageJsonSha256: sha256(readFileSync(path.join(dir, 'package.json'))),
    buildId: existsSync(path.join(dir, '.next', 'BUILD_ID'))
      ? readFileSync(path.join(dir, '.next', 'BUILD_ID'), 'utf8').trim()
      : null,
    note: 'Next build regenerates the tracked next-env.d.ts type reference; it was restored to the commit version before this integrity check. Built .next artifacts remain.',
  };
}

const main = {
  branch: git(R04_MAIN_ROOT, ['branch', '--show-current']),
  head: git(R04_MAIN_ROOT, ['rev-parse', 'HEAD']),
  trackedDiffAgainstAfterRef: git(R04_MAIN_ROOT, [
    'diff',
    '--name-only',
    R04_REF_AFTER,
  ]),
  trackedDiffAgainstBeforeRefStat: git(R04_MAIN_ROOT, [
    'diff',
    '--stat',
    R04_REF_BEFORE,
    R04_REF_AFTER,
    '--',
    'src',
    'package.json',
    'bun.lock',
  ]),
  statusPorcelain: git(R04_MAIN_ROOT, ['status', '--porcelain']),
  allowedUntrackedPrefixes: [
    'docs/chore/caching-refinement/',
    'scripts/benchmark/r04/',
  ],
};
const historical = verifyHistoricalHashes();
const report = {
  generatedAt: new Date().toISOString(),
  snapshots,
  main,
  harnessScriptHashes: {
    ...scriptHashes('r0'),
    ...scriptHashes('r01'),
    ...scriptHashes('r01.1'),
    ...scriptHashes('r04'),
  },
  historical,
  verdict:
    historical.mismatches.length === 0 &&
    historical.missing.length === 0 &&
    historical.checked > 0 &&
    (snapshots.before as { trackedStatus: string }).trackedStatus === '' &&
    (snapshots.after as { trackedStatus: string }).trackedStatus === '' &&
    (snapshots.before as { trackedDiffAgainstRef: string })
      .trackedDiffAgainstRef === '' &&
    (snapshots.after as { trackedDiffAgainstRef: string })
      .trackedDiffAgainstRef === ''
      ? 'application source and pinned dependency files unchanged in both snapshots'
      : 'INVESTIGATE TRACKED DIFF',
};
writeJson(path.join(R04_EVIDENCE_DEFAULT, 'source-integrity.json'), report);
console.log(
  JSON.stringify({ verdict: report.verdict, snapshots, main }, null, 2),
);
