import { createHash } from 'node:crypto';
import type { Job } from './types';
import {
  normalizeSelection,
  SelectionError,
  type ExcludedSelection,
} from './inventory';
import {
  MANIFEST_BY_FILE,
  type ExecutionCategory,
  type ManifestEntry,
} from '../auto-suite';

export const DEFAULT_MAX_WORKERS = 2;
export const MIN_MAX_WORKERS = 1;
export const MAX_MAX_WORKERS = 24;

const UNSAFE_PATH_METACHARACTERS = /[*?[\]{}()|^$+\\]/;
const LINE_SUFFIX_PATTERN = /:\d+(?::\d+)?$/;

export class PlanError extends Error {
  readonly exitCode = 2;
  constructor(message: string) {
    super(message);
    this.name = 'PlanError';
  }
}

export interface PlanOptions {
  maxWorkers?: number;
}

export interface PlanDetails {
  files: string[];
  entries: ManifestEntry[];
  jobs: Job[];
  excluded: ExcludedSelection[];
}

function shortHash(files: readonly string[]): string {
  return createHash('sha256')
    .update(files.join('\n'))
    .digest('hex')
    .slice(0, 12);
}

function jobId(backend: Job['backend'], files: readonly string[]): string {
  return `${backend}-${shortHash(files)}`;
}

function scopesForEntry(entry: ManifestEntry): string[] {
  const scopes: string[] = [];
  if (entry.garageRequired) scopes.push('host:docker');
  if (entry.artifactExclusive) scopes.push('artifact');
  if (entry.executionCategory === 'lifecycle_exclusive') {
    scopes.push('host:lifecycle');
  }
  return [...new Set(scopes)].sort();
}

function routeEntry(entry: ManifestEntry): Job {
  const files = [entry.file];
  if (entry.backend === 'fast') {
    return {
      id: jobId('fast', files),
      files,
      backend: 'fast',
      weight: 1,
      workers: 1,
      scopes: scopesForEntry(entry),
      needsSlot: false,
      garage: entry.garageRequired,
      realtime: entry.effectiveRealtime,
    };
  }
  if (entry.backend === 'e2e') {
    return {
      id: jobId('e2e', files),
      files,
      backend: 'e2e',
      weight: entry.effectiveRealtime ? 10 : 8,
      workers: 1,
      scopes: [...new Set([...scopesForEntry(entry), 'lane:e2e'])].sort(),
      needsSlot: true,
      garage: false,
      realtime: entry.effectiveRealtime,
    };
  }
  if (entry.backend === 'unsupported') {
    throw new PlanError(
      `unschedulable manifest entry cannot be planned: ${entry.file}`,
    );
  }
  const weight = entry.garageRequired ? 4 : 2;
  return {
    id: jobId(entry.backend, files),
    files,
    backend: entry.backend,
    weight,
    workers: 1,
    scopes: scopesForEntry(entry),
    needsSlot: true,
    garage: entry.garageRequired,
    realtime: entry.effectiveRealtime,
  };
}

function fastGroupJobs(
  entries: readonly ManifestEntry[],
  maxWorkers: number,
): Job[] {
  const files = entries.map((entry) => entry.file).sort();
  if (files.length === 0) return [];
  const groupCount = Math.min(maxWorkers, files.length);
  const groups: string[][] = [];
  const baseSize = Math.floor(files.length / groupCount);
  const remainder = files.length % groupCount;
  let index = 0;
  for (let group = 0; group < groupCount; group += 1) {
    const size = baseSize + (group < remainder ? 1 : 0);
    groups.push(files.slice(index, index + size));
    index += size;
  }
  return groups
    .filter((group) => group.length > 0)
    .map((group) => ({
      id: jobId('fast', group),
      files: group,
      backend: 'fast' as const,
      weight: 1,
      workers: 1,
      scopes: [],
      needsSlot: false,
      garage: false,
      realtime: false,
    }));
}

