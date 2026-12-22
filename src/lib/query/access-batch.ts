import { accessSnapshotSchema, type AccessSnapshot } from '@/contracts/dto';
import {
  ApiProblemError,
  requestJson,
} from '@/features/learning-content/api-client';
import {
  accessBatchScopeKey,
  type AccessValidationContext,
} from './access-batch-context';
import { isSessionInvalidatingFailure } from './cache-security';
import {
  catalogContextsEqual,
  catalogQueryContextKey,
  normalizeStudentCatalogQuery,
  serializeStudentCatalogQuery,
  type StudentCatalogQuery,
} from '@/features/learning-content/catalog-query';

/**
 * Fresh authorization batching primitives.
 *
 * Every request in one `AccessValidationContext` is coalesced in a microtask
 * window, unioned by typed identity, split at the server's documented limits
 * and validated strictly before any subscriber sees a result. Completed
 * batches are never reused: this module holds only queued or in-flight work.
 */

export interface AccessScenarioRef {
  readonly unitSlug: string;
  readonly scenarioSlug: string;
}

export interface AccessRequest {
  readonly unitSlugs?: readonly string[];
  readonly scenarioRefs?: readonly AccessScenarioRef[];
  readonly bannerIds?: readonly string[];
  readonly resultSlugs?: readonly string[];
  readonly catalog?: StudentCatalogQuery;
}

export interface NormalizedAccessRequest {
  readonly units: readonly string[];
  readonly scenarios: readonly AccessScenarioRef[];
  readonly banners: readonly string[];
  readonly results: readonly string[];
  readonly catalogs: readonly StudentCatalogQuery[];
}

export interface AccessBatchLimits {
  readonly maxIdentifiersPerCategory: number;
  readonly maxEncodedCategoryChars: number;
  readonly maxEncodedQueryChars: number;
  readonly maxInFlightChunks: number;
}

/** Mirrors the GET /api/v1/me/access contract and a safe total URL budget. */
export const ACCESS_BATCH_LIMITS: AccessBatchLimits = {
  maxIdentifiersPerCategory: 20,
  maxEncodedCategoryChars: 512,
  maxEncodedQueryChars: 1800,
  maxInFlightChunks: 4,
};

export const EMPTY_ACCESS_REQUEST: NormalizedAccessRequest = {
  units: [],
  scenarios: [],
  banners: [],
  results: [],
  catalogs: [],
};

function uniqueSorted(values: readonly string[] | undefined): string[] {
  return [...new Set((values ?? []).filter(Boolean))].sort();
}

export function normalizeAccessRequest(
  request: AccessRequest,
): NormalizedAccessRequest {
  const scenarios = new Map<string, AccessScenarioRef>();
  for (const ref of request.scenarioRefs ?? []) {
    if (!ref?.unitSlug || !ref?.scenarioSlug) continue;
    scenarios.set(`${ref.unitSlug}/${ref.scenarioSlug}`, {
      unitSlug: ref.unitSlug,
      scenarioSlug: ref.scenarioSlug,
    });
  }
  return {
    units: uniqueSorted(request.unitSlugs),
    scenarios: [...scenarios.values()].sort((a, b) =>
      a.unitSlug === b.unitSlug
        ? a.scenarioSlug.localeCompare(b.scenarioSlug)
        : a.unitSlug.localeCompare(b.unitSlug),
    ),
    banners: uniqueSorted(request.bannerIds),
    results: uniqueSorted(request.resultSlugs),
    catalogs: request.catalog
      ? [normalizeStudentCatalogQuery(request.catalog)]
      : [],
  };
}

export function normalizedToAccessRequest(
  request: NormalizedAccessRequest,
): AccessRequest {
  return {
    unitSlugs: request.units,
    scenarioRefs: request.scenarios,
    bannerIds: request.banners,
    resultSlugs: request.results,
    catalog: request.catalogs[0],
  };
}

export function isEmptyNormalizedAccessRequest(
  request: NormalizedAccessRequest,
): boolean {
  return (
    request.units.length === 0 &&
    request.scenarios.length === 0 &&
    request.banners.length === 0 &&
    request.results.length === 0 &&
    request.catalogs.length === 0
  );
}

