'use client';

import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export interface TabItem {
  id: string;
  label: string;
  badge?: React.ReactNode;
  disabled?: boolean;
  content: React.ReactNode;
}

export interface TabsProps {
  items: readonly TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  ariaLabel: string;
  /** Rendered beside the tab list on wide viewports, above it on narrow ones. */
  header?: React.ReactNode;
  className?: string;
  panelClassName?: string;
}

/**
 * WAI-ARIA tablist with roving focus, arrow-key navigation, single-row
 * horizontal scrolling on narrow viewports, and non-color selection indicators.
 */
export function Tabs({
  items,
  value,
  defaultValue,
  onValueChange,
  ariaLabel,
  header,
  className,
  panelClassName,
}: TabsProps) {
  const firstEnabledId =
    items.find((item) => !item.disabled)?.id ?? items[0]?.id ?? '';
  const [internalValue, setInternalValue] = React.useState(
    defaultValue ?? firstEnabledId,
  );
  const selectedId = value ?? internalValue;
  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const baseId = React.useId();

  const selectTab = (nextId: string) => {
    if (value === undefined) {
      setInternalValue(nextId);
    }
    onValueChange?.(nextId);
    const node = tabRefs.current[nextId];
    node?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const handleKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    const enabledIndexes = items
      .map((item, idx) => (!item.disabled ? idx : -1))
      .filter((idx) => idx !== -1);
    if (enabledIndexes.length === 0) {
      return;
    }

    const pos = enabledIndexes.indexOf(currentIndex);
    let targetIndex: number | null = null;

    switch (event.key) {
      case 'ArrowRight':
        targetIndex = enabledIndexes[(pos + 1) % enabledIndexes.length] ?? null;
        break;
      case 'ArrowLeft':
        targetIndex =
          enabledIndexes[
            (pos - 1 + enabledIndexes.length) % enabledIndexes.length
          ] ?? null;
        break;
      case 'Home':
        targetIndex = enabledIndexes[0] ?? null;
        break;
      case 'End':
        targetIndex = enabledIndexes[enabledIndexes.length - 1] ?? null;
        break;
      default:
        return;
    }

    if (targetIndex === null) {
      return;
    }

    event.preventDefault();
    const targetItem = items[targetIndex];
    if (!targetItem) {
      return;
    }
    selectTab(targetItem.id);
    tabRefs.current[targetItem.id]?.focus();
  };

  const tabList = (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex gap-1 overflow-x-auto rounded-full bg-muted p-1"
    >
      {items.map((item, index) => {
        const isSelected = item.id === selectedId;
        const tabId = `${baseId}-tab-${item.id}`;
        const panelId = `${baseId}-panel-${item.id}`;

        return (
          <button
            key={item.id}
            ref={(node) => {
              tabRefs.current[item.id] = node;
            }}
            id={tabId}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-controls={panelId}
            disabled={item.disabled}
            tabIndex={isSelected ? 0 : -1}
            onClick={() => selectTab(item.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              'relative inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm transition-colors duration-150 sm:min-h-9',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              'disabled:cursor-not-allowed disabled:opacity-50',
              isSelected
                ? 'bg-card font-semibold text-foreground shadow-[var(--shadow-surface)]'
                : 'font-medium text-muted-foreground hover:bg-card/60 hover:text-foreground',
            )}
          >
            <span>{item.label}</span>
            {item.badge}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className={cn('space-y-4', className)}>
      {header ? (
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">{header}</div>
          {tabList}
        </div>
      ) : (
        tabList
      )}

      {items.map((item) => {
        const isSelected = item.id === selectedId;
        const tabId = `${baseId}-tab-${item.id}`;
        const panelId = `${baseId}-panel-${item.id}`;

        return (
          <div
            key={item.id}
            id={panelId}
            role="tabpanel"
            aria-labelledby={tabId}
            hidden={!isSelected}
            tabIndex={isSelected ? 0 : undefined}
            className={cn(
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              panelClassName,
            )}
          >
            {isSelected ? item.content : null}
          </div>
        );
      })}
    </div>
  );
}
