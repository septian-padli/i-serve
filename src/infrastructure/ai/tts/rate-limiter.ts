import { TtsProviderError } from './types';

export interface TtsQuotaGateOptions {
  requestsPerMinute: number;
  maxQueueWaitMs: number;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}

/**
 * Process-local quota gate for speech synthesis. It admits at most one live
 * provider call at a time and spaces request starts to the configured rate.
 *
 * A caller is rejected immediately with a retryable quota failure when another
 * request is in flight or when the spacing wait would exceed `maxQueueWaitMs`.
 * Nothing queues behind an in-flight request, so a database transaction can
 * never wait for a provider call it did not start.
 *
 * The gate is per process. Deployments with multiple application processes
 * must configure each process for a fraction of the provider project quota.
 */
export class TtsQuotaGate {
  private readonly intervalMs: number;
  private readonly maxQueueWaitMs: number;
  private readonly now: () => number;
  private readonly sleep: (milliseconds: number) => Promise<void>;
  private inFlight = false;
  private nextStartAt = 0;

  constructor(options: TtsQuotaGateOptions) {
    if (
      !Number.isInteger(options.requestsPerMinute) ||
      options.requestsPerMinute < 1
    ) {
      throw new Error('requestsPerMinute must be a positive integer');
    }
    if (
      !Number.isInteger(options.maxQueueWaitMs) ||
      options.maxQueueWaitMs < 0
    ) {
      throw new Error('maxQueueWaitMs must be a non-negative integer');
    }
    this.intervalMs = Math.ceil(60_000 / options.requestsPerMinute);
    this.maxQueueWaitMs = options.maxQueueWaitMs;
    this.now = options.now ?? Date.now;
    this.sleep =
      options.sleep ??
      ((milliseconds) => {
        const { promise, resolve } = Promise.withResolvers<void>();
        setTimeout(resolve, milliseconds);
        return promise;
      });
  }

  run<T>(operation: () => Promise<T>): Promise<T> {
    if (this.inFlight) {
      return Promise.reject(
        new TtsProviderError(
          'quota_unavailable',
          'TTS provider quota is currently unavailable',
          {
            retryAfterSeconds: Math.max(1, Math.ceil(this.intervalMs / 1000)),
            upstreamAttempted: false,
          },
        ),
      );
    }
    const waitMs = Math.max(0, this.nextStartAt - this.now());
    if (waitMs > this.maxQueueWaitMs) {
      return Promise.reject(
        new TtsProviderError(
          'quota_unavailable',
          'TTS provider quota is currently unavailable',
          {
            retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
            upstreamAttempted: false,
          },
        ),
      );
    }
    this.inFlight = true;
    this.nextStartAt = this.now() + waitMs + this.intervalMs;
    return (async () => {
      try {
        if (waitMs > 0) {
          await this.sleep(waitMs);
        }
        return await operation();
      } finally {
        this.inFlight = false;
      }
    })();
  }
}
