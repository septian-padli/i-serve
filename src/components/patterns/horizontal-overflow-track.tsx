'use client';

import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export interface HorizontalOverflowTrackProps {
  ariaLabel: string;
  role?: 'toolbar' | 'region';
  ariaOrientation?: 'horizontal';
  tabIndex?: number;
  hideCuesOnDesktop?: boolean;
  desktopWrap?: boolean;
  className?: string;
  scrollerClassName?: string;
  children: React.ReactNode;
}

/**
 * Scrollable horizontal track that shows left/right fade and edge cues
 * whenever its contents overflow horizontally.
 */
export function HorizontalOverflowTrack({
  ariaLabel,
  role = 'toolbar',
  ariaOrientation,
  tabIndex,
  hideCuesOnDesktop = false,
  desktopWrap = false,
  className,
  scrollerClassName,
  children,
}: HorizontalOverflowTrackProps) {
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const [cue, setCue] = React.useState<{ left: boolean; right: boolean }>({
    left: false,
    right: false,
  });

  const updateScrollCue = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 2;
    const right = maxScroll > 2 && el.scrollLeft < maxScroll - 2;
    setCue((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right },
    );
  }, []);

  React.useEffect(() => {
    updateScrollCue();
    const el = scrollRef.current;
    if (!el) return;

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(updateScrollCue)
        : null;
    observer?.observe(el);
    if (el.firstElementChild) {
      observer?.observe(el.firstElementChild);
    }
    window.addEventListener('resize', updateScrollCue);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateScrollCue);
    };
  }, [updateScrollCue]);

  return (
    <div
      className={cn(
        'relative min-w-0 max-w-full overflow-clip rounded-[var(--radius-md)] border border-border bg-muted/50 shadow-[var(--shadow-surface)]',
        desktopWrap && 'lg:overflow-visible',
        className,
      )}
    >
      <div
        ref={scrollRef}
        role={role}
        aria-label={ariaLabel}
        aria-orientation={ariaOrientation}
        tabIndex={tabIndex}
        onScroll={updateScrollCue}
        className={cn(
          'max-w-full overflow-x-auto overscroll-x-contain p-1.5',
          desktopWrap && 'lg:overflow-visible',
          scrollerClassName,
        )}
      >
        {children}
      </div>

      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-card via-card/75 to-transparent transition-opacity duration-200',
          hideCuesOnDesktop && 'lg:hidden',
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
          'pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-card via-card/75 to-transparent transition-opacity duration-200',
          hideCuesOnDesktop && 'lg:hidden',
          cue.right ? 'opacity-100' : 'opacity-0',
        )}
        style={{
          boxShadow:
            'inset -12px 0 16px -10px color-mix(in srgb, var(--foreground) 22%, transparent)',
        }}
      />
    </div>
  );
}
