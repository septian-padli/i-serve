'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  AudioLines,
  CheckCircle2,
  Clock,
  History,
  ListChecks,
  Lock,
  MessageSquare,
} from 'lucide-react';
import type { UnitPublic } from '@/contracts/dto';
import { cn } from '@/lib/ui/cn';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MetricGrid,
  PageHeader,
  RichTextContent,
  SectionCard,
  StatusBadge,
  type RichTextDocument,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import { usePrototype, type PrototypeSession } from '@/features/prototype';
import { getStudentUiCopy } from './student-copy';
import {
  activityHref,
  getOwnSessions,
  summarizeSessions,
} from './student-helpers';

type ActivityType = PrototypeSession['activityType'];

const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];
const ACTIVITY_ICONS = {
  conversation: MessageSquare,
  activity: ListChecks,
  vocab_focus: AudioLines,
} as const;
const ACTIVITY_TINTS = {
  conversation: 'bg-primary-subtle text-accent-foreground',
  activity: 'bg-secondary-subtle text-secondary',
  vocab_focus: 'bg-muted text-foreground',
} as const;

export function UnitDetailView({
  unitSlug,
  initialUnit,
}: {
  unitSlug: string;
  initialUnit?: UnitPublic | null;
}) {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const { state } = usePrototype();

  const [publicUnit, setPublicUnit] = React.useState<UnitPublic | null>(
    initialUnit ?? null,
  );
  const [status, setStatus] = React.useState<
    'loading' | 'ready' | 'not_found' | 'error'
  >(
    initialUnit === undefined
      ? 'loading'
      : initialUnit === null
        ? 'not_found'
        : 'ready',
  );
  const [reloadNonce, setReloadNonce] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const fetched = await m02Client.getPublicUnit(unitSlug);
        if (cancelled) return;
        setPublicUnit(fetched);
        setStatus('ready');
      } catch (err) {
        if (cancelled) return;
        if (
          err instanceof ApiProblemError &&
          (err.status === 404 || err.status === 400)
        ) {
          setPublicUnit(null);
          setStatus('not_found');
        } else {
          setStatus('error');
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [unitSlug, reloadNonce, initialUnit]);

  const unitSessions = React.useMemo(
    () =>
      getOwnSessions(state.sessions, state.activeUserSlug).filter(
        (session) => session.unitSlug === unitSlug,
      ),
    [state.activeUserSlug, state.sessions, unitSlug],
  );
  const unitStats = React.useMemo(
    () => summarizeSessions(unitSessions),
    [unitSessions],
  );

  if (status === 'loading') {
    return (
      <div className="space-y-6">
        <LoadingState label={copy.nav.learning} />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.learning.errorTitle}
          description={copy.learning.errorDescription}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
      </div>
    );
  }

  if (status === 'not_found' || !publicUnit) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={copy.unitDetail.notFoundTitle}
          breadcrumbs={[
            { label: copy.nav.home, href: localeHref('/app', locale) },
            {
              label: copy.nav.learning,
              href: localeHref('/app/learning', locale),
            },
            { label: copy.common.notFoundTitle },
          ]}
          backLink={{
            label: copy.common.backToLearning,
            href: localeHref('/app/learning', locale),
          }}
        />
        <EmptyState
          title={copy.unitDetail.notFoundTitle}
          description={copy.unitDetail.notFoundDescription}
          action={
            <Button asChild size="sm">
              <Link href={localeHref('/app/learning', locale)}>
                {copy.common.backToLearning}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={publicUnit.title}
        description={publicUnit.summary ?? undefined}
        breadcrumbs={[
          { label: copy.nav.home, href: localeHref('/app', locale) },
          {
            label: copy.nav.learning,
            href: localeHref('/app/learning', locale),
          },
          { label: publicUnit.title },
        ]}
        backLink={{
          label: copy.common.backToLearning,
          href: localeHref('/app/learning', locale),
        }}
        status={<StatusBadge status="published" locale={locale} />}
        actions={
          <Badge variant="outline">
            {copy.learning.unitVersionPrefix} {publicUnit.version}
          </Badge>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
        <div className="space-y-6">
          <SectionCard title={copy.unitDetail.objectivesTitle}>
            {publicUnit.objectives.length > 0 ? (
              <ul className="space-y-2.5 text-sm leading-relaxed text-foreground sm:text-base">
                {publicUnit.objectives.map((objective) => (
                  <li key={objective.key} className="flex gap-3">
                    <span
                      aria-hidden="true"
                      className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-primary"
                    />
                    <span className="min-w-0">{objective.text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                {copy.unitDetail.noObjectives}
              </p>
            )}
          </SectionCard>

          <SectionCard
            title={copy.unitDetail.materialsTitle}
            description={copy.unitDetail.materialsDescription}
          >
            <RichTextContent
              document={publicUnit.materials as RichTextDocument}
              resolveAssetUrl={(assetId) =>
                `/api/v1/assets/${assetId}/mock-content`
              }
              baseHeadingLevel={3}
              locale={locale}
            />
          </SectionCard>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24">
          <SectionCard
            title={copy.unitDetail.statsTitle}
            description={copy.unitDetail.statsDescription}
          >
            <div className="space-y-4">
              <MetricGrid
                columns={2}
                ariaLabel={copy.unitDetail.statsTitle}
                items={[
                  {
                    label: copy.unitDetail.attemptsInUnit,
                    value: unitStats.total,
                    tone: 'primary',
                    icon: <History className="size-4" aria-hidden="true" />,
                  },
                  {
                    label: copy.unitDetail.scoredInUnit,
                    value: unitStats.scored,
                    icon: (
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                    ),
                  },
                  {
                    label: copy.unitDetail.pendingOrWithheld,
                    value: unitStats.pendingOrWithheld,
                    icon: <Clock className="size-4" aria-hidden="true" />,
                  },
                  {
                    label: copy.unitDetail.failedOrCancelled,
                    value: unitStats.failedOrCancelled,
                    icon: <AlertCircle className="size-4" aria-hidden="true" />,
                  },
                ]}
              />
              <p className="border-l-2 border-secondary/60 pl-3 text-xs leading-relaxed text-muted-foreground">
                {copy.common.noCombinedScore}
              </p>
            </div>
          </SectionCard>
        </aside>
      </div>

      <SectionCard
        title={copy.unitDetail.scenariosTitle}
        description={copy.unitDetail.scenariosDescription}
      >
        {publicUnit.scenarios.length === 0 ? (
          <EmptyState
            title={copy.unitDetail.noScenariosTitle}
            description={copy.unitDetail.noScenariosDescription}
            action={
              <Button asChild variant="outline" size="sm">
                <Link href={localeHref('/app/learning', locale)}>
                  {copy.common.backToLearning}
                </Link>
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-border">
            {publicUnit.scenarios.map((scenario) => (
              <article
                key={scenario.slug}
                className="space-y-4 py-6 first:pt-0 last:pb-0"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-xl font-semibold leading-snug tracking-tight text-foreground">
                      {scenario.title}
                    </h3>
                    <StatusBadge status="published" locale={locale} />
                  </div>
                  {scenario.summary ? (
                    <p className="max-w-prose text-sm leading-relaxed text-muted-foreground sm:text-base">
                      {scenario.summary}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-3">
                  <h4 className="text-sm font-semibold text-foreground">
                    {copy.unitDetail.practiceHeading}
                  </h4>
                  <div className="grid gap-3 md:grid-cols-3">
                    {ACTIVITY_ORDER.map((activityType) => {
                      const availability = scenario.activities.find(
                        (a) => a.activityType === activityType,
                      );
                      const isAvailable = Boolean(availability?.available);
                      const href = localeHref(
                        activityHref(
                          publicUnit.slug,
                          scenario.slug,
                          activityType,
                        ),
                        locale,
                      );
                      const Icon = ACTIVITY_ICONS[activityType];

                      return (
                        <div
                          key={activityType}
                          className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-muted/40 p-4"
                        >
                          <div className="space-y-3">
                            <div className="flex items-start gap-3">
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'flex size-9 shrink-0 items-center justify-center rounded-lg',
                                  ACTIVITY_TINTS[activityType],
                                )}
                              >
                                <Icon className="size-4" />
                              </span>
                              <div className="min-w-0 flex-1 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <h5 className="text-sm font-semibold text-foreground">
                                    {copy.common.activityNames[activityType]}
                                  </h5>
                                  <StatusBadge
                                    status={
                                      isAvailable ? 'ready' : 'unavailable'
                                    }
                                    locale={locale}
                                  />
                                </div>
                                {!isAvailable ? (
                                  <p className="text-xs leading-relaxed text-muted-foreground">
                                    {copy.unitDetail.unavailableDefault}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          {isAvailable ? (
                            <Button
                              asChild
                              size="sm"
                              className="mt-auto w-full"
                            >
                              <Link href={href}>
                                <span>
                                  {copy.unitDetail.startActivity[activityType]}
                                </span>
                                <ArrowRight
                                  className="size-4"
                                  aria-hidden="true"
                                />
                              </Link>
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled
                              className="mt-auto w-full"
                            >
                              <Lock className="size-4" aria-hidden="true" />
                              <span>{copy.common.unavailableActivity}</span>
                            </Button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