export function isEmptyAccessRequest(request: AccessRequest): boolean {
  return isEmptyNormalizedAccessRequest(normalizeAccessRequest(request));
}

export function buildAccessQuery(request: AccessRequest): string {
  return buildAccessQueryFromNormalized(normalizeAccessRequest(request));
}

export function buildAccessQueryFromNormalized(
  request: NormalizedAccessRequest,
): string {
  const params = new URLSearchParams();
  if (request.units.length > 0)
    params.set('unitSlugs', request.units.join(','));
  if (request.scenarios.length > 0) {
    params.set(
      'scenarioRefs',
      request.scenarios
        .map((ref) => `${ref.unitSlug}/${ref.scenarioSlug}`)
        .join(','),
    );
  }
  if (request.banners.length > 0) {
    params.set('bannerIds', request.banners.join(','));
  }
  if (request.results.length > 0) {
    params.set('resultSlugs', request.results.join(','));
  }
  if (request.catalogs.length > 0) {
    params.set('catalog', serializeStudentCatalogQuery(request.catalogs[0]!));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function scenarioRequestKey(ref: AccessScenarioRef): string {
  return `${ref.unitSlug}/${ref.scenarioSlug}`;
}

function scenarioEntryKey(entry: { unitSlug: string; slug: string }): string {
  return `${entry.unitSlug}/${entry.slug}`;
}

function unionCatalogs(
  left: readonly StudentCatalogQuery[],
  right: readonly StudentCatalogQuery[],
): StudentCatalogQuery[] {
  const byKey = new Map<string, StudentCatalogQuery>();
  for (const query of [...left, ...right]) {
    byKey.set(catalogQueryContextKey(query), query);
  }
  return [...byKey.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, query]) => query);
}

function unionNormalized(
  left: NormalizedAccessRequest,
  right: NormalizedAccessRequest,
): NormalizedAccessRequest {
  const merged = normalizeAccessRequest({
    unitSlugs: [...left.units, ...right.units],
    scenarioRefs: [...left.scenarios, ...right.scenarios],
    bannerIds: [...left.banners, ...right.banners],
    resultSlugs: [...left.results, ...right.results],
  });
  // Preserve every distinct catalog context so the splitter can place each
  // context in its own chunk; normalizeAccessRequest represents one context.
  return {
    ...merged,
    catalogs: unionCatalogs(left.catalogs, right.catalogs),
  };
}

type TypedIdentifier =
  | { readonly kind: 'unit'; readonly value: string }
  | { readonly kind: 'scenario'; readonly value: AccessScenarioRef }
  | { readonly kind: 'banner'; readonly value: string }
  | { readonly kind: 'result'; readonly value: string }
  | { readonly kind: 'catalog'; readonly value: StudentCatalogQuery };

function typedIdentifiers(request: NormalizedAccessRequest): TypedIdentifier[] {
  return [
    ...request.units.map((value) => ({ kind: 'unit' as const, value })),
    ...request.scenarios.map((value) => ({ kind: 'scenario' as const, value })),
    ...request.banners.map((value) => ({ kind: 'banner' as const, value })),
    ...request.results.map((value) => ({ kind: 'result' as const, value })),
    ...request.catalogs.map((value) => ({ kind: 'catalog' as const, value })),
  ];
}

function addIdentifier(
  request: NormalizedAccessRequest,
  item: TypedIdentifier,
): NormalizedAccessRequest {
  switch (item.kind) {
    case 'unit':
      return { ...request, units: [...request.units, item.value] };
    case 'scenario':
      return { ...request, scenarios: [...request.scenarios, item.value] };
    case 'banner':
      return { ...request, banners: [...request.banners, item.value] };
    case 'result':
      return { ...request, results: [...request.results, item.value] };
    case 'catalog':
      return {
        ...request,
        catalogs: unionCatalogs(request.catalogs, [item.value]),
      };
  }
}

function encodedLength(value: string): number {
  return encodeURIComponent(value).length;
}

