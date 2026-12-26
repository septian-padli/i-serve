'use client';

import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export interface TabItem {
  id: string;
  label: string;
  badge?: React.ReactNode;
  disabled?: boolean;
  tone?: TabsTone;
  content: React.ReactNode;
}

export type TabsTone = 'default' | 'secondary' | 'lavender' | 'mint' | 'peach';

export interface TabsProps {
  items: readonly TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  ariaLabel: string;
  /** Rendered beside the tab list on wide viewports, above it on narrow ones. */
  header?: React.ReactNode;
  tone?: TabsTone;
  className?: string;
  panelClassName?: string;
}

const TAB_INDICATOR_TONE_CLASSES: Record<TabsTone, string> = {
  default: 'border-transparent bg-secondary shadow-[var(--shadow-surface)]',
  secondary: 'border-transparent bg-secondary shadow-[var(--shadow-surface)]',
  lavender:
    'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation)] shadow-[var(--shadow-surface)]',
  mint: 'border-[var(--activity-ai-line)] bg-[var(--activity-ai)] shadow-[var(--shadow-surface)]',
  peach:
    'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab)] shadow-[var(--shadow-surface)]',
};

const TAB_ACTIVE_TEXT_TONE_CLASSES: Record<TabsTone, string> = {
  default: 'border-transparent font-semibold text-secondary-foreground',
  secondary: 'border-transparent font-semibold text-secondary-foreground',
  lavender:
    'border-transparent font-semibold text-[var(--activity-conversation-ink)]',
  mint: 'border-transparent font-semibold text-[var(--activity-ai-ink)]',
  peach: 'border-transparent font-semibold text-[var(--activity-vocab-ink)]',
};

const TAB_ACTIVE_FALLBACK_CLASSES: Record<TabsTone, string> = {
  default: cn(
    TAB_INDICATOR_TONE_CLASSES.default,
    'font-semibold text-secondary-foreground',
  ),
  secondary: cn(
    TAB_INDICATOR_TONE_CLASSES.secondary,
    'font-semibold text-secondary-foreground',
  ),
  lavender: cn(
    TAB_INDICATOR_TONE_CLASSES.lavender,
    'font-semibold text-[var(--activity-conversation-ink)]',
  ),
  mint: cn(
    TAB_INDICATOR_TONE_CLASSES.mint,
    'font-semibold text-[var(--activity-ai-ink)]',
  ),
  peach: cn(
    TAB_INDICATOR_TONE_CLASSES.peach,
    'font-semibold text-[var(--activity-vocab-ink)]',
  ),
};

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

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
  tone = 'secondary',
  className,
  panelClassName,
}: TabsProps) {
  const firstEnabledId =
    items.find((item) => !item.disabled)?.id ?? items[0]?.id ?? '';
  const [internalValue, setInternalValue] = React.useState(
    defaultValue ?? firstEnabledId,
  );
  const selectedId = value ?? internalValue;
  const activeTone = items.find((item) => item.id === selectedId)?.tone ?? tone;
  const tablistRef = React.useRef<HTMLDivElement | null>(null);
  const tabRefs = React.useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = React.useState<{
    left: number;
    width: number;
  } | null>(null);
  const [cue, setCue] = React.useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });
  const baseId = React.useId();

  const updateScrollCue = React.useCallback(() => {
    const el = tablistRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 2;
    const right = maxScroll > 2 && el.scrollLeft < maxScroll - 2;
    setCue((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right },
    );
  }, []);

  const updateIndicator = React.useCallback(() => {
    const list = tablistRef.current;
    const activeNode = tabRefs.current[selectedId];
    if (!list || !activeNode) {
      setIndicator(null);
      return;
    }
    const nextLeft = activeNode.offsetLeft;
    const nextWidth = activeNode.offsetWidth;
    setIndicator((prev) =>
      prev && prev.left === nextLeft && prev.width === nextWidth
        ? prev
        : { left: nextLeft, width: nextWidth },
    );
  }, [selectedId]);

  useIsomorphicLayoutEffect(() => {
    updateIndicator();
    updateScrollCue();
    if (typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver(() => {
      updateIndicator();
      updateScrollCue();
    });
    if (tablistRef.current) {
      observer.observe(tablistRef.current);
    }
    const activeNode = tabRefs.current[selectedId];
    if (activeNode) {
      observer.observe(activeNode);
    }
    window.addEventListener('resize', updateScrollCue);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateScrollCue);
    };
  }, [updateIndicator, updateScrollCue, selectedId, items]);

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
    <div className="relative w-fit max-w-full overflow-clip rounded-full border border-border bg-muted shadow-[var(--shadow-surface)] transition-colors duration-300">
      <div
        ref={tablistRef}
        role="tablist"
        aria-label={ariaLabel}
        onScroll={updateScrollCue}
        className="relative flex gap-1 overflow-x-auto overscroll-x-contain p-1"
      >
        {indicator ? (
          <span
            aria-hidden="true"
            style={{
              transform: `translateX(${indicator.left}px)`,
              width: `${indicator.width}px`,
            }}
            className={cn(
              'pointer-events-none absolute top-1 bottom-1 left-0 rounded-full border transition-[transform,width,background-color,border-color,box-shadow] duration-300 ease-out',
              TAB_INDICATOR_TONE_CLASSES[activeTone],
            )}
          />
        ) : null}
        {items.map((item, index) => {
          const isSelected = item.id === selectedId;
          const itemTone = item.tone ?? tone;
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
                'relative z-10 inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-xs transition-colors duration-300 sm:min-h-9',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                'disabled:cursor-not-allowed disabled:opacity-50',
                isSelected
                  ? indicator
                    ? TAB_ACTIVE_TEXT_TONE_CLASSES[itemTone]
                    : TAB_ACTIVE_FALLBACK_CLASSES[itemTone]
                  : 'border-transparent font-medium text-muted-foreground hover:bg-card/50 hover:text-foreground',
              )}
            >
              <span>{item.label}</span>
              {item.badge}
            </button>
          );
        })}
      </div>

      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-0 left-0 z-20 w-8 bg-gradient-to-r from-card via-card/75 to-transparent transition-opacity duration-200',
          cue.left ? 'opacity-100' : 'opacity-0',
        )}
        style={{
          boxShadow:
            'inset 12px 0 16px -10px color-mix(in srgb, var(--foreground) 22%, transparent)',
        }}
      />
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-0 right-0 z-20 w-8 bg-gradient-to-l from-card via-card/75 to-transparent transition-opacity duration-200',
          cue.right ? 'opacity-100' : 'opacity-0',
        )}
        style={{
          boxShadow:
            'inset -12px 0 16px -10px color-mix(in srgb, var(--foreground) 22%, transparent)',
        }}
      />
    </div>
  );

  return (
    <div className={cn('space-y-4', className)}>
      {header ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
