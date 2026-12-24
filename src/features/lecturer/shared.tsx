'use client';

import * as React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import { slugSchema } from '@/contracts/dto';
import { SectionCard } from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Heading } from '@/components/ui/typography';
import { getLecturerCopy } from './copy';

type AudioPreviewStatus = 'not_generated' | 'pending' | 'ready' | 'failed';

export interface ReadinessIssueView {
  code: string;
  path: string;
  message?: string;
  blocking?: boolean;
}

export interface ReadinessReportView {
  ready: boolean;
  issues: readonly ReadinessIssueView[];
}

export function isValidContentSlug(value: string): boolean {
  return value !== 'create' && slugSchema.safeParse(value).success;
}
export function useUnsavedNavigationGuard(
  dirty: boolean,
  navigate: (href: string) => void,
) {
  const [pendingHref, setPendingHref] = React.useState<string | null>(null);
  const navigateRef = React.useRef(navigate);
  React.useEffect(() => {
    navigateRef.current = navigate;
  }, [navigate]);
  React.useEffect(() => {
    if (!dirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      const anchor =
        target instanceof Element ? target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (
        anchor.target === '_blank' ||
        anchor.hasAttribute('download') ||
        anchor.dataset.bypassUnsavedGuard === 'true'
      ) {
        return;
      }
      let next: URL;
      try {
        next = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (next.origin !== window.location.origin) return;
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      const destination = `${next.pathname}${next.search}${next.hash}`;
      if (destination === current) return;
      event.preventDefault();
      event.stopPropagation();
      setPendingHref(destination);
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('click', handleClick, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('click', handleClick, true);
    };
  }, [dirty]);
  return {
    pendingHref,
    setPendingHref,
    confirmLeave: () => {
      const href = pendingHref;
      setPendingHref(null);
      if (href) navigateRef.current(href);
    },
  };
}

export const AUDIO_CYCLE: readonly AudioPreviewStatus[] = [
  'not_generated',
  'pending',
  'ready',
  'failed',
];
export function nextAudioStatus(
  current: AudioPreviewStatus,
): AudioPreviewStatus {
  const idx = AUDIO_CYCLE.indexOf(current);
  return AUDIO_CYCLE[(idx + 1) % AUDIO_CYCLE.length] ?? 'not_generated';
}

/**
 * Runs async work with a fixed concurrency cap and preserves input order.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  mapper: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await mapper(items[index]!);
    }
  };
  const workers = Array.from(
    { length: Math.min(Math.max(1, limit), items.length) },
    () => worker(),
  );
  await Promise.all(workers);
  return results;
}
export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function ReadinessPanel({
  report,
  locale,
  title,
  isPublished = false,
  hasDraft = false,
  actions,
}: {
  report: ReadinessReportView;
  locale: UiLocale;
  title?: string;
  isPublished?: boolean;
  hasDraft?: boolean;
  actions?: React.ReactNode;
}) {
  const copy = getLecturerCopy(locale);
  const showPublishedState = Boolean(isPublished && !hasDraft && report.ready);
  const statusTitle = !report.ready
    ? copy.common.readinessBlocked
    : showPublishedState
      ? copy.common.readinessPublished
      : copy.common.readinessReady;
  const resolvedTitle = title ?? statusTitle;

  if (report.issues.length === 0) {
    return (
      <div
        role="status"
        className="flex flex-col gap-4 rounded-[var(--radius-panel)] border border-border bg-card px-4 py-4 shadow-[var(--shadow-surface)] sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            {!report.ready ? (
              <AlertCircle
                className="size-5 shrink-0 text-destructive"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className={cn(
                  'size-5 shrink-0',
                  showPublishedState ? 'text-info' : 'text-success',
                )}
                aria-hidden="true"
              />
            )}
            <Heading role="section" as="h2">
              {resolvedTitle}
            </Heading>
          </div>
          {report.ready ? (
            <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {showPublishedState
                ? copy.common.readinessPublishedNote
                : copy.common.readinessReadyNote}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto sm:shrink-0 sm:justify-end">
            {actions}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <SectionCard title={resolvedTitle} actions={actions}>
      <ul className="space-y-2">
        {report.issues.map((issue, idx) => {
          const isBlocking =
            'blocking' in issue && typeof issue.blocking === 'boolean'
              ? issue.blocking
              : true;
          const message =
            'message' in issue && typeof issue.message === 'string'
              ? issue.message
              : undefined;
          const label =
            message ??
            copy.readinessIssues[
              issue.code as keyof typeof copy.readinessIssues
            ] ??
            issue.code;
          return (
            <li
              key={`${issue.code}-${issue.path}-${idx}`}
              className={cn(
                'flex flex-wrap items-start gap-2 rounded-md border p-3 text-sm',
                isBlocking
                  ? 'border-destructive/40 bg-destructive-subtle text-destructive-subtle-foreground'
                  : 'border-warning/40 bg-warning-subtle text-warning-subtle-foreground',
              )}
            >
              {isBlocking ? (
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={isBlocking ? 'destructive' : 'warning'}>
                    {isBlocking
                      ? copy.common.blockingTag
                      : copy.common.advisoryTag}
                  </Badge>
                  <span className="font-medium text-foreground">{label}</span>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </SectionCard>
  );
}