function fitsChunk(
  request: NormalizedAccessRequest,
  limits: AccessBatchLimits,
): boolean {
  if (
    request.units.length > limits.maxIdentifiersPerCategory ||
    request.scenarios.length > limits.maxIdentifiersPerCategory ||
    request.banners.length > limits.maxIdentifiersPerCategory ||
    request.results.length > limits.maxIdentifiersPerCategory ||
    request.catalogs.length > 1
  ) {
    return false;
  }
  const categoryLengths = [
    encodedLength(request.units.join(',')),
    encodedLength(
      request.scenarios.map((ref) => scenarioRequestKey(ref)).join(','),
    ),
    encodedLength(request.banners.join(',')),
    encodedLength(request.results.join(',')),
  ];
  if (
    categoryLengths.some((length) => length > limits.maxEncodedCategoryChars)
  ) {
    return false;
  }
  return (
    buildAccessQueryFromNormalized(request).length - 1 <=
    limits.maxEncodedQueryChars
  );
}

export interface AccessChunk {
  readonly request: NormalizedAccessRequest;
  readonly query: string;
}

/**
 * Deterministic greedy split. Identifiers are never truncated or dropped: an
 * identifier that alone exceeds a limit is sent in its own chunk so the server
 * can reject it explicitly instead of the client silently skipping validation.
 */
export function splitNormalizedAccessRequest(
  normalized: NormalizedAccessRequest,
  limits: AccessBatchLimits = ACCESS_BATCH_LIMITS,
): AccessChunk[] {
  const chunks: NormalizedAccessRequest[] = [];
  let current: NormalizedAccessRequest = EMPTY_ACCESS_REQUEST;
  for (const item of typedIdentifiers(normalized)) {
    const candidate = addIdentifier(current, item);
    if (
      isEmptyNormalizedAccessRequest(current) ||
      fitsChunk(candidate, limits)
    ) {
      current = candidate;
      continue;
    }
    chunks.push(current);
    current = addIdentifier(EMPTY_ACCESS_REQUEST, item);
  }
  chunks.push(current);
  return chunks.map((chunk) => ({
    request: chunk,
    query: buildAccessQueryFromNormalized(chunk),
  }));
}

export function splitAccessRequest(
  request: AccessRequest,
  limits: AccessBatchLimits = ACCESS_BATCH_LIMITS,
): AccessChunk[] {
  return splitNormalizedAccessRequest(normalizeAccessRequest(request), limits);
}

function chunkContains(
  chunk: NormalizedAccessRequest,
  request: NormalizedAccessRequest,
): boolean {
  if (
    request.catalogs.some((catalog) =>
      chunk.catalogs.some((candidate) =>
        catalogContextsEqual(candidate, catalog),
      ),
    )
  ) {
    return true;
  }
  const units = new Set(chunk.units);
  if (request.units.some((slug) => units.has(slug))) return true;
  const scenarios = new Set(chunk.scenarios.map(scenarioRequestKey));
  if (request.scenarios.some((ref) => scenarios.has(scenarioRequestKey(ref)))) {
    return true;
  }
  const banners = new Set(chunk.banners);
  if (request.banners.some((id) => banners.has(id))) return true;
  const results = new Set(chunk.results);
  return request.results.some((slug) => results.has(slug));
}

export class AccessSnapshotValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccessSnapshotValidationError';
  }
}

function invalid(message: string): AccessSnapshotValidationError {
  return new AccessSnapshotValidationError(
    `Invalid access snapshot: ${message}`,
  );
}

function assertSnapshotEntries(snapshot: AccessSnapshot): void {
  const unitKeys = new Set<string>();
  for (const entry of snapshot.units) {
    if (unitKeys.has(entry.slug)) throw invalid(`duplicate unit ${entry.slug}`);
    unitKeys.add(entry.slug);
    if (entry.available && !entry.revision) {
      throw invalid(`available unit ${entry.slug} has no revision`);
    }
  }
  const scenarioKeys = new Set<string>();
  for (const entry of snapshot.scenarios) {
    const key = scenarioEntryKey(entry);
    if (scenarioKeys.has(key)) throw invalid(`duplicate scenario ${key}`);
    scenarioKeys.add(key);
    if (entry.available && !entry.revision) {
      throw invalid(`available scenario ${key} has no revision`);
    }
  }
  const bannerKeys = new Set<string>();
  for (const entry of snapshot.banners) {
    if (bannerKeys.has(entry.id)) throw invalid(`duplicate banner ${entry.id}`);
    bannerKeys.add(entry.id);
  }
  const resultKeys = new Set<string>();
  for (const entry of snapshot.results) {
    if (resultKeys.has(entry.sessionSlug)) {
      throw invalid(`duplicate result ${entry.sessionSlug}`);
    }
    resultKeys.add(entry.sessionSlug);
    if (entry.available && !entry.revision) {
      throw invalid(`available result ${entry.sessionSlug} has no revision`);
    }
  }
}

