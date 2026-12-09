'use client';

import * as React from 'react';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import type {
  PrototypeAudioPreviewStatus,
  PrototypeReadinessReport,
  PrototypeScenarioReadinessReport,
} from '@/features/prototype';
import { DemoNotice, SectionCard, StatusBadge } from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { getLecturerCopy } from './copy';

export { isContentSlug as isValidContentSlug } from '@/features/prototype/store';

export const AUDIO_CYCLE: readonly PrototypeAudioPreviewStatus[] = [
  'not_generated',
  'pending',
  'ready',
  'failed',
];

export function nextAudioStatus(
  current: PrototypeAudioPreviewStatus,
): PrototypeAudioPreviewStatus {
  const idx = AUDIO_CYCLE.indexOf(current);
  return AUDIO_CYCLE[(idx + 1) % AUDIO_CYCLE.length] ?? 'not_generated';
}

export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function LecturerSyntheticBanner({ locale }: { locale: UiLocale }) {
  const copy = getLecturerCopy(locale).common;
  return (
    <DemoNotice
      variant="synthetic"
      title={copy.syntheticNoticeTitle}
      description={copy.syntheticNoticeBody}
      locale={locale}
    />
  );
}

export function ReadinessPanel({
  report,
  locale,
  title,
}: {
  report: PrototypeReadinessReport | PrototypeScenarioReadinessReport;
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
          {report.issues.map((issue, idx) => (
            <li
              key={`${issue.code}-${issue.path}-${idx}`}
              className={cn(
                'flex flex-wrap items-start gap-2 rounded-md border p-3 text-sm',
                issue.blocking
                  ? 'border-red-200 bg-destructive-subtle text-destructive-subtle-foreground'
                  : 'border-amber-200 bg-warning-subtle text-warning-subtle-foreground',
              )}
            >
              {issue.blocking ? (
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={issue.blocking ? 'destructive' : 'warning'}>
                    {issue.blocking
                      ? copy.common.blockingTag
                      : copy.common.advisoryTag}
                  </Badge>
                  <span className="font-medium text-foreground">
                    {copy.readinessIssues[issue.code]}
                  </span>
                </div>
              </div>
            </li>
          ))}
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
