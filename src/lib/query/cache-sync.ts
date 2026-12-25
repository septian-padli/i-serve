'use client';

import type { InvalidationTarget, QueryScope } from './invalidation';
import {
  INVALIDATION_RESOURCES,
  type InvalidationResource,
} from './invalidation-resources';

export const CACHE_SYNC_KEY = 'iserve:cache-sync';
export const CACHE_SYNC_CHANNEL = 'iserve:cache-sync';
export const SESSION_SYNC_KEY = 'iserve:session-sync';
export const SESSION_SYNC_VERSION = 1;

const SESSION_ENDED_TYPES: Record<string, true> = {
  logout: true,
  revoked: true,
  signout: true,
};
const MAX_TARGETS = 50;
const MAX_IDENTIFIER_LENGTH = 200;
const MAX_SEEN_EVENT_IDS = 128;
const EVENT_ID_PATTERN = /^[A-Za-z0-9._:-]{8,200}$/;
const RESOURCE_NAMES: Record<string, true> = Object.fromEntries(
  INVALIDATION_RESOURCES.map((resource) => [resource, true as const]),
);

export interface CacheInvalidationMessage {
  readonly version: 1;
  readonly sourceId: string;
  /** Present on messages emitted after FIX-05; legacy v1 messages omit it. */
  readonly eventId?: string;
  readonly scope: QueryScope;
  readonly targets: ReadonlyArray<InvalidationTarget>;
}

let cachedSourceId: string | null = null;
let eventSequence = 0;

export interface SessionEndedMessage {
  readonly version: 1;
  readonly type: 'logout' | 'revoked' | 'signout';
  readonly eventId: string;
  readonly at: number;
}