export function validateJobs(
  jobs: readonly Job[],
  selectedFiles: readonly string[],
  entries: ReadonlyMap<string, ManifestEntry> = MANIFEST_BY_FILE,
): void {
  const seenFiles = new Set<string>();
  const seenIds = new Set<string>();
  for (const job of jobs) {
    if (seenIds.has(job.id)) {
      throw new PlanError(`duplicate job id: ${job.id}`);
    }
    seenIds.add(job.id);
    if (job.files.length === 0) {
      throw new PlanError(`job ${job.id} has no files`);
    }
    if (job.workers !== 1) {
      throw new PlanError(`job ${job.id} must use exactly one leaf worker`);
    }
    if (!Number.isInteger(job.weight) || job.weight < 1 || job.weight > 24) {
      throw new PlanError(`job ${job.id} has invalid weight ${job.weight}`);
    }
    if (job.needsSlot !== (job.backend !== 'fast')) {
      throw new PlanError(
        `job ${job.id} has inconsistent slot requirement for backend ${job.backend}`,
      );
    }
    if (new Set(job.scopes).size !== job.scopes.length) {
      throw new PlanError(`job ${job.id} has duplicate scopes`);
    }
    for (const scope of job.scopes) {
      if (
        typeof scope !== 'string' ||
        scope.trim() === '' ||
        /\s/.test(scope)
      ) {
        throw new PlanError(`job ${job.id} has invalid scope ${String(scope)}`);
      }
      if (scope === 'none') {
        throw new PlanError(
          `job ${job.id} must not use shared scope "none"; slot and resource scopes must stay disjoint`,
        );
      }
    }
    if (job.backend === 'e2e') {
      for (const file of job.files) {
        if (!file.startsWith('e2e/') || !file.endsWith('.spec.ts')) {
          throw new PlanError(
            `E2E job ${job.id} contains non-E2E file ${file}`,
          );
        }
      }
    }
    const resolvedEntries = job.files
      .map((file) => entries.get(file))
      .filter((entry): entry is ManifestEntry => entry !== undefined);
    const lifecycleEntries = resolvedEntries.filter(
      (entry) => entry.executionCategory === 'lifecycle_exclusive',
    );
    if (job.scopes.includes('host:lifecycle') || lifecycleEntries.length > 0) {
      if (job.files.length !== 1) {
        throw new PlanError(
          `lifecycle job ${job.id} must be a standalone single-file worker`,
        );
      }
      if (
        lifecycleEntries.length > 0 &&
        !job.scopes.includes('host:lifecycle')
      ) {
        throw new PlanError(
          `lifecycle job ${job.id} must declare host:lifecycle scope`,
        );
      }
    }
    if (job.files.length > 1 && job.backend === 'fast') {
      for (const file of job.files) {
        const entry = entries.get(file);
        if (
          !entry ||
          entry.backend !== 'fast' ||
          entry.parallelSafety !== 'proven_safe' ||
          !entry.groupable
        ) {
          throw new PlanError(
            `fast batch ${job.id} contains non-groupable file ${file}`,
          );
        }
      }
    } else if (job.files.length > 1 && job.backend !== 'e2e') {
      throw new PlanError(
        `job ${job.id} must not group non-fast files across one invocation`,
      );
    }
    for (const file of job.files) {
      if (
        file.startsWith('-') ||
        file.startsWith('/') ||
        file.split('/').includes('..') ||
        UNSAFE_PATH_METACHARACTERS.test(file) ||
        LINE_SUFFIX_PATTERN.test(file)
      ) {
        throw new PlanError(
          `job ${job.id} contains unsafe selector path: ${file}`,
        );
      }
      if (seenFiles.has(file)) {
        throw new PlanError(`file selected more than once: ${file}`);
      }
      seenFiles.add(file);
    }
  }
  for (const file of selectedFiles) {
    if (!seenFiles.has(file)) {
      throw new PlanError(`selected file is missing from the plan: ${file}`);
    }
  }
  for (const file of seenFiles) {
    if (!selectedFiles.includes(file)) {
      throw new PlanError(`planned file was not selected: ${file}`);
    }
  }
}

