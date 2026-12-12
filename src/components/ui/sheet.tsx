'use client';

import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { Button } from './button';

export interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  headerSlot?: React.ReactNode;
  closeLabel?: string;
  side?: 'left' | 'right' | 'top';
  className?: string;
  children: React.ReactNode;
}

const SHEET_SIDE_CLASSES: Record<NonNullable<SheetProps['side']>, string> = {
  left: 'inset-y-0 left-0 right-auto h-dvh max-h-dvh w-[min(20rem,88vw)] rounded-r-[var(--radius-panel)] border-r',
  right:
    'inset-y-0 left-auto right-0 h-dvh max-h-dvh w-[min(20rem,88vw)] rounded-l-[var(--radius-panel)] border-l',
  top: 'inset-x-0 top-0 bottom-auto h-auto max-h-[85dvh] w-full max-w-none rounded-b-[var(--radius-panel)] border-b',
};

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  headerSlot,
  closeLabel = 'Close',
  side = 'left',
  className,
  children,
}: SheetProps) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = React.useRef(false);
  const titleId = React.useId();
  const descriptionId = React.useId();

  React.useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleClose = () => {
    onOpenChange(false);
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
    if (!dialog) {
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
      dialog.close();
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
      onCancel={handleClose}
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
          aria-label={closeLabel}
          onClick={() => dialogRef.current?.close()}
          autoFocus
        >
          <X className="size-5" aria-hidden="true" />
        </Button>
      </div>
      <div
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