/**
 * Strict schema + scope + entry consistency validation. A response for another
 * account/role is a session failure (401 semantics), never a cross-scope grant.
 */
export function parseAccessSnapshot(
  payload: unknown,
  context?: AccessValidationContext,
): AccessSnapshot {
  const parsed = accessSnapshotSchema.safeParse(payload);
  if (!parsed.success) throw invalid('malformed payload');
  const snapshot = parsed.data;
  if (
    context &&
    (snapshot.scope.profileSlug !== context.profileSlug ||
      snapshot.scope.role !== context.role)
  ) {
    throw new ApiProblemError({
      status: 401,
      code: 'UNAUTHENTICATED',
      message: 'Access snapshot scope does not match the session',
    });
  }
  assertSnapshotEntries(snapshot);
  return snapshot;
}

function assertChunkResponse(
  snapshot: AccessSnapshot,
  request: NormalizedAccessRequest,
): void {
  if (request.catalogs.length > 1) {
    throw invalid('chunk carries more than one catalog context');
  }
  if (request.catalogs.length === 1 && !snapshot.catalog) {
    throw invalid('missing catalog revision');
  }
  if (request.catalogs.length === 0 && snapshot.catalog) {
    throw invalid('unrequested catalog revision');
  }
  const requestedUnits = new Set(request.units);
  for (const entry of snapshot.units) {
    if (!requestedUnits.has(entry.slug))
      throw invalid(`unrequested unit ${entry.slug}`);
  }
  for (const slug of requestedUnits) {
    if (!snapshot.units.some((entry) => entry.slug === slug)) {
      throw invalid(`missing unit ${slug}`);
    }
  }
  const requestedScenarios = new Set(request.scenarios.map(scenarioRequestKey));
  for (const entry of snapshot.scenarios) {
    if (!requestedScenarios.has(scenarioEntryKey(entry))) {
      throw invalid(`unrequested scenario ${scenarioEntryKey(entry)}`);
    }
  }
  for (const key of requestedScenarios) {
    if (!snapshot.scenarios.some((entry) => scenarioEntryKey(entry) === key)) {
      throw invalid(`missing scenario ${key}`);
    }
  }
  const requestedBanners = new Set(request.banners);
  for (const entry of snapshot.banners) {
    if (!requestedBanners.has(entry.id)) {
      throw invalid(`unrequested banner ${entry.id}`);
    }
  }
  for (const id of requestedBanners) {
    if (!snapshot.banners.some((entry) => entry.id === id)) {
      throw invalid(`missing banner ${id}`);
    }
  }
  const requestedResults = new Set(request.results);
  for (const entry of snapshot.results) {
    if (!requestedResults.has(entry.sessionSlug)) {
      throw invalid(`unrequested result ${entry.sessionSlug}`);
    }
  }
  for (const slug of requestedResults) {
    if (!snapshot.results.some((entry) => entry.sessionSlug === slug)) {
      throw invalid(`missing result ${slug}`);
    }
  }
}

/** Strictly filters a validated snapshot down to one subscriber's request. */
export function filterAccessSnapshot(
  snapshot: AccessSnapshot,
  request: NormalizedAccessRequest,
): AccessSnapshot {
  const units = new Set(request.units);
  const scenarios = new Set(request.scenarios.map(scenarioRequestKey));
  const banners = new Set(request.banners);
  const results = new Set(request.results);
  const filtered: AccessSnapshot = {
    scope: snapshot.scope,
    units: snapshot.units.filter((entry) => units.has(entry.slug)),
    scenarios: snapshot.scenarios.filter((entry) =>
      scenarios.has(scenarioEntryKey(entry)),
    ),
    banners: snapshot.banners.filter((entry) => banners.has(entry.id)),
    results: snapshot.results.filter((entry) => results.has(entry.sessionSlug)),
  };
  if (request.catalogs.length > 0 && snapshot.catalog) {
    return { ...filtered, catalog: snapshot.catalog };
  }
  return filtered;
}

