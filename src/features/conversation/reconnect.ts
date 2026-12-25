/** Bounded automatic reconnect for a dropped realtime session. */
export function createReconnectController(options: {
  attempt: () => Promise<void>;
  onAttempt: (attempt: number) => void;
  onGiveUp: () => void;
  /** Delay before each attempt; the length is the maximum number of attempts. */
  delaysMs?: readonly number[];
  readyTimeoutMs?: number;
}): {
  connectionLost(): void;
  connected(): void;
  retry(): void;
  stop(): void;
} {
  const delays = options.delaysMs ?? [1000, 3000, 6000];
  const readyTimeoutMs = options.readyTimeoutMs ?? 10_000;

  let state: 'idle' | 'waiting' | 'attempting' | 'gaveUp' | 'stopped' = 'idle';
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Invalidates late results from an earlier attempt.
  let generation = 0;

  function reset(next: 'idle' | 'stopped'): void {
    clearTimeout(timer);
    generation += 1;
    attempts = 0;
    state = next;
  }

  function schedule(): void {
    clearTimeout(timer);
    if (attempts >= delays.length) {
      state = 'gaveUp';
      options.onGiveUp();
      return;
    }
    state = 'waiting';
    timer = setTimeout(run, delays[attempts]);
  }

  function fail(failed: number): void {
    if (failed === generation && state === 'attempting') schedule();
  }

  function run(): void {
    attempts += 1;
    state = 'attempting';
    const current = ++generation;
    timer = setTimeout(() => fail(current), readyTimeoutMs);
    options.onAttempt(attempts);
    if (current !== generation) return; // stopped from within onAttempt
    options.attempt().catch(() => fail(current));
  }

  return {
    connectionLost() {
      if (state === 'idle') schedule();
      else if (state === 'attempting') fail(generation);
    },
    connected() {
      if (state !== 'stopped') reset('idle');
    },
    retry() {
      reset('idle');
      schedule();
    },
    stop() {
      reset('stopped');
    },
  };
}
