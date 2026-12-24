/**
 * Ownership contract between the suite runner and the SMTP preload.
 *
 * The runner owns one loopback SMTP stub per suite run and passes its endpoint
 * to child processes. The marker below tells a child preload that the endpoint
 * is runner-owned, so the child must reuse it instead of starting a second
 * stub. A child never trusts SMTP_HOST/SMTP_PORT without a valid marker.
 */
export const SMTP_OWNERSHIP_ENV_KEY = 'ISERVE_TEST_SMTP_OWNER';

const MARKER_VERSION = 'v1';
const MARKER_KEYS = ['host', 'port', 'pid'] as const;

export interface SmtpEndpoint {
  host: string;
  port: number;
}

export interface SmtpOwnershipMarker extends SmtpEndpoint {
  ownerPid: number;
}

export type SmtpOwnershipMetadata = Record<string, string | undefined>;

export type SmtpPreloadDecision =
  | { kind: 'reuse-parent'; endpoint: SmtpEndpoint; ownerPid: number }
  | { kind: 'start-local'; reason: string };

export interface SmtpProcessContext {
  parentPid: number;
  ancestorPids?: readonly number[];
}

const MAX_ANCESTOR_DEPTH = 8;

const LOOPBACK_HOSTS: Record<string, true> = {
  '127.0.0.1': true,
  '::1': true,
  localhost: true,
};

/** True only for hosts that cannot leave the local machine. */
export function isLoopbackSmtpHost(host: string): boolean {
  return LOOPBACK_HOSTS[host.trim().toLowerCase()] === true;
}

function parsePort(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!/^[0-9]+$/.test(trimmed)) return undefined;
  const port = Number(trimmed);
  return Number.isInteger(port) && port >= 1 && port <= 65535
    ? port
    : undefined;
}

function parsePid(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!/^[1-9][0-9]*$/.test(trimmed)) return undefined;
  const pid = Number(trimmed);
  return Number.isSafeInteger(pid) ? pid : undefined;
}

/**
 * Serialize runner ownership. The endpoint is bound into the marker so a
 * child can cross-check it against the SMTP environment it receives.
 */
export function createSmtpOwnershipMarker(
  endpoint: SmtpEndpoint & { ownerPid: number },
): string {
  const host = endpoint.host.trim().toLowerCase();
  if (!isLoopbackSmtpHost(host)) {
    throw new Error('SMTP ownership marker host must be loopback');
  }
  const port = parsePort(String(endpoint.port));
  if (port === undefined) {
    throw new Error('SMTP ownership marker port must be 1-65535');
  }
  const pid = parsePid(String(endpoint.ownerPid));
  if (pid === undefined) {
    throw new Error('SMTP ownership marker pid must be a positive integer');
  }
  return `${MARKER_VERSION};host=${host};port=${port};pid=${pid}`;
}

/**
 * Parse the marker strictly. Unknown keys, duplicate keys, missing fields, a
 * wrong version, or non-numeric values all yield undefined.
 */
export function parseSmtpOwnershipMarker(
  raw: string | undefined,
): SmtpOwnershipMarker | undefined {
  if (raw === undefined) return undefined;
  const parts = raw.split(';');
  if (parts[0] !== MARKER_VERSION) return undefined;
  const fields: Record<string, string> = {};
  let fieldCount = 0;
  for (const part of parts.slice(1)) {
    const separator = part.indexOf('=');
    if (separator <= 0) return undefined;
    const key = part.slice(0, separator);
    const value = part.slice(separator + 1);
    if (!(MARKER_KEYS as readonly string[]).includes(key)) return undefined;
    if (fields[key] !== undefined) return undefined;
    if (value === '') return undefined;
    fields[key] = value;
    fieldCount += 1;
  }
  if (fieldCount !== MARKER_KEYS.length) return undefined;
  const host = fields.host.trim().toLowerCase();
  const port = parsePort(fields.port);
  const ownerPid = parsePid(fields.pid);
  if (!isLoopbackSmtpHost(host) || port === undefined || ownerPid === undefined)
    return undefined;
  return { host, port, ownerPid };
}

function parentPidOf(pid: number): number | undefined {
  const result = Bun.spawnSync({
    cmd: ['ps', '-o', 'ppid=', '-p', String(pid)],
    stdout: 'pipe',
    stderr: 'ignore',
  });
  if (result.exitCode !== 0) return undefined;
  const parsed = Number(result.stdout.toString().trim());
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

/** Ancestor PIDs above the immediate parent, used for Bun test workers. */
export function collectAncestorPids(startPid: number): number[] {
  const ancestors: number[] = [];
  const seen = new Set<number>([startPid]);
  let current = startPid;
  while (ancestors.length < MAX_ANCESTOR_DEPTH) {
    const next = parentPidOf(current);
    if (next === undefined || next <= 1 || seen.has(next)) break;
    ancestors.push(next);
    seen.add(next);
    current = next;
  }
  return ancestors;
}

/**
 * Decide what the preload should do. Reuse happens only when the marker is
 * valid, its endpoint matches a loopback SMTP_HOST/SMTP_PORT exactly, plain
 * SMTP is in effect, and the marker names the current process's parent or an
 * ancestor (Bun `--parallel` runs preloads in worker processes). Every other
 * case falls back to a process-local loopback stub.
 */
export function resolveSmtpPreload(
  env: SmtpOwnershipMetadata,
  context: SmtpProcessContext,
): SmtpPreloadDecision {
  const marker = parseSmtpOwnershipMarker(env[SMTP_OWNERSHIP_ENV_KEY]);
  if (!marker) {
    return { kind: 'start-local', reason: 'missing-or-invalid-ownership' };
  }
  const trustedOwner =
    marker.ownerPid === context.parentPid ||
    context.ancestorPids?.includes(marker.ownerPid) === true;
  if (!trustedOwner) {
    return { kind: 'start-local', reason: 'untrusted-owner' };
  }
  const smtpHost = env.SMTP_HOST?.trim().toLowerCase();
  const smtpPort = parsePort(env.SMTP_PORT);
  if (smtpHost === undefined || smtpPort === undefined) {
    return { kind: 'start-local', reason: 'missing-smtp-endpoint' };
  }
  if (!isLoopbackSmtpHost(smtpHost)) {
    return { kind: 'start-local', reason: 'non-loopback-smtp-host' };
  }
  if (smtpHost !== marker.host || smtpPort !== marker.port) {
    return { kind: 'start-local', reason: 'endpoint-mismatch' };
  }
  if (env.SMTP_SECURE?.trim().toLowerCase() === 'true') {
    return { kind: 'start-local', reason: 'secure-smtp-inconsistent' };
  }
  return {
    kind: 'reuse-parent',
    endpoint: { host: marker.host, port: marker.port },
    ownerPid: marker.ownerPid,
  };
}

/** Only a locally started stub is owned by this process. */
export function ownsSmtpServer(decision: SmtpPreloadDecision): boolean {
  return decision.kind === 'start-local';
}

/** Apply the stub credentials shared by direct and runner-managed runs. */
export function applySmtpEnvironment(
  env: Record<string, string | undefined>,
  endpoint: SmtpEndpoint,
): void {
  env.SMTP_HOST = endpoint.host;
  env.SMTP_PORT = String(endpoint.port);
  env.SMTP_SECURE = 'false';
  env.SMTP_USER = 'test';
  env.SMTP_PASSWORD = 'test';
  env.EMAIL_FROM_NAME = 'i-serve test';
  env.EMAIL_FROM_ADDRESS = 'noreply@example.test';
}
