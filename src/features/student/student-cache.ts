import type { QueryClient } from '@tanstack/react-query';
import { invalidateTargets } from '@/lib/query/invalidation';

/**
 * Targeted invalidation after an authoritative student session mutation
 * (finish, cancel, or a terminal status observed from polling/realtime).
 * `result` fans out to result summary, history, dashboard/projection and both
 * statistics families, so every read view sees the new state on next mount.
 */
export function invalidateStudentSessionCaches(
  client: QueryClient,
  profileSlug: string,
  sessionSlug?: string | null,
): Promise<void> {
  return invalidateTargets(client, { profileSlug, role: 'student' }, [
    { resource: 'result', sessionSlug: sessionSlug ?? undefined },
  ]);
}

/** Fire-and-forget variant for UI success paths that must not block. */
export function notifyStudentSessionMutation(
  client: QueryClient,
  profileSlug: string,
  sessionSlug?: string | null,
): void {
  void invalidateStudentSessionCaches(client, profileSlug, sessionSlug);
}