function mergeAccessSnapshots(snapshots: AccessSnapshot[]): AccessSnapshot {
  const first = snapshots[0];
  if (!first) throw invalid('no chunk response to merge');
  const catalog = snapshots.find((snapshot) => snapshot.catalog)?.catalog;
  return {
    scope: first.scope,
    units: snapshots.flatMap((snapshot) => snapshot.units),
    scenarios: snapshots.flatMap((snapshot) => snapshot.scenarios),
    banners: snapshots.flatMap((snapshot) => snapshot.banners),
    results: snapshots.flatMap((snapshot) => snapshot.results),
    ...(catalog ? { catalog } : {}),
  };
}

/** Validates one chunk response against its request and returns it filtered. */
export function validateChunkSnapshot(
  payload: unknown,
  request: NormalizedAccessRequest,
  context?: AccessValidationContext,
): AccessSnapshot {
  const snapshot = parseAccessSnapshot(payload, context);
  assertChunkResponse(snapshot, request);
  return filterAccessSnapshot(snapshot, request);
}

function abortError(): DOMException {
  return new DOMException('Aborted', 'AbortError');
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === 'AbortError'
    : error instanceof Error && error.name === 'AbortError';
}

const TRANSIENT_ACCESS_STATUS = new Set([408, 500, 502, 503, 504]);

function retryDelayMs(error: ApiProblemError): number {
  const raw = error.headers?.get('retry-after');
  const seconds = raw ? Number(raw) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, 30_000);
  }
  return 500;
}

function abortableDelay(
  ms: number,
  signal: AbortSignal | undefined,
): Promise<void> {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, ms));
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      cleanup();
      reject(abortError());
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * One access GET with at most one abort-aware transient retry honoring
 * Retry-After. Returns the unvalidated JSON payload.
 */
export async function fetchAccessPayload(
  query: string,
  signal?: AbortSignal,
): Promise<unknown> {
  try {
    const { data } = await requestJson<unknown>(`/api/v1/me/access${query}`, {
      signal,
    });
    return data;
  } catch (error) {
    if (signal?.aborted) throw error;
    if (isAbortError(error)) throw error;
    const transient =
      error instanceof ApiProblemError &&
      TRANSIENT_ACCESS_STATUS.has(error.status);
    if (!transient) throw error;
    await abortableDelay(retryDelayMs(error), signal);
    if (signal?.aborted) throw abortError();
    const { data } = await requestJson<unknown>(`/api/v1/me/access${query}`, {
      signal,
    });
    return data;
  }
}

type AccessTransport = (
  query: string,
  signal: AbortSignal | undefined,
) => Promise<unknown>;

interface Subscriber {
  readonly normalized: NormalizedAccessRequest;
  readonly signal?: AbortSignal;
  readonly resolve: (snapshot: AccessSnapshot) => void;
  readonly reject: (error: unknown) => void;
  settled: boolean;
  pendingKey: string | null;
  batch: Batch | null;
  neededChunks: Set<number>;
  chunkResults: Map<number, AccessSnapshot>;
  onAbort: (() => void) | null;
}

interface Chunk {
  readonly index: number;
  readonly request: NormalizedAccessRequest;
  readonly query: string;
  readonly controller: AbortController;
  readonly subscribers: Set<Subscriber>;
  state: 'queued' | 'inflight' | 'done' | 'error' | 'aborted';
  result?: AccessSnapshot;
  error?: unknown;
}

interface Batch {
  readonly scopeKey: string;
  readonly context: AccessValidationContext;
  readonly subscribers: Set<Subscriber>;
  readonly chunks: Chunk[];
  inFlight: number;
}

interface PendingBatch {
  readonly context: AccessValidationContext;
  readonly entries: Subscriber[];
  scheduled: boolean;
}

/** Bounds the microtask queue; a full queue flushes synchronously. */
export const MAX_PENDING_ACCESS_ENTRIES = 32;

export interface AccessFetchInit {
  readonly signal?: AbortSignal;
  readonly context?: AccessValidationContext;
}

