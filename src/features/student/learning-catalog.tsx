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
import type { UnitPublic } from '@/contracts/dto';
import {
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingState,
  MetricGrid,
  PageHeader,
  Pagination,
  SectionCard,
  SectionHeader,
  StatusBadge,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { m02Client } from '@/features/learning-content/api-client';
import { usePrototype, type PrototypeSession } from '@/features/prototype';
import { getStudentUiCopy } from './student-copy';
import { getOwnSessions, summarizeSessions } from './student-helpers';

type ActivityType = PrototypeSession['activityType'];

const PAGE_SIZE = 6;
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
const ACTIVITY_BADGE_VARIANTS = {
  conversation: 'default',
  activity: 'secondary',
  vocab_focus: 'neutral',
} as const;

function availableActivitiesForUnit(unit: UnitPublic): ActivityType[] {
  const set = new Set<ActivityType>();
  for (const scenario of unit.scenarios) {
    for (const act of scenario.activities) {
      if (act.available) {
        set.add(act.activityType);
      }
    }
  }
  return ACTIVITY_ORDER.filter((type) => set.has(type));
}

export function LearningCatalog({
  initialUnits,
}: {
  initialUnits?: UnitPublic[];
}) {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const { state } = usePrototype();

  const [search, setSearch] = React.useState('');
  const [activityFilter, setActivityFilter] = React.useState('all');
  const [page, setPage] = React.useState(1);

  const [units, setUnits] = React.useState<UnitPublic[]>(initialUnits ?? []);
  const [totalItems, setTotalItems] = React.useState<number>(
    initialUnits?.length ?? 0,
  );
  const [status, setStatus] = React.useState<'loading' | 'ready' | 'error'>(
    initialUnits ? 'ready' : 'loading',
  );
  const [reloadNonce, setReloadNonce] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const list = await m02Client.listPublicUnits({
          page,
          pageSize: PAGE_SIZE,
          sort: 'title',
          direction: 'asc',
          search: search.trim() || undefined,
        });
        const details = await Promise.all(
          list.items.map((item) => m02Client.getPublicUnit(item.slug)),
        );
        if (cancelled) return;
        setUnits(details);
        setTotalItems(Number(list.pagination.total));
        setStatus('ready');
      } catch {
        if (cancelled) return;
        setStatus('error');
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [page, search, reloadNonce, units.length]);

  const ownSessions = React.useMemo(
    () => getOwnSessions(state.sessions, state.activeUserSlug),
    [state.activeUserSlug, state.sessions],
  );
  const sessionStats = React.useMemo(
    () => summarizeSessions(ownSessions),
    [ownSessions],
  );

  const filteredUnits = React.useMemo(() => {
    if (activityFilter === 'all') return units;
    return units.filter((unit) =>
      availableActivitiesForUnit(unit).includes(activityFilter as ActivityType),
    );
  }, [activityFilter, units]);

  const totalScenariosCount = React.useMemo(
    () => units.reduce((sum, u) => sum + u.scenarios.length, 0),
    [units],
  );

  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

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
                value: totalItems,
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

        {status === 'loading' ? (
          <LoadingState label={copy.learning.title} />
        ) : status === 'error' ? (
          <ErrorState
            title={copy.learning.errorTitle}
            description={copy.learning.errorDescription}
            onRetry={() => setReloadNonce((n) => n + 1)}
          />
        ) : totalItems === 0 && !search.trim() && activityFilter === 'all' ? (
          <EmptyState
            title={copy.learning.emptyTitle}
            description={copy.learning.emptyNoUnitsDescription}
          />
        ) : (
          <>
            <SectionHeader
              title={copy.learning.publishedUnitsLabel}
              badge={
                <Badge variant="neutral">
                  <span className="sr-only">
                    {copy.learning.publishedUnitsLabel}:{' '}
                  </span>
                  <span className="tabular-nums" aria-live="polite">
                    {filteredUnits.length}
                  </span>
                </Badge>
              }
            />

            {filteredUnits.length === 0 ? (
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
                  {filteredUnits.map((publicUnit) => {
                    const availableActivities =
                      availableActivitiesForUnit(publicUnit);
                    const publishedScenarioCount = publicUnit.scenarios.length;

                    return (
                      <SectionCard
                        key={publicUnit.slug}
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
                    );
                  })}
                </div>

                <Pagination
                  mode="offset"
                  page={safePage}
                  totalPages={totalPages}
                  totalItems={totalItems}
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
