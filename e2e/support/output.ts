import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Per-run E2E artifact root; managed runs set an isolated directory. */
export function e2eOutputDir(): string {
  const configured = process.env.E2E_OUTPUT_DIR?.trim();
  return resolve(configured || join(process.cwd(), 'test-results'));
}

export function e2eOutputPath(name: string): string {
  return join(e2eOutputDir(), name);
}

export function ensureE2eOutputDir(): string {
  const directory = e2eOutputDir();
  mkdirSync(directory, { recursive: true });
  return directory;
}
