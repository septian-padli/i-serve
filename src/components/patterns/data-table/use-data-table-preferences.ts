'use client';

import * as React from 'react';

const STORAGE_PREFIX = 'iserve:table-prefs';

interface StoredPreferences {
  version: number;
  hidden: string[];
}

export interface UseDataTablePreferencesOptions {
  tableId: string;
  version?: number;
  hideableColumnIds: readonly string[];
  requiredColumnIds?: readonly string[];
}

function storageKey(tableId: string): string {
  return `${STORAGE_PREFIX}:${tableId}`;
}

function sanitizeHidden(
  value: unknown,
  version: number,
  expectedVersion: number,
  hideable: ReadonlySet<string>,
  required: ReadonlySet<string>,
): Record<string, boolean> {
  if (!value || typeof value !== 'object') return {};
  const record = value as Partial<StoredPreferences>;
  if (record.version !== expectedVersion) return {};
  if (!Array.isArray(record.hidden)) return {};
  const visibility: Record<string, boolean> = {};
  for (const id of record.hidden) {
    if (typeof id === 'string' && hideable.has(id) && !required.has(id)) {
      visibility[id] = false;
    }
  }
  return visibility;
}

/**
 * Local column visibility preferences. Never stores row data. Invalid JSON,
 * stale versions, removed columns and required columns are recovered safely.
 */
export function useDataTablePreferences({
  tableId,
  version = 1,
  hideableColumnIds,
  requiredColumnIds = [],
}: UseDataTablePreferencesOptions): {
  columnVisibility: Record<string, boolean>;
  setColumnVisibility: (
    updater:
      | Record<string, boolean>
      | ((previous: Record<string, boolean>) => Record<string, boolean>),
  ) => void;
} {
  const hideable = React.useMemo(
    () => new Set(hideableColumnIds),
    [hideableColumnIds],
  );
  const required = React.useMemo(
    () => new Set(requiredColumnIds),
    [requiredColumnIds],
  );
  const [columnVisibility, setColumnVisibilityState] = React.useState<
    Record<string, boolean>
  >({});

  React.useEffect(() => {
    if (!tableId) return;
    const timer = setTimeout(() => {
      try {
        if (typeof window === 'undefined' || !window.localStorage) return;
        const raw = window.localStorage.getItem(storageKey(tableId));
        if (!raw) return;
        const parsed: unknown = JSON.parse(raw);
        setColumnVisibilityState(
          sanitizeHidden(parsed, version, version, hideable, required),
        );
      } catch {
        // Missing storage, quota errors or invalid JSON fall back to defaults.
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [hideable, required, tableId, version]);

  const setColumnVisibility = React.useCallback(
    (
      updater:
        | Record<string, boolean>
        | ((previous: Record<string, boolean>) => Record<string, boolean>),
    ) => {
      setColumnVisibilityState((previous) => {
        const next =
          typeof updater === 'function' ? updater(previous) : updater;
        const cleaned: Record<string, boolean> = {};
        const hidden: string[] = [];
        for (const [id, visible] of Object.entries(next)) {
          if (!hideable.has(id)) continue;
          if (required.has(id)) continue;
          if (!visible) {
            cleaned[id] = false;
            hidden.push(id);
          }
        }
        if (!tableId) return cleaned;
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            const payload: StoredPreferences = { version, hidden };
            window.localStorage.setItem(
              storageKey(tableId),
              JSON.stringify(payload),
            );
          }
        } catch {
          // Storage may be unavailable; keep in-memory state.
        }
        return cleaned;
      });
    },
    [hideable, required, tableId, version],
  );

  return { columnVisibility, setColumnVisibility };
}
