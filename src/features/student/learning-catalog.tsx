'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Compass,
  History,
  Layers,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  SectionHeader,
} from '@/components/patterns';
import {
  ACTIVITY_ICON,
  ActivityBadge,
} from '@/components/patterns/activity-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ChipButton } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/ui/cn';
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
const MAX_CARD_OBJECTIVES = 3;

const ACTIVITY_ORDER: readonly PrototypeActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

const ACTIVITY_CHIP_ACTIVE: Record<PrototypeActivityType, string> = {
  conversation:
    'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] text-[var(--activity-conversation-ink)]',
  activity:
    'border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)] text-[var(--activity-ai-ink)]',
  vocab_focus:
    'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)] text-[var(--activity-vocab-ink)]',
};

export function LearningCatalog() {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const { state, actions } = usePrototype();
  const searchInputId = React.useId();

  const [search, setSearch] = React.useState('');
  const [activityFilter, setActivityFilter] = React.useState<
    'all' | PrototypeActivityType
  >('all');
  const [page, setPage] = React.useState(1);

  const publishedEntries = React.useMemo(
    () => getPublishedUnitsWithPublicSummary(state.units, state.scenarios),
    [state.scenarios, state.units],
  );

  const ownSessions = React.useMemo(
    () => getOwnSessions(state.sessions, state.activeUserSlug),
    [state.activeUserSlug, state.sessions],
  );

  const unitSessionStats = React.useMemo(() => {
    const grouped = new Map<string, PrototypeSession[]>();
    for (const session of ownSessions) {
      const existing = grouped.get(session.unitSlug);
      if (existing) {
        existing.push(session);
      } else {
        grouped.set(session.unitSlug, [session]);
      }
    }
    const statsByUnit = new Map<string, ReturnType<typeof summarizeSessions>>();
    for (const [unitSlug, sessions] of grouped) {
      statsByUnit.set(unitSlug, summarizeSessions(sessions));
    }
    return statsByUnit;
  }, [ownSessions]);

  const filteredEntries = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return publishedEntries.filter(
      ({ unit, publicUnit, availableActivities }) => {
        const matchesActivity =
          activityFilter === 'all' ||
          availableActivities.includes(activityFilter);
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

  const hasActiveFilters = search.trim().length > 0 || activityFilter !== 'all';

  const handleSearchChange = (next: string) => {
    setSearch(next);
    setPage(1);
  };

  const handleActivityChange = (next: 'all' | PrototypeActivityType) => {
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

      <p className="flex items-start gap-2.5 rounded-lg border border-border/80 bg-card/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
        <Compass
          className="mt-0.5 size-4 shrink-0 text-secondary"
          aria-hidden="true"
        />
        <span>
          <span className="font-medium text-foreground">
            {copy.learning.freeSelectionNote}
          </span>{' '}
          {copy.common.noCombinedScore}
        </span>
      </p>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex min-w-0 items-center lg:max-w-sm lg:flex-1">
          <label htmlFor={searchInputId} className="sr-only">
            {copy.learning.searchLabel}
          </label>
          <Search
            className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id={searchInputId}
            type="search"
            value={search}
            onChange={(event) => handleSearchChange(event.target.value)}
            placeholder={copy.learning.searchPlaceholder}
            className={cn('pl-10', search.length > 0 && 'pr-10')}
          />
          {search.length > 0 ? (
            <button
              type="button"
              onClick={() => handleSearchChange('')}
              aria-label={copy.learning.clearSearchLabel}
              className="absolute right-0.5 inline-flex size-10 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:right-2 sm:size-8"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <div
          role="group"
          aria-label={copy.learning.activityFilterLabel}
          className="flex flex-wrap items-center gap-2"
        >
          <ChipButton
            aria-pressed={activityFilter === 'all'}
            onClick={() => handleActivityChange('all')}
          >
            {copy.learning.allActivitiesOption}
          </ChipButton>

          {ACTIVITY_ORDER.map((activityType) => {
            const Icon = ACTIVITY_ICON[activityType];
            const isSelected = activityFilter === activityType;
            return (
              <ChipButton
                key={activityType}
                aria-pressed={isSelected}
                onClick={() => handleActivityChange(activityType)}
                className={cn(isSelected && ACTIVITY_CHIP_ACTIVE[activityType])}
              >
                <Icon aria-hidden="true" />
                <span>{copy.common.activityNames[activityType]}</span>
              </ChipButton>
            );
          })}
        </div>
      </div>

      {publishedEntries.length === 0 ? (
        <EmptyState
          title={copy.learning.emptyTitle}
          description={copy.learning.emptyNoUnitsDescription}
        />
      ) : (
        <div className="space-y-5">
          <SectionHeader
            title={copy.learning.unitsHeading}
            divider
            badge={
              <Badge variant="neutral">
                <span className="sr-only">{copy.learning.unitsHeading}: </span>
                <span className="tabular-nums" aria-live="polite">
                  {filteredEntries.length}
                </span>
              </Badge>
            }
            actions={
              hasActiveFilters ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>{copy.learning.resetFiltersLabel}</span>
                </Button>
              ) : null
            }
          />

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
                  {copy.learning.resetFiltersLabel}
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
                  }) => {
                    const unitHref = localeHref(
                      `/app/learning/${publicUnit.slug}`,
                      locale,
                    );
                    const unitStats = unitSessionStats.get(unit.slug) ?? {
                      total: 0,
                      scored: 0,
                    };
                    const visibleObjectives = publicUnit.objectives.slice(
                      0,
                      MAX_CARD_OBJECTIVES,
                    );
                    const hiddenObjectiveCount = Math.max(
                      0,
                      publicUnit.objectives.length - MAX_CARD_OBJECTIVES,
                    );

                    return (
                      <Card
                        key={unit.slug}
                        className="group relative flex h-full flex-col justify-between overflow-hidden transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-[var(--shadow-raised)] has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring"
                      >
                        <CardHeader className="pb-4">
                          <CardTitle className="text-lg leading-snug tracking-tight">
                            <Link
                              href={unitHref}
                              className="transition-colors duration-150 after:absolute after:inset-0 group-hover:text-primary focus-visible:outline-none"
                            >
                              {publicUnit.title}
                            </Link>
                          </CardTitle>
                          {publicUnit.summary ? (
                            <CardDescription className="line-clamp-2">
                              {publicUnit.summary}
                            </CardDescription>
                          ) : null}
                        </CardHeader>

                        <CardContent className="flex flex-1 flex-col justify-between gap-4 pb-5">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                                {copy.unitDetail.objectivesTitle}
                              </h4>
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {copy.learning.objectivesCount(
                                  publicUnit.objectives.length,
                                )}
                              </span>
                            </div>

                            {visibleObjectives.length > 0 ? (
                              <ul className="space-y-1.5 text-sm leading-relaxed text-foreground">
                                {visibleObjectives.map((objective) => (
                                  <li
                                    key={objective.key}
                                    className="flex gap-2.5"
                                  >
                                    <span
                                      aria-hidden="true"
                                      className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-primary/80"
                                    />
                                    <span className="min-w-0">
                                      {objective.text}
                                    </span>
                                  </li>
                                ))}
                                {hiddenObjectiveCount > 0 ? (
                                  <li className="pl-4 text-xs font-medium text-muted-foreground">
                                    {copy.learning.moreObjectivesCount(
                                      hiddenObjectiveCount,
                                    )}
                                  </li>
                                ) : null}
                              </ul>
                            ) : (
                              <p className="text-sm text-muted-foreground">
                                {copy.unitDetail.noObjectives}
                              </p>
                            )}
                          </div>

                          {availableActivities.length > 0 ? (
                            <div className="space-y-2 border-t border-border/70 pt-3.5">
                              <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                                {copy.unitDetail.practiceHeading}
                              </h4>
                              <div className="flex flex-wrap gap-2">
                                {availableActivities.map((activityType) => (
                                  <ActivityBadge
                                    key={activityType}
                                    activityType={activityType}
                                  >
                                    {copy.common.activityNames[activityType]}
                                  </ActivityBadge>
                                ))}
                              </div>
                            </div>
                          ) : null}
                        </CardContent>

                        <CardFooter className="justify-between gap-3 border-t border-border/70 bg-muted/30">
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1.5">
                              <Layers
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                {publishedScenarioCount > 0
                                  ? copy.learning.unitScenariosCount(
                                      publishedScenarioCount,
                                    )
                                  : copy.learning.noPublishedScenarios}
                              </span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1.5">
                              <History
                                className="size-3.5 shrink-0"
                                aria-hidden="true"
                              />
                              <span>
                                {copy.learning.attemptsSummary(
                                  unitStats.total,
                                  unitStats.scored,
                                )}
                              </span>
                            </span>
                          </div>

                          <span
                            aria-hidden="true"
                            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--control-border)] bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground transition-colors duration-150 group-hover:border-primary group-hover:bg-primary group-hover:text-primary-foreground group-focus-within:border-primary group-focus-within:bg-primary group-focus-within:text-primary-foreground"
                          >
                            <span>{copy.common.openUnit}</span>
                            <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                          </span>
                        </CardFooter>
                      </Card>
                    );
                  },
                )}
              </div>

              {totalPages > 1 ? (
                <Pagination
                  mode="offset"
                  page={safePage}
                  totalPages={totalPages}
                  totalItems={filteredEntries.length}
                  onPageChange={setPage}
                  locale={locale}
                />
              ) : null}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
