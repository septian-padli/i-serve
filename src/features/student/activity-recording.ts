/** Stable ownership key for one student activity session. */
export function recordingScopeKey(
  profileSlug: string,
  sessionSlug: string,
): string {
  return `${profileSlug}:${sessionSlug}`;
}

export interface StoredRecordingOwner {
  readonly scope: string;
  readonly position: number;
}

/**
 * A local recording is usable only for the exact profile/session scope and
 * question slot that produced it.
 */
export function isStoredRecordingOwnedBy(
  recording: StoredRecordingOwner,
  scope: string | null,
  position: number,
): boolean {
  return (
    scope !== null &&
    recording.scope === scope &&
    recording.position === position
  );
}
