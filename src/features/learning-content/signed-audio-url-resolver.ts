import type { AccessUrlResult } from '../../infrastructure/storage/asset-storage';

const DEFAULT_SAFETY_MARGIN_MS = 60_000;
const DEFAULT_MAX_ENTRIES = 512;

type SignedUrlCacheEntry = {
  url: string;
  expiresAtMs: number;
  contentType: string;
};

type SignedUrlResolverOptions = {
  now?: () => number;
  safetyMarginMs?: number;
  maxEntries?: number;
};

/**
 * Bounded in-memory cache of scoped read URLs. It never persists or logs URLs.
 * A cached URL is reused only while the same identity/scope/object key/revision
 * policy key matches and more than the safety margin remains before expiry.
 */
export class SignedReadUrlResolver {
  private readonly entries = new Map<string, SignedUrlCacheEntry>();
  private readonly inFlight = new Map<string, Promise<AccessUrlResult>>();
  private readonly now: () => number;
  private readonly safetyMarginMs: number;
  private readonly maxEntries: number;

  constructor(options: SignedUrlResolverOptions = {}) {
    this.now = options.now ?? Date.now;
    this.safetyMarginMs = options.safetyMarginMs ?? DEFAULT_SAFETY_MARGIN_MS;
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  }

  async resolve(
    key: string,
    signer: () => Promise<AccessUrlResult>,
  ): Promise<AccessUrlResult> {
    const now = this.now();
    const cached = this.entries.get(key);
    if (cached && cached.expiresAtMs - now > this.safetyMarginMs) {
      this.entries.delete(key);
      this.entries.set(key, cached);
      return {
        url: cached.url,
        expiresAt: new Date(cached.expiresAtMs),
        contentType: cached.contentType,
      };
    }
    if (cached) this.entries.delete(key);
    const pending = this.inFlight.get(key);
    if (pending) return pending;
    const created = signer()
      .then((result) => {
        const expiresAtMs = result.expiresAt.getTime();
        if (expiresAtMs - this.now() > this.safetyMarginMs) {
          this.entries.set(key, {
            url: result.url,
            expiresAtMs,
            contentType: result.contentType,
          });
          this.evictOverflow();
        }
        return result;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });
    this.inFlight.set(key, created);
    return created;
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  private evictOverflow(): void {
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}

/**
 * Builds an opaque cache key from all authorization and object revision inputs.
 * Any change produces a miss and a fresh signer invocation.
 */
export function buildSignedReadUrlKey(input: {
  policyVersion: string;
  scope: string;
  studentId: string;
  assetId: string;
  objectKey: string;
  contentType: string;
}): string {
  return JSON.stringify([
    input.policyVersion,
    input.scope,
    input.studentId,
    input.assetId,
    input.objectKey,
    input.contentType,
  ]);
}

export const SCOPED_AUDIO_URL_POLICY_VERSION = 'scoped-audio-v1';
export const SCOPED_AUDIO_URL_SAFETY_MARGIN_MS = DEFAULT_SAFETY_MARGIN_MS;

export const scopedAudioUrlResolver = new SignedReadUrlResolver();
