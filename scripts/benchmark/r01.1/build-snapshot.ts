import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import {
  baseUrlFor,
  serverEnvironment,
  worktreeFor,
  type R011Label,
} from './lib';

const label = process.argv[2] as R011Label | undefined;
if (label !== 'before' && label !== 'after') {
  throw new Error('Usage: build-snapshot.ts <before|after>');
}
const worktree = worktreeFor(label);
const env = serverEnvironment(label, baseUrlFor());
const result = spawnSync('bun', ['run', 'build'], {
  cwd: worktree,
  env: { ...process.env, ...env },
  stdio: 'inherit',
});
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}
const buildId = path.join(worktree, '.next', 'BUILD_ID');
if (!existsSync(buildId)) {
  throw new Error('Build completed without .next/BUILD_ID');
}
console.log(`Build complete for ${label}: ${worktree}`);
