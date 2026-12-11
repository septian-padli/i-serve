'use client';

import * as React from 'react';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  variant?: 'default' | 'destructive';
  loading?: boolean;
  locale?: UiLocale;
  children?: React.ReactNode;
}

/**
 * Accessible confirmation modal built on native <dialog> with safe focus defaults.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  variant = 'default',
  loading = false,
  locale = 'en',
  children,
}: ConfirmDialogProps) {
  const uiCopy = getUiCopy(locale);
  const copy = uiCopy.patterns.confirmDialog;
  const resolvedCancel = cancelLabel ?? copy.cancel;
  const resolvedConfirm = confirmLabel ?? copy.confirm;
  const cancelRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (open && !loading) {
      cancelRef.current?.focus();
    }
  }, [open, loading]);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      closeLabel={uiCopy.actions.close}
      closeOnBackdropClick={!loading}
      closeOnEscape={!loading}
      footer={
        <>
          <Button
            ref={cancelRef}
            type="button"
            variant="outline"
            disabled={loading}
            onClick={() => onOpenChange(false)}
          >
            {resolvedCancel}
          </Button>
          <Button
            type="button"
            variant={variant === 'destructive' ? 'destructive' : 'default'}
            loading={loading}
            loadingLabel={copy.processing}
            onClick={() => void onConfirm()}
          >
            {resolvedConfirm}
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