/** Stable per-tab identifier used to ignore a tab's own cached signal. */
export function getCacheSyncSourceId(): string {
  if (cachedSourceId) return cachedSourceId;
  const cryptoApi = globalThis.crypto;
  cachedSourceId =
    typeof cryptoApi?.randomUUID === 'function'
      ? cryptoApi.randomUUID()
      : `tab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return cachedSourceId;
}

function isBoundedString(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_IDENTIFIER_LENGTH
  );
}

function hasOnlyKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
): boolean {
  return Object.keys(record).every((key) => allowed.includes(key));
}

const CACHE_MESSAGE_KEYS = [
  'version',
  'sourceId',
  'eventId',
  'scope',
  'targets',
] as const;
const CACHE_SCOPE_KEYS = ['profileSlug', 'role'] as const;
const TARGET_KEYS = [
  'resource',
  'unitSlug',
  'scenarioSlug',
  'userSlug',
  'sessionSlug',
] as const;
const SESSION_MESSAGE_KEYS = ['version', 'type', 'eventId', 'at'] as const;

function isValidEventId(value: unknown): value is string {
  return typeof value === 'string' && EVENT_ID_PATTERN.test(value);
}

function createEventId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  eventSequence += 1;
  return `${getCacheSyncSourceId()}-${eventSequence}-${Date.now()}`;
}

/**
 * Bounded receiver-side deduplicator. Duplicate delivery of one event (same
 * eventId) is ignored while distinct events keep applying, even when their
 * targets are identical. Legacy messages without an eventId always pass.
 */
export function createCacheSignalDeduplicator() {
  const seen = new Set<string>();
  return (message: CacheInvalidationMessage): boolean => {
    if (!message.eventId) return true;
    if (seen.has(message.eventId)) return false;
    seen.add(message.eventId);
    if (seen.size > MAX_SEEN_EVENT_IDS) {
      const oldest = seen.values().next().value;
      if (typeof oldest === 'string') seen.delete(oldest);
    }
    return true;
  };
}

function sanitizeTarget(value: unknown): InvalidationTarget | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.resource !== 'string') return null;
  if (RESOURCE_NAMES[record.resource] !== true) return null;
  if (!hasOnlyKeys(record, TARGET_KEYS)) return null;
  const target: {
    resource: InvalidationResource;
    unitSlug?: string;
    scenarioSlug?: string;
    userSlug?: string;
    sessionSlug?: string;
  } = { resource: record.resource as InvalidationResource };
  for (const field of [
    'unitSlug',
    'scenarioSlug',
    'userSlug',
    'sessionSlug',
  ] as const) {
    const identifier = record[field];
    if (identifier === undefined) continue;
    if (!isBoundedString(identifier)) return null;
    target[field] = identifier;
  }
  return target;
}

/**
 * Validates a cross-tab invalidation payload. Payloads are identifiers only;
 * malformed, oversized, unknown-resource and self-originated messages are
 * dropped. Account and role are checked again at delivery time.
 */
export function parseCacheInvalidation(
  raw: unknown,
  ownSourceId: string,
): CacheInvalidationMessage | null {
  let candidate = raw;
  if (typeof raw === 'string') {
    try {
      candidate = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }
  if (typeof candidate !== 'object' || candidate === null) return null;
  const record = candidate as Record<string, unknown>;
  if (!hasOnlyKeys(record, CACHE_MESSAGE_KEYS)) return null;
  if (record.version !== 1) return null;
  if (!isBoundedString(record.sourceId)) return null;
  if (record.sourceId === ownSourceId) return null;
  if (record.eventId !== undefined && !isValidEventId(record.eventId)) {
    return null;
  }
  const scopeRaw = record.scope;
  if (typeof scopeRaw !== 'object' || scopeRaw === null) return null;
  const scopeRecord = scopeRaw as Record<string, unknown>;
  if (!hasOnlyKeys(scopeRecord, CACHE_SCOPE_KEYS)) return null;
  if (!isBoundedString(scopeRecord.profileSlug)) return null;
  if (scopeRecord.role !== 'student' && scopeRecord.role !== 'lecturer') {
    return null;
  }
  if (!Array.isArray(record.targets)) return null;
  if (record.targets.length === 0 || record.targets.length > MAX_TARGETS) {
    return null;
  }
  const targets: InvalidationTarget[] = [];
  for (const entry of record.targets) {
    const target = sanitizeTarget(entry);
    if (!target) return null;
    targets.push(target);
  }
  return {
    version: 1,
    sourceId: record.sourceId,
    ...(record.eventId !== undefined ? { eventId: record.eventId } : {}),
    scope: {
      profileSlug: scopeRecord.profileSlug,
      role: scopeRecord.role,
    },
    targets,
  };
}

/**
 * Signals every other tab of this origin that the current session ended.
 * Server authorization still applies if storage is unavailable.
 */
export function publishSessionEnded(): void {
  if (typeof window === 'undefined') return;
  try {
    const message: SessionEndedMessage = {
      version: SESSION_SYNC_VERSION,
      type: 'logout',
      // A unique id keeps two logouts in the same millisecond distinct so the
      // browser still emits a storage event for the second tab.
      eventId: createEventId(),
      at: Date.now(),
    };
    window.localStorage.setItem(SESSION_SYNC_KEY, JSON.stringify(message));
  } catch {
    // Storage may be unavailable; server validation still applies.
  }
}

/**
 * Validates a cross-tab session-ended marker. Malformed, oversized, unknown or
 * legacy-unversioned markers are rejected safely instead of forcing reloads.
 */
export function parseSessionEndedSignal(raw: unknown): boolean {
  let candidate = raw;
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate) as unknown;
    } catch {
      return false;
    }
  }
  if (typeof candidate !== 'object' || candidate === null) return false;
  const record = candidate as Record<string, unknown>;
  if (!hasOnlyKeys(record, SESSION_MESSAGE_KEYS)) return false;
  if (
    record.version !== SESSION_SYNC_VERSION ||
    typeof record.type !== 'string' ||
    SESSION_ENDED_TYPES[record.type] !== true
  ) {
    return false;
  }
  if (!isValidEventId(record.eventId)) return false;
  return typeof record.at === 'number' && Number.isFinite(record.at);
}
/**
 * Publishes an identifier-only invalidation signal to other tabs of the same
 * origin. Uses BroadcastChannel when available, with a localStorage fallback.
 * Other devices rely on the existing server event stream, server revisions
 * and fresh access validation on revisit, focus and reconnect.
 */
export function broadcastCacheInvalidation(
  scope: QueryScope,
  targets: ReadonlyArray<InvalidationTarget>,
): void {
  if (typeof window === 'undefined') return;
  const message: CacheInvalidationMessage = {
    version: 1,
    sourceId: getCacheSyncSourceId(),
    eventId: createEventId(),
    scope,
    targets,
  };
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(CACHE_SYNC_CHANNEL);
      channel.postMessage(message);
      channel.close();
      return;
    } catch {
      // Fall through to localStorage transport.
    }
  }
  try {
    window.localStorage.setItem(CACHE_SYNC_KEY, JSON.stringify(message));
  } catch {
    // Storage may be unavailable; the local invalidation already ran.
  }
}
