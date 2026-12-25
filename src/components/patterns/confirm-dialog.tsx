'use client';

import * as React from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';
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
  confirmIcon?: React.ReactNode;
  cancelIcon?: React.ReactNode;
  onConfirm: () => void | Promise<void>;
  variant?: 'default' | 'destructive' | 'success';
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
  confirmIcon,
  cancelIcon,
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

  const resolvedConfirmIcon =
    confirmIcon !== undefined ? (
      confirmIcon
    ) : variant === 'destructive' ? (
      <AlertTriangle aria-hidden="true" />
    ) : (
      <Check aria-hidden="true" />
    );
  const resolvedCancelIcon =
    cancelIcon !== undefined ? cancelIcon : <X aria-hidden="true" />;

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
            {resolvedCancelIcon}
            <span>{resolvedCancel}</span>
          </Button>
          <Button
            type="button"
            variant={
              variant === 'destructive'
                ? 'destructive'
                : variant === 'success'
                  ? 'success'
                  : 'default'
            }
            loading={loading}
            loadingLabel={copy.processing}
            onClick={() => void onConfirm()}
          >
            {resolvedConfirmIcon}
            <span>{resolvedConfirm}</span>
          </Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
