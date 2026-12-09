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
  closeLabel?: string;
  side?: 'left' | 'right';
  className?: string;
  children: React.ReactNode;
}

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  closeLabel = 'Close',
  side = 'left',
  className,
  children,
}: SheetProps) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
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

  // Fallback click-outside detection using bounding rect for browsers without closedby="any"
  const handleDialogClick = (event: React.MouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    const rect = dialog.getBoundingClientRect();
    const clickedOutside =
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom;
    if (clickedOutside) {
      dialog.close();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClose={handleClose}
      onCancel={handleClose}
      onClick={handleDialogClick}
      className={cn(
        'fixed inset-y-0 m-0 hidden h-dvh max-h-dvh w-[min(20rem,88vw)] flex-col border-border bg-card text-card-foreground shadow-lg open:flex',
        'backdrop:bg-zinc-950/45',
        side === 'left'
          ? 'left-0 right-auto border-r'
          : 'left-auto right-0 border-l',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3.5">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold text-foreground">
            {title}
          </h2>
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
      <div className="flex-1 overflow-y-auto p-4">{children}</div>
    </dialog>
  );
}
