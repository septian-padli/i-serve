'use client';

import * as React from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from './button';
import { Heading } from './typography';

export interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  closeLabel?: string;
  locale?: UiLocale;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  maxWidthClassName?: string;
  className?: string;
  footer?: React.ReactNode;
  children?: React.ReactNode;
}

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  closeLabel,
  locale = 'en',
  closeOnBackdropClick = true,
  closeOnEscape = true,
  maxWidthClassName = 'max-w-lg',
  className,
  footer,
  children,
}: DialogProps) {
  const dialogRef = React.useRef<HTMLDialogElement>(null);
  const pressedOutsideRef = React.useRef(false);
  const titleId = React.useId();
  const descriptionId = React.useId();
  const fallbackCloseLabel = getUiCopy(locale).actions.dismissDialog;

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
    if (!dialog || !closeOnBackdropClick) {
      pressedOutsideRef.current = false;
      return;
    }
    pressedOutsideRef.current = isPointerOutside(event, dialog);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || !closeOnBackdropClick) {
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
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onClose={() => onOpenChange(false)}
      onCancel={(event) => {
        if (!closeOnEscape) {
          event.preventDefault();
          return;
        }
        onOpenChange(false);
      }}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      className={cn(
        'm-auto hidden w-[calc(100vw-2rem)] flex-col rounded-[var(--radius-card)] border border-border bg-card p-0 text-card-foreground shadow-[var(--shadow-raised)] open:flex',
        'max-h-[calc(100dvh-2rem)] backdrop:bg-zinc-950/45',
        maxWidthClassName,
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div className="min-w-0">
          <Heading as="h2" role="subsection" id={titleId}>
            {title}
          </Heading>
          {description ? (
            <p
              id={descriptionId}
              className="mt-1 text-sm leading-relaxed text-muted-foreground"
            >
              {description}
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={closeLabel ?? fallbackCloseLabel}
          onClick={() => dialogRef.current?.close()}
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>

      {children ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {children}
        </div>
      ) : null}

      {footer ? (
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border bg-muted/40 px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
          {footer}
        </div>
      ) : null}
    </dialog>
  );
}