function chunksCoverRequest(
  chunks: readonly Chunk[],
  request: NormalizedAccessRequest,
): boolean {
  if (
    request.catalogs.some(
      (catalog) =>
        !chunks.some((chunk) =>
          chunk.request.catalogs.some((candidate) =>
            catalogContextsEqual(candidate, catalog),
          ),
        ),
    )
  ) {
    return false;
  }
  const unitIds = new Set(chunks.flatMap((chunk) => chunk.request.units));
  if (request.units.some((slug) => !unitIds.has(slug))) return false;
  const scenarioIds = new Set(
    chunks.flatMap((chunk) => chunk.request.scenarios.map(scenarioRequestKey)),
  );
  if (
    request.scenarios.some((ref) => !scenarioIds.has(scenarioRequestKey(ref)))
  ) {
    return false;
  }
  const bannerIds = new Set(chunks.flatMap((chunk) => chunk.request.banners));
  if (request.banners.some((id) => !bannerIds.has(id))) return false;
  const resultIds = new Set(chunks.flatMap((chunk) => chunk.request.results));
  return request.results.every((slug) => resultIds.has(slug));
}

/**
 * Coalesces fresh validations for one context key. Pending work shares a
 * microtask batch; an already-dispatched batch may be joined only by a later
 * subscriber in the exact same fresh context/epoch while the batch is still
 * active. Completed batches are removed and never reused.
 */
export class AccessBatchCoordinator {
  private readonly limits: AccessBatchLimits;
  private readonly transport: AccessTransport;
  private readonly pending = new Map<string, PendingBatch>();
  private readonly active = new Set<Batch>();
  private readonly activeByScope = new Map<string, Set<Batch>>();

  constructor(options?: {
    limits?: Partial<AccessBatchLimits>;
    transport?: AccessTransport;
  }) {
    this.limits = { ...ACCESS_BATCH_LIMITS, ...(options?.limits ?? {}) };
    this.transport = options?.transport ?? fetchAccessPayload;
  }

  get pendingBatchCount(): number {
    return this.pending.size;
  }

  get activeBatchCount(): number {
    return this.active.size;
  }

  fetch(
    request: AccessRequest,
    init: AccessFetchInit,
  ): Promise<AccessSnapshot> {
    const context = init.context;
    if (!context) {
      return Promise.reject(
        new Error('Access batching requires a validation context'),
      );
    }
    const signal = init.signal;
    if (signal?.aborted) return Promise.reject(abortError());
    const scopeKey = accessBatchScopeKey(context);
    const normalized = normalizeAccessRequest(request);
    return new Promise<AccessSnapshot>((resolve, reject) => {
      const subscriber: Subscriber = {
        normalized,
        signal,
        resolve,
        reject,
        settled: false,
        pendingKey: scopeKey,
        batch: null,
        neededChunks: new Set(),
        chunkResults: new Map(),
        onAbort: null,
      };
      if (signal) {
        const onAbort = () => this.abortSubscriber(subscriber);
        subscriber.onAbort = onAbort;
        signal.addEventListener('abort', onAbort, { once: true });
      }
      if (this.joinActiveBatch(scopeKey, subscriber)) return;
      let batch = this.pending.get(scopeKey);
      if (!batch) {
        batch = { context, entries: [], scheduled: false };
        this.pending.set(scopeKey, batch);
      }
      subscriber.pendingKey = scopeKey;
      batch.entries.push(subscriber);
      if (batch.entries.length >= MAX_PENDING_ACCESS_ENTRIES) {
        this.flush(scopeKey);
      } else if (!batch.scheduled) {
        batch.scheduled = true;
        queueMicrotask(() => this.flush(scopeKey));
      }
    });
  }

