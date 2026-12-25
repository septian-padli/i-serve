'use client';

import * as React from 'react';
import type { AccessValidationContext } from './access-batch-context';

/**
 * Provider-owned authorization scope for the current account, role, session
 * mount and navigation visit. Hooks add their own fresh-validation trigger.
 */
export interface AccessValidationScope {
  readonly profileSlug: string;
  readonly role: 'student' | 'lecturer';
  readonly sessionGeneration: string;
  readonly navigationKey: string;
}

export const AccessValidationScopeContext =
  React.createContext<AccessValidationScope | null>(null);

/**
 * Returns the batching context for the current validation attempt, or
 * `undefined` outside the authenticated provider (where the client falls back
 * to a plain fresh request). The trigger is the caller's own attempt counter.
 */
export function useAccessValidationContext(
  trigger = 0,
): AccessValidationContext | undefined {
  const scope = React.useContext(AccessValidationScopeContext);
  return React.useMemo(
    () => (scope ? { ...scope, trigger } : undefined),
    [scope, trigger],
  );
}
