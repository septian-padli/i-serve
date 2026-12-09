'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, BookOpen } from 'lucide-react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { usePrototype, type PrototypeSession } from '@/features/prototype';

type PrototypeActivityType = PrototypeSession['activityType'];
import {
  DemoNotice,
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
import { getStudentUiCopy } from './student-copy';
import {
  getOwnSessions,
  getPublishedUnitsWithPublicSummary,
  summarizeSessions,
} from './student-helpers';

const PAGE_SIZE = 6;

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
        status={<StatusBadge status="synthetic" locale={locale} />}
      />

      <DemoNotice variant="synthetic" locale={locale} />

      <SectionCard
        title={copy.learning.statsTitle}
        description={copy.learning.statsDescription}
      >
        <div className="space-y-3">
          <MetricGrid
            columns={4}
            ariaLabel={copy.learning.statsTitle}
            items={[
              {
                label: copy.learning.publishedUnitsLabel,
                value: publishedEntries.length,
                tone: 'primary',
              },
              {
                label: copy.learning.publishedScenariosLabel,
                value: totalScenariosCount,
              },
              {
                label: copy.learning.ownAttemptsLabel,
                value: sessionStats.total,
              },
              {
                label: copy.learning.scoredAttemptsLabel,
                value: sessionStats.scored,
              },
            ]}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            {copy.learning.freeSelectionNote} {copy.common.noCombinedScore}
          </p>
        </div>
      </SectionCard>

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
              { value: 'activity', label: copy.common.activityNames.activity },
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
      ) : visibleEntries.length === 0 ? (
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
        <div className="space-y-6">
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
                  title={publicUnit.title}
                  description={publicUnit.summary ?? undefined}
                  badge={<StatusBadge status="published" locale={locale} />}
                  actions={
                    <Badge variant="outline">
                      {copy.learning.unitVersionPrefix} {publicUnit.version}
                    </Badge>
                  }
                  footer={
                    <>
                      <span className="text-xs font-medium text-muted-foreground">
                        {publishedScenarioCount > 0
                          ? copy.learning.scenariosCount(publishedScenarioCount)
                          : copy.learning.noPublishedScenarios}
                      </span>
                      <Button asChild size="sm">
                        <Link
                          href={localeHref(
                            `/app/learning/${publicUnit.slug}`,
                            locale,
                          )}
                        >
                          <BookOpen className="size-4" aria-hidden="true" />
                          <span>{copy.common.openUnit}</span>
                          <ArrowRight className="size-4" aria-hidden="true" />
                        </Link>
                      </Button>
                    </>
                  }
                >
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {copy.learning.objectivesCount(
                          publicUnit.objectives.length,
                        )}
                      </p>
                      {publicUnit.objectives.length > 0 ? (
                        <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
                          {publicUnit.objectives.map((objective) => (
                            <li key={objective.key}>{objective.text}</li>
                          ))}
                        </ul>
                      ) : null}
                    </div>

                    {availableActivities.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {availableActivities.map((activityType) => (
                          <Badge key={activityType} variant="secondary">
                            {copy.common.activityNames[activityType]}
                          </Badge>
                        ))}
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
    </div>
  );
}
