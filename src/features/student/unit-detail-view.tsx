'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, Lock } from 'lucide-react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  toUnitPublic,
  usePrototype,
  type PrototypeSession,
} from '@/features/prototype';

type PrototypeActivityType = PrototypeSession['activityType'];
import {
  DemoNotice,
  EmptyState,
  MetricGrid,
  PageHeader,
  RichTextContent,
  SectionCard,
  StatusBadge,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getStudentUiCopy } from './student-copy';
import {
  activityHref,
  findPublishedScenariosForUnit,
  findPublishedUnit,
  getActivityAvailability,
  getOwnSessions,
  summarizeSessions,
} from './student-helpers';

const ACTIVITY_ORDER: readonly PrototypeActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

export function UnitDetailView({ unitSlug }: { unitSlug: string }) {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const { state } = usePrototype();

  const unit = findPublishedUnit(state.units, unitSlug);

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

  if (!unit) {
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

  const publicUnit = toUnitPublic(unit, state.scenarios);
  const publishedScenarios = findPublishedScenariosForUnit(
    state.scenarios,
    unit.slug,
  );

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

      <DemoNotice variant="synthetic" locale={locale} />

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-start">
        <SectionCard
          title={copy.unitDetail.materialsTitle}
          description={copy.unitDetail.materialsDescription}
        >
          <div className="space-y-5">
            <RichTextContent
              document={publicUnit.materials}
              baseHeadingLevel={3}
              locale={locale}
            />

            <div className="border-t border-border pt-4">
              <h3 className="mb-2 text-sm font-semibold text-foreground">
                {copy.unitDetail.objectivesTitle}
              </h3>
              {publicUnit.objectives.length > 0 ? (
                <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-foreground">
                  {publicUnit.objectives.map((objective) => (
                    <li key={objective.key}>{objective.text}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {copy.unitDetail.noObjectives}
                </p>
              )}
            </div>
          </div>
        </SectionCard>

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
                },
                {
                  label: copy.unitDetail.scoredInUnit,
                  value: unitStats.scored,
                },
                {
                  label: copy.unitDetail.pendingOrWithheld,
                  value: unitStats.pendingOrWithheld,
                },
                {
                  label: copy.unitDetail.failedOrCancelled,
                  value: unitStats.failedOrCancelled,
                },
              ]}
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.common.noCombinedScore}
            </p>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title={copy.unitDetail.scenariosTitle}
        description={copy.unitDetail.scenariosDescription}
      >
        {publishedScenarios.length === 0 ? (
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
          <div className="space-y-5">
            {publishedScenarios.map((scenario) => (
              <article
                key={scenario.slug}
                className="space-y-4 rounded-lg border border-border bg-background p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold text-foreground">
                        {scenario.title}
                      </h3>
                      <StatusBadge status="published" locale={locale} />
                    </div>
                    {scenario.summary ? (
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {scenario.summary}
                      </p>
                    ) : null}
                  </div>
                </div>

                {scenario.context ? (
                  <p className="rounded-md border border-border bg-card px-3.5 py-2.5 text-sm leading-relaxed text-foreground">
                    {scenario.context}
                  </p>
                ) : null}

                <div className="space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {copy.unitDetail.practiceHeading}
                  </p>
                  <div className="grid gap-3 md:grid-cols-3">
                    {ACTIVITY_ORDER.map((activityType) => {
                      const availability = getActivityAvailability(
                        scenario,
                        activityType,
                      );
                      const isAvailable = Boolean(availability?.available);
                      const href = localeHref(
                        activityHref(unit.slug, scenario.slug, activityType),
                        locale,
                      );

                      return (
                        <div
                          key={activityType}
                          className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-card p-4"
                        >
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-foreground">
                                {copy.common.activityNames[activityType]}
                              </span>
                              <StatusBadge
                                status={isAvailable ? 'ready' : 'unavailable'}
                                locale={locale}
                              />
                            </div>
                            {!isAvailable ? (
                              <p className="text-xs leading-relaxed text-muted-foreground">
                                {availability?.unavailableReason ??
                                  copy.unitDetail.unavailableDefault}
                              </p>
                            ) : null}
                          </div>

                          {isAvailable ? (
                            <Button asChild size="sm" className="w-full">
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
                              className="w-full"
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
