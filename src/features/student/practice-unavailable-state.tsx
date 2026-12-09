'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { localeHref } from '@/features/application/locale';
import type { UiLocale } from '@/lib/ui/types';
import { EmptyState, PracticeFrame } from '@/components/patterns';
import { Button } from '@/components/ui/button';
import { getStudentUiCopy } from './student-copy';

export function PracticeUnavailableState({
  title,
  unitSlug,
  hasPublishedUnit,
  reason,
  locale,
  localePath,
}: {
  title: string;
  unitSlug: string;
  hasPublishedUnit: boolean;
  reason: string;
  locale: UiLocale;
  localePath: string;
}) {
  const router = useRouter();
  const copy = getStudentUiCopy(locale);

  const backHref = hasPublishedUnit
    ? localeHref(`/app/learning/${unitSlug}`, locale)
    : localeHref('/app/learning', locale);
  const backLabel = hasPublishedUnit
    ? copy.practice.returnToUnit
    : copy.practice.returnToCatalog;

  return (
    <PracticeFrame
      title={title}
      locale={locale}
      localeHrefBuilder={(next) => localeHref(localePath, next)}
      onExit={() => router.push(backHref)}
      exitLabel={backLabel}
      simulationNoticeTitle={copy.practice.simulationNoticeTitle}
      simulationNoticeBody={copy.practice.simulationNoticeBody}
    >
      <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
        {title}
      </h1>
      <EmptyState
        title={copy.practice.unavailableTitle}
        description={reason}
        action={
          <Button asChild size="sm">
            <Link href={backHref}>{backLabel}</Link>
          </Button>
        }
      />
    </PracticeFrame>
  );
}
