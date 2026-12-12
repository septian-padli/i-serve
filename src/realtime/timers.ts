export class SessionTimers {
  private helloTimer: ReturnType<typeof setTimeout> | null = null;
  private inactivityTimer: ReturnType<typeof setTimeout> | null = null;
  private maxDurationTimer: ReturnType<typeof setTimeout> | null = null;
  private authRecheckInterval: ReturnType<typeof setInterval> | null = null;

  startHelloTimer(timeoutMs: number, onTimeout: () => void): void {
    this.clearHelloTimer();
    this.helloTimer = setTimeout(onTimeout, timeoutMs);
  }

  clearHelloTimer(): void {
    if (this.helloTimer !== null) {
      clearTimeout(this.helloTimer);
      this.helloTimer = null;
    }
  }

  resetInactivityTimer(limitMs: number | null, onInactivity: () => void): void {
    if (this.inactivityTimer !== null) {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = null;
    }
    if (limitMs !== null && limitMs > 0) {
      this.inactivityTimer = setTimeout(onInactivity, limitMs);
    }
  }

  startMaxDurationTimer(limitMs: number | null, onLimit: () => void): void {
    if (this.maxDurationTimer !== null) {
      clearTimeout(this.maxDurationTimer);
      this.maxDurationTimer = null;
    }
    if (limitMs !== null && limitMs > 0) {
      this.maxDurationTimer = setTimeout(onLimit, limitMs);
    }
  }

  startAuthRecheck(intervalMs: number, onCheck: () => void): void {
    if (this.authRecheckInterval !== null) {
      clearInterval(this.authRecheckInterval);
      this.authRecheckInterval = null;
    }
    if (intervalMs > 0) {
      this.authRecheckInterval = setInterval(onCheck, intervalMs);
    }
  }

  clearAll(): void {
    this.clearHelloTimer();
    if (this.inactivityTimer !== null) {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = null;
    }
    if (this.maxDurationTimer !== null) {
      clearTimeout(this.maxDurationTimer);
      this.maxDurationTimer = null;
    }
    if (this.authRecheckInterval !== null) {
      clearInterval(this.authRecheckInterval);
      this.authRecheckInterval = null;
    }
  }
}
