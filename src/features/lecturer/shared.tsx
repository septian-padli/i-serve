'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import type {
  PrototypeReadinessReport,
  PrototypeScenarioReadinessReport,
} from '@/features/prototype';
import { DemoNotice, SectionCard, StatusBadge } from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { getLecturerCopy } from './copy';

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidContentSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug) && slug !== 'create';
}

export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * In-page route strip preserving locale across all 5 top-level Lecturer sections.
 */
export function LecturerRouteStrip({ locale }: { locale: UiLocale }) {
  const pathname = usePathname() ?? '/admin';
  const copy = getLecturerCopy(locale).nav;
  const links = [
    { href: '/admin', label: copy.dashboard, exact: true },
    { href: '/admin/learning', label: copy.learning, exact: false },
    { href: '/admin/users', label: copy.users, exact: false },
    { href: '/admin/results', label: copy.results, exact: false },
    { href: '/admin/settings', label: copy.settings, exact: false },
  ] as const;

  return (
    <nav
      aria-label={copy.workspaceNavLabel}
      className="flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-card p-1.5 shadow-xs"
    >
      {links.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={localeHref(item.href, locale)}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 items-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors sm:min-h-9',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              active
                ? 'bg-primary-subtle font-semibold text-accent-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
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