  /** Joins an in-flight batch in the same fresh context when it already
   * contains every typed identifier the new subscriber needs. */
  private joinActiveBatch(scopeKey: string, subscriber: Subscriber): boolean {
    const candidates = this.activeByScope.get(scopeKey);
    if (!candidates) return false;
    for (const batch of candidates) {
      const needed = new Set<number>();
      if (isEmptyNormalizedAccessRequest(subscriber.normalized)) {
        for (const chunk of batch.chunks) needed.add(chunk.index);
      } else {
        if (!chunksCoverRequest(batch.chunks, subscriber.normalized)) {
          continue;
        }
        for (const chunk of batch.chunks) {
          if (chunkContains(chunk.request, subscriber.normalized)) {
            needed.add(chunk.index);
          }
        }
      }
      if (needed.size === 0) continue;
      // An actively-tearing-down batch can retain aborted chunks while its
      // last transport settles. A fresh subscriber must open a new batch
      // instead of inheriting that aborted chunk's AbortError.
      if (
        [...needed].some((index) => batch.chunks[index].state === 'aborted')
      ) {
        continue;
      }
      subscriber.pendingKey = null;
      subscriber.batch = batch;
      subscriber.neededChunks = needed;
      batch.subscribers.add(subscriber);
      let failure: unknown = null;
      for (const index of needed) {
        const chunk = batch.chunks[index];
        if (chunk.state === 'error') {
          failure = chunk.error ?? new Error('Access validation chunk failed');
          break;
        }
        if (chunk.state === 'done' && chunk.result) {
          subscriber.chunkResults.set(index, chunk.result);
        } else if (chunk.state === 'queued' || chunk.state === 'inflight') {
          chunk.subscribers.add(subscriber);
        } else {
          failure = abortError();
          break;
        }
      }
      if (failure !== null) {
        this.settle(subscriber);
        subscriber.reject(failure);
        return true;
      }
      this.completeSubscriberIfReady(subscriber);
      this.pump(batch);
      return true;
    }
    return false;
  }

  private flush(scopeKey: string): void {
    const pending = this.pending.get(scopeKey);
    if (!pending) return;
    this.pending.delete(scopeKey);
    const entries = pending.entries.filter((entry) => !entry.settled);
    if (entries.length === 0) return;
    const union = entries.reduce(
      (request, entry) => unionNormalized(request, entry.normalized),
      EMPTY_ACCESS_REQUEST,
    );
    const chunks: Chunk[] = splitNormalizedAccessRequest(
      union,
      this.limits,
    ).map((chunk, index) => ({
      index,
      request: chunk.request,
      query: chunk.query,
      controller: new AbortController(),
      subscribers: new Set(),
      state: 'queued',
    }));
    const batch: Batch = {
      scopeKey,
      context: pending.context,
      subscribers: new Set(entries),
      chunks,
      inFlight: 0,
    };
    this.active.add(batch);
    const activeForScope = this.activeByScope.get(scopeKey) ?? new Set<Batch>();
    activeForScope.add(batch);
    this.activeByScope.set(scopeKey, activeForScope);
    for (const subscriber of entries) {
      subscriber.pendingKey = null;
      subscriber.batch = batch;
      const needed = new Set<number>();
      if (isEmptyNormalizedAccessRequest(subscriber.normalized)) {
        for (const chunk of chunks) needed.add(chunk.index);
      } else {
        for (const chunk of chunks) {
          if (chunkContains(chunk.request, subscriber.normalized)) {
            needed.add(chunk.index);
          }
        }
      }
      subscriber.neededChunks = needed;
      for (const index of needed) chunks[index].subscribers.add(subscriber);
    }
    this.pump(batch);
  }

  private abortSubscriber(subscriber: Subscriber): void {
    if (subscriber.settled) return;
    if (subscriber.pendingKey) {
      const batch = this.pending.get(subscriber.pendingKey);
      if (batch) {
        const index = batch.entries.indexOf(subscriber);
        if (index >= 0) batch.entries.splice(index, 1);
        if (batch.entries.length === 0)
          this.pending.delete(subscriber.pendingKey);
      }
      subscriber.pendingKey = null;
      this.settle(subscriber);
      subscriber.reject(abortError());
      return;
    }
    const batch = subscriber.batch;
    this.settle(subscriber);
    if (batch) {
      for (const index of subscriber.neededChunks) {
        const chunk = batch.chunks[index];
        if (
          chunk.subscribers.size === 0 &&
          (chunk.state === 'queued' || chunk.state === 'inflight')
        ) {
          chunk.state = 'aborted';
          chunk.controller.abort();
        }
      }
      this.pump(batch);
      this.cleanup(batch);
    }
    subscriber.reject(abortError());
  }