export function planDetailed(
  paths: readonly string[],
  options: PlanOptions = {},
): PlanDetails {
  const maxWorkers = options.maxWorkers ?? DEFAULT_MAX_WORKERS;
  if (
    !Number.isInteger(maxWorkers) ||
    maxWorkers < MIN_MAX_WORKERS ||
    maxWorkers > MAX_MAX_WORKERS
  ) {
    throw new PlanError(
      `maxWorkers must be an integer in ${MIN_MAX_WORKERS}..${MAX_MAX_WORKERS}; got ${String(options.maxWorkers)}`,
    );
  }
  const selection = normalizeSelection(paths);
  const entries: ManifestEntry[] = [];
  for (const file of selection.files) {
    const entry = MANIFEST_BY_FILE.get(file);
    if (!entry) {
      throw new SelectionError(
        'unknown-classification',
        `unclassified test file: ${file}`,
      );
    }
    entries.push(entry);
  }
  const fastGroupable = entries.filter(
    (entry) =>
      entry.backend === 'fast' &&
      entry.parallelSafety === 'proven_safe' &&
      entry.groupable &&
      entry.executionCategory !== 'lifecycle_exclusive',
  );
  const fastSingle = entries.filter(
    (entry) => entry.backend === 'fast' && !fastGroupable.includes(entry),
  );
  const e2eEntries = entries.filter((entry) => entry.backend === 'e2e');
  const suiteEntries = entries.filter(
    (entry) => entry.backend === 'unit' || entry.backend === 'integration',
  );
  const jobs: Job[] = [];
  jobs.push(...fastGroupJobs(fastGroupable, maxWorkers));
  for (const entry of fastSingle.sort((a, b) => a.file.localeCompare(b.file))) {
    jobs.push(routeEntry(entry));
  }
  for (const entry of suiteEntries.sort((a, b) =>
    a.file.localeCompare(b.file),
  )) {
    jobs.push(routeEntry(entry));
  }
  if (e2eEntries.length > 0) {
    const files = e2eEntries.map((entry) => entry.file).sort();
    const realtime = e2eEntries.some((entry) => entry.effectiveRealtime);
    jobs.push({
      id: jobId('e2e', files),
      files,
      backend: 'e2e',
      weight: realtime ? 10 : 8,
      workers: 1,
      scopes: ['artifact', 'lane:e2e'],
      needsSlot: true,
      garage: false,
      realtime,
    });
  }
  jobs.sort((a, b) => {
    const first = a.files[0] ?? '';
    const second = b.files[0] ?? '';
    return first.localeCompare(second) || a.id.localeCompare(b.id);
  });
  validateJobs(jobs, selection.files);
  return {
    files: selection.files,
    entries: entries.sort((a, b) => a.file.localeCompare(b.file)),
    jobs,
    excluded: selection.excluded,
  };
}

/** Fixed interface: pure planning for explicit paths; no side effects. */
export function plan(paths: string[]): Job[] {
  return planDetailed(paths).jobs;
}

export function formatPlanOutput(details: PlanDetails): string {
  const payload = {
    mode: 'plan',
    files: details.files,
    jobs: details.jobs.map((job) => {
      const entries = job.files
        .map((file) => MANIFEST_BY_FILE.get(file))
        .filter((entry): entry is ManifestEntry => entry !== undefined);
      const executionCategory: ExecutionCategory | 'mixed' =
        new Set(entries.map((entry) => entry.executionCategory)).size === 1
          ? (entries[0]?.executionCategory ?? 'unknown')
          : 'mixed';
      return {
        id: job.id,
        backend: job.backend,
        files: job.files,
        weight: job.weight,
        workers: job.workers,
        needsSlot: job.needsSlot,
        garage: job.garage,
        realtime: job.realtime,
        scopes: job.scopes,
        executionCategory,
        parallelSafety:
          new Set(entries.map((entry) => entry.parallelSafety)).size === 1
            ? (entries[0]?.parallelSafety ?? 'unknown')
            : 'mixed',
        requirements: {
          database: entries.some((entry) => entry.databaseRequired),
          databaseExclusive: entries.some(
            (entry) => entry.databaseExclusive === true,
          ),
          garage: job.garage,
          realtime: job.realtime,
          application: entries.some((entry) => entry.applicationRequired),
          artifact: entries.some((entry) => entry.artifactExclusive),
        },
        fixtureProfiles: [
          ...new Set(entries.map((entry) => entry.fixtureProfile)),
        ].sort(),
      };
    }),
    excluded: details.excluded,
    blockers: details.excluded.map((item) => ({
      file: item.file,
      reason: item.reason,
      safeCommand: item.safeCommand,
    })),
    conflicts: [],
  };
  return JSON.stringify(payload, null, 2);
}
