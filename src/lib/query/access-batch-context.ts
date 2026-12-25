/**
 * Identity of one fresh authorization validation context. A validation may
 * only join a batch carrying the same context: same authenticated account and
 * role, same provider/session generation, same current navigation visit and
 * same fresh-validation trigger.
 *
 * Completed authorizations are never reused across contexts; this key only
 * partitions queued work that is already fresh for the current navigation.
 */
export interface AccessValidationContext {
  readonly profileSlug: string;
  readonly role: 'student' | 'lecturer';
  readonly sessionGeneration: string;
  readonly navigationKey: string;
  readonly trigger: number;
}

export function accessBatchScopeKey(context: AccessValidationContext): string {
  return [
    context.profileSlug,
    context.role,
    context.sessionGeneration,
    context.navigationKey,
    String(context.trigger),
  ].join('\u0000');
}
