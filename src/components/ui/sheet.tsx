'use client';

import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from './button';

export type SheetSide = 'left' | 'right' | 'top';

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  headerSlot?: React.ReactNode;
  closeLabel?: string;
  locale?: UiLocale;
  side?: SheetSide;
  className?: string;
  children: React.ReactNode;
}

const SHEET_SIDE_CLASSES: Record<SheetSide, string> = {
  left: 'inset-y-0 left-0 right-auto h-dvh max-h-dvh w-[min(20rem,88vw)] rounded-r-[var(--radius-panel)] border-r touch-pan-y',
  right:
    'inset-y-0 left-auto right-0 h-dvh max-h-dvh w-[min(20rem,88vw)] rounded-l-[var(--radius-panel)] border-l touch-pan-y',
  top: 'inset-x-0 top-0 bottom-auto h-auto max-h-[85dvh] w-full max-w-none rounded-b-[var(--radius-panel)] border-b',
};

const SWIPE_SLOP_PX = 8;
const SWIPE_CLOSE_MIN_PX = 72;
const SWIPE_CLOSE_MAX_THRESHOLD_PX = 110;
const SWIPE_CLOSE_RATIO = 0.3;
const SWIPE_FLICK_MIN_PX = 24;
const SWIPE_FLICK_VELOCITY_PX_PER_MS = 0.45;
const SWIPE_ANIMATION_MS = 180;
const SHEET_CLOSE_ANIMATION_MS = 200;

