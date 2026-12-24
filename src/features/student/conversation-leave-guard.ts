export interface LeaveGuardHistory {
  pushState(data: unknown, unused: string, url?: string | URL | null): void;
}

/**
 * A back/forward gesture has already moved the browser to the real
 * destination. Capture that URL and restore the guard entry at the
 * conversation URL without assuming a fixed history offset.
 */
export function captureLeaveDestination(
  history: LeaveGuardHistory,
  locationHref: string,
  guardState: Record<string, unknown>,
  conversationHref: string,
): string | null {
  history.pushState(guardState, '', conversationHref);
  return locationHref === conversationHref ? null : locationHref;
}
