'use client';

import { Heading } from '@/components/ui/typography';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { localeHref } from '@/features/application/locale';
import type { UiLocale } from '@/lib/ui/types';
import { EmptyState, PracticeFrame } from '@/components/patterns';
import type { LearningActivityType } from '@/components/patterns/activity-badge';
import { Button } from '@/components/ui/button';
import { getStudentUiCopy } from './student-copy';

export function PracticeUnavailableState({
  title,
  unitSlug,
  hasPublishedUnit,
  reason,
  locale,
  activityType,
}: {
  title: string;
  unitSlug: string;
  hasPublishedUnit: boolean;
  reason: string;
  locale: UiLocale;
  activityType?: LearningActivityType;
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
      activityType={activityType}
      locale={locale}
      onExit={() => router.push(backHref)}
      exitLabel={backLabel}
    >
      <Heading
        as="h1"
        role="page"
        className="text-2xl font-bold tracking-tight sm:text-3xl"
      >
        {title}
      </Heading>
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
