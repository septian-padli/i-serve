'use client';

import type {
  InvalidationTarget,
  QueryScope,
} from './invalidation';
import {
  INVALIDATION_RESOURCES,
  type InvalidationResource,
} from './invalidation-resources';

export const CACHE_SYNC_KEY = 'iserve:cache-sync';
export const CACHE_SYNC_CHANNEL = 'iserve:cache-sync';

const MAX_TARGETS = 50;
const MAX_IDENTIFIER_LENGTH = 200;
const RESOURCE_NAMES: Record<string, true> = Object.fromEntries(
  INVALIDATION_RESOURCES.map((resource) => [resource, true as const]),
);

export interface CacheInvalidationMessage {
  readonly version: 1;
  readonly sourceId: string;
  readonly scope: QueryScope;
  readonly targets: ReadonlyArray<InvalidationTarget>;
}

let cachedSourceId: string | null = null;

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

function sanitizeTarget(value: unknown): InvalidationTarget | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.resource !== 'string') return null;
  if (RESOURCE_NAMES[record.resource] !== true) return null;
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
  if (record.version !== 1) return null;
  if (!isBoundedString(record.sourceId)) return null;
  if (record.sourceId === ownSourceId) return null;
  const scopeRaw = record.scope;
  if (typeof scopeRaw !== 'object' || scopeRaw === null) return null;
  const scopeRecord = scopeRaw as Record<string, unknown>;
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
    scope: {
      profileSlug: scopeRecord.profileSlug,
      role: scopeRecord.role,
    },
    targets,
  };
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