  /** Marks a subscriber settled and detaches it from its batch and chunks. */
  private settle(subscriber: Subscriber): void {
    if (subscriber.settled) return;
    subscriber.settled = true;
    if (subscriber.onAbort && subscriber.signal) {
      subscriber.signal.removeEventListener('abort', subscriber.onAbort);
    }
    subscriber.onAbort = null;
    const batch = subscriber.batch;
    if (!batch) return;
    batch.subscribers.delete(subscriber);
    for (const index of subscriber.neededChunks) {
      batch.chunks[index].subscribers.delete(subscriber);
    }
  }

  private recordChunk(subscriber: Subscriber, chunk: Chunk): void {
    if (subscriber.settled || !chunk.result) return;
    subscriber.chunkResults.set(chunk.index, chunk.result);
    this.completeSubscriberIfReady(subscriber);
  }

  private completeSubscriberIfReady(subscriber: Subscriber): void {
    if (subscriber.settled) return;
    for (const index of subscriber.neededChunks) {
      if (!subscriber.chunkResults.has(index)) return;
    }
    const ordered = [...subscriber.neededChunks]
      .sort((a, b) => a - b)
      .map((index) => subscriber.chunkResults.get(index) as AccessSnapshot);
    let filtered: AccessSnapshot;
    try {
      filtered = filterAccessSnapshot(
        mergeAccessSnapshots(ordered),
        subscriber.normalized,
      );
    } catch (error) {
      this.settle(subscriber);
      subscriber.reject(error);
      return;
    }
    this.settle(subscriber);
    subscriber.resolve(filtered);
  }

  private pump(batch: Batch): void {
    for (const chunk of batch.chunks) {
      if (
        chunk.subscribers.size === 0 &&
        (chunk.state === 'queued' || chunk.state === 'inflight')
      ) {
        chunk.state = 'aborted';
        chunk.controller.abort();
      }
    }
    while (batch.inFlight < this.limits.maxInFlightChunks) {
      const chunk = batch.chunks.find(
        (candidate) =>
          candidate.state === 'queued' && candidate.subscribers.size > 0,
      );
      if (!chunk) break;
      chunk.state = 'inflight';
      batch.inFlight += 1;
      void this.runChunk(batch, chunk);
    }
    this.cleanup(batch);
  }

  private async runChunk(batch: Batch, chunk: Chunk): Promise<void> {
    try {
      const payload = await this.transport(
        chunk.query,
        chunk.controller.signal,
      );
      if (chunk.state !== 'inflight') return;
      const snapshot = validateChunkSnapshot(
        payload,
        chunk.request,
        batch.context,
      );
      chunk.state = 'done';
      chunk.result = snapshot;
      for (const subscriber of [...chunk.subscribers]) {
        this.recordChunk(subscriber, chunk);
      }
    } catch (error) {
      if (chunk.state === 'aborted' || chunk.controller.signal.aborted) return;
      chunk.state = 'error';
      chunk.error = error;
      const dependents = [...chunk.subscribers];
      for (const subscriber of dependents) {
        if (subscriber.settled) continue;
        this.settle(subscriber);
        subscriber.reject(error);
      }
      if (isSessionInvalidatingFailure(error)) {
        for (const other of batch.chunks) {
          if (other.state === 'queued' || other.state === 'inflight') {
            other.state = 'aborted';
            other.controller.abort();
          }
        }
        for (const subscriber of [...batch.subscribers]) {
          if (subscriber.settled) continue;
          this.settle(subscriber);
          subscriber.reject(error);
        }
      }
    } finally {
      batch.inFlight -= 1;
      this.pump(batch);
    }
  }

  private cleanup(batch: Batch): void {
    if (batch.subscribers.size > 0 || batch.inFlight > 0) return;
    for (const chunk of batch.chunks) {
      if (chunk.state === 'queued' || chunk.state === 'inflight') {
        chunk.state = 'aborted';
        chunk.controller.abort();
      }
    }
    this.active.delete(batch);
    const activeForScope = this.activeByScope.get(batch.scopeKey);
    if (activeForScope) {
      activeForScope.delete(batch);
      if (activeForScope.size === 0) {
        this.activeByScope.delete(batch.scopeKey);
      }
    }
  }
}

/** Process-wide coordinator used by `fetchAccessSnapshot`. */
export const accessBatchCoordinator = new AccessBatchCoordinator();