function prefersReducedMotionNow(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function clampSheetSwipeOffset(
  side: SheetSide,
  deltaX: number,
  deltaY: number,
): number {
  switch (side) {
    case 'right':
      return Math.max(0, deltaX);
    case 'left':
      return Math.min(0, deltaX);
    case 'top':
      return Math.min(0, deltaY);
  }
}

export function shouldDismissSheetSwipe(input: {
  side: SheetSide;
  deltaX: number;
  deltaY: number;
  panelSizePx: number;
  velocityPxPerMs: number;
}): { dismiss: boolean; offsetPx: number } {
  const offsetPx = clampSheetSwipeOffset(
    input.side,
    input.deltaX,
    input.deltaY,
  );
  const absOffset = Math.abs(offsetPx);
  const safeSize = Math.max(0, input.panelSizePx);
  const distanceThreshold = Math.max(
    SWIPE_CLOSE_MIN_PX,
    Math.min(SWIPE_CLOSE_MAX_THRESHOLD_PX, safeSize * SWIPE_CLOSE_RATIO),
  );
  const isFlick =
    absOffset >= SWIPE_FLICK_MIN_PX &&
    input.velocityPxPerMs >= SWIPE_FLICK_VELOCITY_PX_PER_MS;

  return {
    dismiss: absOffset >= distanceThreshold || isFlick,
    offsetPx,
  };
}

function formatSwipeTransform(side: SheetSide, offsetPx: number): string {
  if (side === 'top') {
    return `translate3d(0, ${offsetPx}px, 0)`;
  }
  return `translate3d(${offsetPx}px, 0, 0)`;
}

function formatDismissTargetTransform(side: SheetSide): string {
  switch (side) {
    case 'right':
      return 'translate3d(100%, 0, 0)';
    case 'left':
      return 'translate3d(-100%, 0, 0)';
    case 'top':
      return 'translate3d(0, -100%, 0)';
  }
}

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  headerSlot,
  closeLabel,
  locale = 'en',
  side = 'left',
  className,
  children,
}: SheetProps) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const pressedOutsideRef = React.useRef(false);
  const closingRef = React.useRef(false);
  const closeAnimTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const titleId = React.useId();
  const descriptionId = React.useId();

  const clearCloseTimer = React.useCallback(() => {
    if (closeAnimTimerRef.current !== null) {
      clearTimeout(closeAnimTimerRef.current);
      closeAnimTimerRef.current = null;
    }
  }, []);

  const clearClosingState = React.useCallback(() => {
    closingRef.current = false;
    const dialog = dialogRef.current;
    if (dialog) {
      delete dialog.dataset.state;
    }
  }, []);

  const resetDialogTransform = React.useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.style.transition = '';
    dialog.style.transform = '';
  }, []);

  const requestClose = React.useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open || closingRef.current) {
      return;
    }

    clearCloseTimer();

    if (prefersReducedMotionNow()) {
      clearClosingState();
      resetDialogTransform();
      dialog.close();
      return;
    }

    closingRef.current = true;
    resetDialogTransform();
    dialog.dataset.state = 'closing';
    closeAnimTimerRef.current = setTimeout(() => {
      closeAnimTimerRef.current = null;
      clearClosingState();
      resetDialogTransform();
      if (dialog.open) {
        dialog.close();
      }
    }, SHEET_CLOSE_ANIMATION_MS);
  }, [clearCloseTimer, clearClosingState, resetDialogTransform]);

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open) {
      if (closingRef.current) {
        clearCloseTimer();
        clearClosingState();
        resetDialogTransform();
      }
      if (!dialog.open) {
        clearCloseTimer();
        clearClosingState();
        resetDialogTransform();
        dialog.showModal();
      }
    } else if (dialog.open && !closingRef.current) {
      requestClose();
    }
  }, [
    clearCloseTimer,
    clearClosingState,
    open,
    requestClose,
    resetDialogTransform,
  ]);

  React.useEffect(() => {
    return () => {
      clearCloseTimer();
    };
  }, [clearCloseTimer]);

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) {
      return;
    }

    let status: 'idle' | 'pending' | 'dragging' | 'ignored' = 'idle';
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let canSwipeTop = false;
    let activeTouchId: number | null = null;

    const findTrackedTouch = (touches: TouchList): Touch | null => {
      if (activeTouchId === null) return touches[0] ?? null;
      for (let i = 0; i < touches.length; i += 1) {
        if (touches[i]?.identifier === activeTouchId) {
          return touches[i] ?? null;
        }
      }
      return null;
    };

    const handleTouchStart = (event: TouchEvent) => {
      if (closingRef.current || event.touches.length !== 1) {
        status = 'ignored';
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;

      const rect = dialog.getBoundingClientRect();
      const inside =
        touch.clientX >= rect.left &&
        touch.clientX <= rect.right &&
        touch.clientY >= rect.top &&
        touch.clientY <= rect.bottom;

      if (!inside) {
        status = 'ignored';
        return;
      }

      clearCloseTimer();
      activeTouchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = event.timeStamp;
      status = 'pending';

      const body = bodyRef.current;
      const target = event.target as Node | null;
      const startedInsideBody = Boolean(
        body && target && body.contains(target),
      );
      const bodyAtBottom = body
        ? body.scrollTop + body.clientHeight >= body.scrollHeight - 1
        : true;
      canSwipeTop = !startedInsideBody || bodyAtBottom;
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (status === 'idle' || status === 'ignored') {
        return;
      }
      const touch = findTrackedTouch(event.touches);
      if (!touch) return;

      const deltaX = touch.clientX - startX;
      const deltaY = touch.clientY - startY;
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);

      if (status === 'pending') {
        if (Math.max(absX, absY) < SWIPE_SLOP_PX) {
          return;
        }

        if (side === 'right' || side === 'left') {
          const matchesSideDirection =
            side === 'right' ? deltaX > 0 : deltaX < 0;
          if (matchesSideDirection && absX > absY * 1.1) {
            status = 'dragging';
            dialog.style.transition = 'none';
          } else {
            status = 'ignored';
            return;
          }
        } else {
          if (canSwipeTop && deltaY < 0 && absY > absX * 1.1) {
            status = 'dragging';
            dialog.style.transition = 'none';
          } else {
            status = 'ignored';
            return;
          }
        }
      }

      if (status === 'dragging') {
        event.preventDefault();
        const offsetPx = clampSheetSwipeOffset(side, deltaX, deltaY);
        dialog.style.transform = formatSwipeTransform(side, offsetPx);
      }
    };

    const finishTouch = (event: TouchEvent, cancelled: boolean) => {
      if (status !== 'dragging') {
        status = 'idle';
        activeTouchId = null;
        return;
      }

      const touch =
        findTrackedTouch(event.changedTouches) ?? event.changedTouches[0];
      const deltaX = touch ? touch.clientX - startX : 0;
      const deltaY = touch ? touch.clientY - startY : 0;
      const elapsedMs = Math.max(1, event.timeStamp - startTime);
      const rect = dialog.getBoundingClientRect();
      const panelSizePx = side === 'top' ? rect.height : rect.width;
      const offsetPx = clampSheetSwipeOffset(side, deltaX, deltaY);
      const velocityPxPerMs = Math.abs(offsetPx) / elapsedMs;

      const { dismiss } = cancelled
        ? { dismiss: false }
        : shouldDismissSheetSwipe({
            side,
            deltaX,
            deltaY,
            panelSizePx,
            velocityPxPerMs,
          });

      status = 'idle';
      activeTouchId = null;

      const prefersReducedMotion = prefersReducedMotionNow();

      if (dismiss) {
        if (prefersReducedMotion) {
          clearClosingState();
          resetDialogTransform();
          if (dialog.open) dialog.close();
          return;
        }
        closingRef.current = true;
        dialog.dataset.state = 'closing-swipe';
        dialog.style.transition = `transform ${SWIPE_ANIMATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        dialog.style.transform = formatDismissTargetTransform(side);
        clearCloseTimer();
        closeAnimTimerRef.current = setTimeout(() => {
          closeAnimTimerRef.current = null;
          clearClosingState();
          resetDialogTransform();
          if (dialog.open) dialog.close();
        }, SWIPE_ANIMATION_MS);
        return;
      }

      if (prefersReducedMotion) {
        resetDialogTransform();
        return;
      }

      dialog.style.transition = `transform ${SWIPE_ANIMATION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      dialog.style.transform = '';
      clearCloseTimer();
      closeAnimTimerRef.current = setTimeout(() => {
        closeAnimTimerRef.current = null;
        if (dialogRef.current) {
          dialogRef.current.style.transition = '';
        }
      }, SWIPE_ANIMATION_MS);
    };

    const handleTouchEnd = (event: TouchEvent) => finishTouch(event, false);
    const handleTouchCancel = (event: TouchEvent) => finishTouch(event, true);

    dialog.addEventListener('touchstart', handleTouchStart, { passive: true });
    dialog.addEventListener('touchmove', handleTouchMove, { passive: false });
    dialog.addEventListener('touchend', handleTouchEnd, { passive: true });
    dialog.addEventListener('touchcancel', handleTouchCancel, {
      passive: true,
    });

    return () => {
      dialog.removeEventListener('touchstart', handleTouchStart);
      dialog.removeEventListener('touchmove', handleTouchMove);
      dialog.removeEventListener('touchend', handleTouchEnd);
      dialog.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, [clearCloseTimer, clearClosingState, open, resetDialogTransform, side]);

  const handleClose = () => {
    clearCloseTimer();
    clearClosingState();
    resetDialogTransform();
    onOpenChange(false);
  };

  const handleCancel = (event: React.SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    requestClose();
  };

  const isPointerOutside = (
    event: React.PointerEvent<HTMLDialogElement>,
    dialog: HTMLDialogElement,
  ) => {
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || closingRef.current) {
      pressedOutsideRef.current = false;
      return;
    }
    pressedOutsideRef.current = isPointerOutside(event, dialog);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (pressedOutsideRef.current && isPointerOutside(event, dialog)) {
      requestClose();
    }
    pressedOutsideRef.current = false;
  };

  return (
    <dialog
      ref={dialogRef}
      data-slot="sheet"
      data-side={side}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClose={handleClose}
      onCancel={handleCancel}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={cn(
        'fixed m-0 hidden flex-col border-border bg-card text-card-foreground shadow-[var(--shadow-raised)] open:flex',
        'backdrop:bg-zinc-950/45',
        SHEET_SIDE_CLASSES[side],
        className,
      )}
    >
      <div
        className={cn(
          'flex justify-between gap-3 border-b border-border px-4 py-3',
          headerSlot ? 'items-center' : 'items-start py-3.5',
        )}
      >
        <div className="min-w-0">
          {headerSlot ? (
            <>
              <h2 id={titleId} className="sr-only">
                {title}
              </h2>
              {headerSlot}
            </>
          ) : (
            <h2
              id={titleId}
              className="text-base font-semibold text-foreground"
            >
              {title}
            </h2>
          )}
          {description ? (
            <p
              id={descriptionId}
              className="mt-0.5 text-xs leading-relaxed text-muted-foreground"
            >
              {description}
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={closeLabel ?? getUiCopy(locale).actions.dismissDialog}
          onClick={requestClose}
          autoFocus
        >
          <X className="size-5" aria-hidden="true" />
        </Button>
      </div>
      <div
        ref={bodyRef}
        className={cn(
          'min-h-0 flex-1 overflow-y-auto px-4',
          side === 'top'
            ? 'py-3 pb-[calc(1rem+env(safe-area-inset-bottom))]'
            : 'py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]',
        )}
      >
        {children}
      </div>
    </dialog>
  );
}
