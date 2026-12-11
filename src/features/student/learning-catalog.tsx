'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  AudioLines,
  BookOpen,
  CheckCircle2,
  History,
  Layers,
  ListChecks,
  MessageSquare,
} from 'lucide-react';
import {
  EmptyState,
  ErrorState,
  FilterBar,
  MetricGrid,
  PageHeader,
  Pagination,
  SectionCard,
  StatusBadge,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { usePrototype, type PrototypeSession } from '@/features/prototype';
import { getStudentUiCopy } from './student-copy';
import {
  getOwnSessions,
  getPublishedUnitsWithPublicSummary,
  summarizeSessions,
} from './student-helpers';

type PrototypeActivityType = PrototypeSession['activityType'];

const PAGE_SIZE = 6;
const ACTIVITY_ICONS = {
  conversation: MessageSquare,
  activity: ListChecks,
  vocab_focus: AudioLines,
} as const;
const ACTIVITY_BADGE_VARIANTS = {
  conversation: 'default',
  activity: 'secondary',
  vocab_focus: 'neutral',
} as const;

export function LearningCatalog() {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const { state, actions } = usePrototype();

  const [search, setSearch] = React.useState('');
  const [activityFilter, setActivityFilter] = React.useState('all');
  const [page, setPage] = React.useState(1);

  const publishedEntries = React.useMemo(
    () => getPublishedUnitsWithPublicSummary(state.units, state.scenarios),
    [state.scenarios, state.units],
  );

  const ownSessions = React.useMemo(
    () => getOwnSessions(state.sessions, state.activeUserSlug),
    [state.activeUserSlug, state.sessions],
  );
  const sessionStats = React.useMemo(
    () => summarizeSessions(ownSessions),
    [ownSessions],
  );

  const totalScenariosCount = React.useMemo(
    () =>
      publishedEntries.reduce(
        (sum, entry) => sum + entry.publishedScenarioCount,
        0,
      ),
    [publishedEntries],
  );

  const filteredEntries = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return publishedEntries.filter(
      ({ unit, publicUnit, availableActivities }) => {
        const matchesActivity =
          activityFilter === 'all' ||
          availableActivities.includes(activityFilter as PrototypeActivityType);
        if (!matchesActivity) return false;
        if (!query) return true;
        const objectiveMatches = publicUnit.objectives.some((objective) =>
          objective.text.toLowerCase().includes(query),
        );
        return (
          unit.title.toLowerCase().includes(query) ||
          (unit.summary ?? '').toLowerCase().includes(query) ||
          objectiveMatches
        );
      },
    );
  }, [activityFilter, publishedEntries, search]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleEntries = React.useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredEntries.slice(start, start + PAGE_SIZE);
  }, [filteredEntries, safePage]);

  const handleSearchChange = (next: string) => {
    setSearch(next);
    setPage(1);
  };

  const handleActivityChange = (next: string) => {
    setActivityFilter(next);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearch('');
    setActivityFilter('all');
    setPage(1);
  };

  if (state.activeUserSlug === null) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={copy.learning.title}
          description={copy.learning.description}
          breadcrumbs={[
            { label: copy.nav.home, href: localeHref('/app', locale) },
            { label: copy.nav.learning },
          ]}
        />
        <ErrorState
          title={copy.learning.errorTitle}
          description={copy.learning.errorDescription}
          onRetry={() => actions.reset()}
          retryLabel={copy.common.backToHome}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.learning.title}
        description={copy.learning.description}
        breadcrumbs={[
          { label: copy.nav.home, href: localeHref('/app', locale) },
          { label: copy.nav.learning },
        ]}
      />

      <SectionCard
        title={copy.learning.statsTitle}
        description={copy.learning.statsDescription}
      >
        <div className="space-y-4">
          <MetricGrid
            columns={4}
            ariaLabel={copy.learning.statsTitle}
            items={[
              {
                label: copy.learning.publishedUnitsLabel,
                value: publishedEntries.length,
                tone: 'primary',
                icon: <BookOpen className="size-4" aria-hidden="true" />,
              },
              {
                label: copy.learning.publishedScenariosLabel,
                value: totalScenariosCount,
                icon: <Layers className="size-4" aria-hidden="true" />,
              },
              {
                label: copy.learning.ownAttemptsLabel,
                value: sessionStats.total,
                icon: <History className="size-4" aria-hidden="true" />,
              },
              {
                label: copy.learning.scoredAttemptsLabel,
                value: sessionStats.scored,
                icon: <CheckCircle2 className="size-4" aria-hidden="true" />,
              },
            ]}
          />
          <p className="border-l-2 border-secondary/60 pl-3 text-xs leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground">
              {copy.learning.freeSelectionNote}
            </span>{' '}
            {copy.common.noCombinedScore}
          </p>
        </div>
      </SectionCard>

      <div className="space-y-5">
        <FilterBar
          locale={locale}
          search={{
            value: search,
            onChange: handleSearchChange,
            label: copy.learning.searchLabel,
            placeholder: copy.learning.searchPlaceholder,
          }}
          filters={[
            {
              id: 'learning-activity',
              label: copy.learning.activityFilterLabel,
              value: activityFilter,
              onChange: handleActivityChange,
              options: [
                { value: 'all', label: copy.learning.allActivitiesOption },
                {
                  value: 'conversation',
                  label: copy.common.activityNames.conversation,
                },
                {
                  value: 'activity',
                  label: copy.common.activityNames.activity,
                },
                {
                  value: 'vocab_focus',
                  label: copy.common.activityNames.vocab_focus,
                },
              ],
            },
          ]}
          onReset={handleResetFilters}
        />

        {publishedEntries.length === 0 ? (
          <EmptyState
            title={copy.learning.emptyTitle}
            description={copy.learning.emptyNoUnitsDescription}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                {copy.learning.publishedUnitsLabel}
              </h2>
              <p className="text-sm text-muted-foreground" aria-live="polite">
                <span className="sr-only">
                  {copy.learning.publishedUnitsLabel}:{' '}
                </span>
                <span className="font-semibold tabular-nums text-foreground">
                  {filteredEntries.length}
                </span>
              </p>
            </div>

            {visibleEntries.length === 0 ? (
              <EmptyState
                title={copy.learning.emptyTitle}
                description={copy.learning.emptyFilteredDescription}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleResetFilters}
                  >
                    {copy.learning.allActivitiesOption}
                  </Button>
                }
              />
            ) : (
              <div className="space-y-5">
                <div className="grid gap-5 md:grid-cols-2">
                  {visibleEntries.map(
                    ({
                      unit,
                      publicUnit,
                      publishedScenarioCount,
                      availableActivities,
                    }) => (
                      <SectionCard
                        key={unit.slug}
                        headingLevel="h3"
                        title={publicUnit.title}
                        description={publicUnit.summary ?? undefined}
                        badge={
                          <StatusBadge status="published" locale={locale} />
                        }
                        footer={
                          <>
                            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                              <span>
                                {copy.learning.unitVersionPrefix}{' '}
                                {publicUnit.version}
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <Layers
                                  className="size-3.5"
                                  aria-hidden="true"
                                />
                                {publishedScenarioCount > 0
                                  ? copy.learning.scenariosCount(
                                      publishedScenarioCount,
                                    )
                                  : copy.learning.noPublishedScenarios}
                              </span>
                            </div>
                            <Button asChild size="sm">
                              <Link
                                href={localeHref(
                                  `/app/learning/${publicUnit.slug}`,
                                  locale,
                                )}
                              >
                                <BookOpen
                                  className="size-4"
                                  aria-hidden="true"
                                />
                                <span>{copy.common.openUnit}</span>
                                <ArrowRight
                                  className="size-4"
                                  aria-hidden="true"
                                />
                              </Link>
                            </Button>
                          </>
                        }
                      >
                        <div className="space-y-4">
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <h4 className="text-sm font-semibold text-foreground">
                                {copy.unitDetail.objectivesTitle}
                              </h4>
                              <span className="text-xs text-muted-foreground">
                                {copy.learning.objectivesCount(
                                  publicUnit.objectives.length,
                                )}
                              </span>
                            </div>
                            {publicUnit.objectives.length > 0 ? (
                              <ul className="space-y-2 text-sm leading-relaxed text-foreground">
                                {publicUnit.objectives.map((objective) => (
                                  <li
                                    key={objective.key}
                                    className="flex gap-2.5"
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-primary"
                                    />
                                    <span className="min-w-0">
                                      {objective.text}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="text-sm text-muted-foreground">
                                {copy.unitDetail.noObjectives}
                              </p>
                            )}
                          </div>

                          {availableActivities.length > 0 ? (
                            <div className="space-y-2.5 border-t border-border pt-4">
                              <h4 className="text-sm font-semibold text-foreground">
                                {copy.unitDetail.practiceHeading}
                              </h4>
                              <div className="flex flex-wrap gap-2">
                                {availableActivities.map((activityType) => {
                                  const Icon = ACTIVITY_ICONS[activityType];
                                  return (
                                    <Badge
                                      key={activityType}
                                      variant={
                                        ACTIVITY_BADGE_VARIANTS[activityType]
                                      }
                                    >
                                      <Icon aria-hidden="true" />
                                      {copy.common.activityNames[activityType]}
                                    </Badge>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </SectionCard>
                    ),
                  )}
                </div>

                <Pagination
                  mode="offset"
                  page={safePage}
                  totalPages={totalPages}
                  totalItems={filteredEntries.length}
                  onPageChange={setPage}
                  locale={locale}
                />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
