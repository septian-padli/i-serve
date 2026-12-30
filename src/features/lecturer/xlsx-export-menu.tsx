'use client';

import * as React from 'react';
import { ChevronDown, Download, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  downloadLecturerXlsx,
  type LecturerXlsxFailureKind,
  type LecturerXlsxRequest,
} from '@/features/results/lecturer-xlsx-download';
import { LECTURER_XLSX_MAX_SESSIONS } from '@/features/results/lecturer-xlsx-types';
import { cn } from '@/lib/ui/cn';
import type { LecturerCopy } from './copy';

export type LecturerXlsxExportCopy = LecturerCopy['xlsxExport'];

export type LecturerXlsxExportStatus =
  'idle' | 'exporting' | 'error' | 'unavailable';

export function lecturerXlsxFailureMessage(
  kind: LecturerXlsxFailureKind,
  copy: LecturerXlsxExportCopy,
): string {
  return copy.errors[kind].replace(
    '{limit}',
    String(LECTURER_XLSX_MAX_SESSIONS),
  );
}

export interface XlsxExportMenuViewProps {
  triggerLabel: string;
  copy: LecturerXlsxExportCopy;
  status: LecturerXlsxExportStatus;
  message: string | null;
  onDownload: () => void;
}

/**
 * Presentational dropdown: one accessible menu trigger and exactly one
 * visible choice, Download Excel (.xlsx).
 */
export function XlsxExportMenuView({
  triggerLabel,
  copy,
  status,
  message,
  onDownload,
}: XlsxExportMenuViewProps) {
  const exporting = status === 'exporting';
  const unavailable = status === 'unavailable';
  return (
    <div className="flex w-full flex-col items-stretch gap-1.5 sm:w-auto sm:items-end">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full sm:w-auto"
            loading={exporting}
            loadingLabel={copy.preparingLabel}
          >
            <Download aria-hidden="true" />
            <span>{triggerLabel}</span>
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[14rem]">
          <DropdownMenuItem
            disabled={exporting || unavailable}
            onSelect={() => {
              if (exporting || unavailable) return;
              onDownload();
            }}
          >
            {exporting ? (
              <Loader2
                className="animate-spin motion-reduce:animate-none"
                aria-hidden="true"
              />
            ) : (
              <Download aria-hidden="true" />
            )}
            <span>{copy.downloadExcelOption}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {message ? (
        <p
          role={status === 'error' ? 'alert' : 'status'}
          className={cn(
            'max-w-xs text-left text-xs leading-snug sm:text-right',
            status === 'error' ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function LecturerXlsxExportMenu({
  request,
  triggerLabel,
  copy,
}: {
  request: LecturerXlsxRequest;
  triggerLabel: string;
  copy: LecturerXlsxExportCopy;
}) {
  const [status, setStatus] = React.useState<LecturerXlsxExportStatus>('idle');
  const [message, setMessage] = React.useState<string | null>(null);
  const inFlightRef = React.useRef(false);
  const unavailableRef = React.useRef(false);

  const handleDownload = React.useCallback(async () => {
    if (inFlightRef.current || unavailableRef.current) return;
    inFlightRef.current = true;
    setStatus('exporting');
    setMessage(null);
    const outcome = await downloadLecturerXlsx({ request });
    inFlightRef.current = false;
    if (outcome.ok) {
      setStatus('idle');
      setMessage(null);
      toast.success(copy.successTitle, { description: copy.successMessage });
      return;
    }
    const failureMessage = lecturerXlsxFailureMessage(outcome.kind, copy);
    if (outcome.kind === 'forbidden' || outcome.kind === 'policy_unavailable') {
      unavailableRef.current = true;
      setStatus('unavailable');
      setMessage(failureMessage);
      return;
    }
    setStatus('error');
    setMessage(failureMessage);
  }, [copy, request]);

  return (
    <XlsxExportMenuView
      triggerLabel={triggerLabel}
      copy={copy}
      status={status}
      message={message}
      onDownload={() => void handleDownload()}
    />
  );
}
