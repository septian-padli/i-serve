'use client';

import * as React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import { slugSchema } from '@/contracts/dto';
import { SectionCard, StatusBadge } from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
}: {
  report: ReadinessReportView;
  locale: UiLocale;
  title?: string;
}) {
  const copy = getLecturerCopy(locale);

  return (
    <SectionCard
      title={title ?? copy.common.readinessTitle}
      badge={
        <StatusBadge
          status={report.ready ? 'ready' : 'ineligible'}
          label={
            report.ready
              ? copy.common.readinessReady
              : copy.common.readinessBlocked
          }
          locale={locale}
        />
      }
    >
      {report.issues.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-success-subtle-foreground">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
          <span>{copy.common.readinessReady}</span>
        </div>
      ) : (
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
      )}
    </SectionCard>
  );
}

export function ActionFeedbackAlert({
  feedback,
  error,
}: {
  feedback: string | null;
  error: string | null;
}) {
  if (!feedback && !error) return null;
  if (error) {
    return <Alert variant="destructive">{error}</Alert>;
  }
  return <Alert variant="success">{feedback}</Alert>;
}
