'use client';

import type { AccessSnapshot } from '@/contracts/dto';
import {
  ApiProblemError,
  requestJson,
} from '@/features/learning-content/api-client';

export interface AccessRequest {
  readonly unitSlugs?: readonly string[];
  readonly scenarioRefs?: readonly {
    readonly unitSlug: string;
    readonly scenarioSlug: string;
  }[];
  readonly bannerIds?: readonly string[];
  readonly resultSlugs?: readonly string[];
}

function uniqueSorted(values: readonly string[] | undefined): string[] {
  return [...new Set((values ?? []).filter(Boolean))].sort();
}

export function buildAccessQuery(request: AccessRequest): string {
  const params = new URLSearchParams();
  const units = uniqueSorted(request.unitSlugs);
  if (units.length > 0) params.set('unitSlugs', units.join(','));
  const scenarios = [
    ...new Set(
      (request.scenarioRefs ?? [])
        .filter((ref) => ref.unitSlug && ref.scenarioSlug)
        .map((ref) => `${ref.unitSlug}/${ref.scenarioSlug}`),
    ),
  ].sort();
  if (scenarios.length > 0) params.set('scenarioRefs', scenarios.join(','));
  const banners = uniqueSorted(request.bannerIds);
  if (banners.length > 0) params.set('bannerIds', banners.join(','));
  const results = uniqueSorted(request.resultSlugs);
  if (results.length > 0) params.set('resultSlugs', results.join(','));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function isEmptyAccessRequest(request: AccessRequest): boolean {
  return (
    (request.unitSlugs?.length ?? 0) === 0 &&
    (request.scenarioRefs?.length ?? 0) === 0 &&
    (request.bannerIds?.length ?? 0) === 0 &&
    (request.resultSlugs?.length ?? 0) === 0
  );
}

/**
 * Computes a deterministic comparison token for the resources requested. The
 * server revision tokens are opaque; this helper only compares equality.
 */
export function accessSnapshotRevision(
  snapshot: AccessSnapshot,
  request: AccessRequest,
): string {
  const units = new Map(snapshot.units.map((u) => [u.slug, u]));
  const scenarios = new Map(
    snapshot.scenarios.map((s) => [`${s.unitSlug}/${s.slug}`, s]),
  );
  const banners = new Map(snapshot.banners.map((b) => [b.id, b]));
  const results = new Map(snapshot.results.map((r) => [r.sessionSlug, r]));
  return JSON.stringify({
    role: snapshot.scope.role,
    units: uniqueSorted(request.unitSlugs).map((slug) => {
      const entry = units.get(slug);
      return [slug, entry?.available ?? false, entry?.revision ?? null];
    }),
    scenarios: [
      ...new Set(
        (request.scenarioRefs ?? [])
          .map((r) => `${r.unitSlug}/${r.scenarioSlug}`)
          .filter(Boolean),
      ),
    ]
      .sort()
      .map((ref) => {
        const entry = scenarios.get(ref);
        return [ref, entry?.available ?? false, entry?.revision ?? null];
      }),
    banners: uniqueSorted(request.bannerIds).map((id) => {
      const entry = banners.get(id);
      return [id, entry?.available ?? false];
    }),
    results: uniqueSorted(request.resultSlugs).map((slug) => {
      const entry = results.get(slug);
      return [
        slug,
        entry?.available ?? false,
        entry?.finalized ?? false,
        entry?.revision ?? null,
      ];
    }),
  });
}

export function allRequestedAvailable(
  snapshot: AccessSnapshot,
  request: AccessRequest,
): boolean {
  const units = new Map(snapshot.units.map((u) => [u.slug, u]));
  if (
    uniqueSorted(request.unitSlugs).some(
      (slug) => units.get(slug)?.available !== true,
    )
  ) {
    return false;
  }
  const scenarios = new Map(
    snapshot.scenarios.map((s) => [`${s.unitSlug}/${s.slug}`, s]),
  );
  if (
    (request.scenarioRefs ?? []).some(
      (ref) => scenarios.get(`${ref.unitSlug}/${ref.scenarioSlug}`)?.available !== true,
    )
  ) {
    return false;
  }
  const banners = new Map(snapshot.banners.map((b) => [b.id, b]));
  if (
    uniqueSorted(request.bannerIds).some(
      (id) => banners.get(id)?.available !== true,
    )
  ) {
    return false;
  }
  const results = new Map(snapshot.results.map((r) => [r.sessionSlug, r]));
  if (
    uniqueSorted(request.resultSlugs).some(
      (slug) => results.get(slug)?.available !== true,
    )
  ) {
    return false;
  }
  return true;
}

const inflight = new Map<string, Promise<AccessSnapshot>>();

const TRANSIENT_ACCESS_STATUS = new Set([408, 500, 502, 503, 504]);

async function fetchAccessOnce(
  query: string,
  signal?: AbortSignal,
): Promise<AccessSnapshot> {
  try {
    const { data } = await requestJson<AccessSnapshot>(
      `/api/v1/me/access${query}`,
      { signal },
    );
    return data;
  } catch (error) {
    const transient =
      (error instanceof ApiProblemError &&
        TRANSIENT_ACCESS_STATUS.has(error.status)) ||
      (error instanceof TypeError && error.name !== 'AbortError');
    if (!transient || signal?.aborted) throw error;
    // At most one transient retry, honoring Retry-After when present.
    let delayMs = 500;
    if (error instanceof ApiProblemError) {
      const raw = error.headers?.get('retry-after');
      const seconds = raw ? Number(raw) : NaN;
      if (Number.isFinite(seconds) && seconds >= 0) {
        delayMs = Math.min(seconds * 1000, 30_000);
      }
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, delayMs);
      const onAbort = () => {
        clearTimeout(timer);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      if (signal) {
        if (signal.aborted) onAbort();
        else signal.addEventListener('abort', onAbort, { once: true });
      }
    });
    const { data } = await requestJson<AccessSnapshot>(
      `/api/v1/me/access${query}`,
      { signal },
    );
    return data;
  }
}

/**
 * Fresh authoritative access/version validation. Never cached across mounts;
 * concurrent identical requests may share one in-flight HTTP call only.
 */
export async function fetchAccessSnapshot(
  request: AccessRequest,
  init?: { signal?: AbortSignal },
): Promise<AccessSnapshot> {
  const query = buildAccessQuery(request);
  const existing = inflight.get(query);
  if (existing) {
    if (!init?.signal) return existing;
    return await raceAbort(existing, init.signal);
  }
  const promise = fetchAccessOnce(query, init?.signal).finally(() => {
    inflight.delete(query);
  });
  inflight.set(query, promise);
  return promise;
}

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}
