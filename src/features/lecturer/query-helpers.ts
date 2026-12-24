import type { QueryClient } from '@tanstack/react-query';
import {
  invalidateTargets,
  type InvalidationTarget,
  type QueryScope,
} from '@/lib/query/invalidation';

/**
 * Runs an authoritative mutation and invalidates its dependents only after the
 * mutation succeeds. A failed mutation leaves every cache untouched.
 */
export async function invalidateAfterMutation(
  client: QueryClient,
  scope: QueryScope,
  targets: ReadonlyArray<InvalidationTarget>,
  mutation: () => Promise<void>,
): Promise<void> {
  await mutation();
  await invalidateTargets(client, scope, targets);
}
