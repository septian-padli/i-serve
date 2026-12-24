'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Compass,
  History,
  Layers,
  ListFilter,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type { AccessSnapshot, UnitCard, UnitCardPage } from '@/contracts/dto';
import {
  EmptyState,
  ErrorState,
  LoadingState,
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
import { useIntentPrefetch } from '@/lib/query/use-intent-prefetch';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { m02Client } from '@/features/learning-content/api-client';
import {
  normalizeStudentCatalogQuery,
  type StudentCatalogQuery,
} from '@/features/learning-content/catalog-query';
import { useQueryClient } from '@tanstack/react-query';
import type { AccessRequest } from '@/lib/query/access-client';
import { useAuthorizedQuery } from '@/lib/query/scoped-queries';
import { keys } from '@/lib/query/keys';
import {
  ProgressMeter,
  deriveUnitProgressStatus,
  splitSyntheticTitle,
} from '@/features/dashboard/dashboard-shared';
import type { ActivityType } from '@/features/dashboard/types';
import { getStudentUiCopy } from './student-copy';
import type { AuthorizedQueryEnvelope } from './unit-cache';
import {
  loadStudentLearningProjection,
  type StudentLearningProjection,
} from './student-data';

const PAGE_SIZE = 6;
const MAX_CARD_OBJECTIVES = 2;
export const CATALOG_SEARCH_DEBOUNCE_MS = 300;

const ACTIVITY_ORDER: readonly ActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

const ACTIVITY_CHIP_ACTIVE: Record<ActivityType, string> = {
  conversation:
    'border-[var(--activity-conversation-line)] bg-[var(--activity-conversation-soft)] text-[var(--activity-conversation-ink)]',
  activity:
    'border-[var(--activity-ai-line)] bg-[var(--activity-ai-soft)] text-[var(--activity-ai-ink)]',
  vocab_focus:
    'border-[var(--activity-vocab-line)] bg-[var(--activity-vocab-soft)] text-[var(--activity-vocab-ink)]',
};

/** Canonical context for one catalog page: one parser for key, access and GET. */
export function catalogQueryContext(input: {
  readonly page: number;
  readonly search: string;
}): StudentCatalogQuery {
  return normalizeStudentCatalogQuery({
    page: input.page,
    pageSize: PAGE_SIZE,
    search: input.search,
    sort: 'title',
    direction: 'asc',
  });
}

/**
 * Card pages validate the listed units plus the exact page context. The
 * catalog context is what binds the collection revision to this page/search.
 */
export function catalogAccessRequest(
  data: Pick<UnitCardPage, 'items'>,
  context: StudentCatalogQuery,
): AccessRequest {
  return {
    unitSlugs: data.items.map((card) => card.slug),
    catalog: context,
  };
}

/**
 * Atomic fetch/validation consistency: a card page may only be displayed when
 * the fresh snapshot revision is the revision embedded in that page.
 */
export function catalogRevisionMatches(
  data: Pick<UnitCardPage, 'revision'>,
  snapshot: Pick<AccessSnapshot, 'catalog'>,
): boolean {
  return snapshot.catalog?.revision === data.revision;
}

/** Keeps the established conversation → activity → vocab focus display order. */
export function orderAvailableActivities(
  activities: readonly ActivityType[],
): ActivityType[] {
  const present = new Set(activities);
  return ACTIVITY_ORDER.filter((type) => present.has(type));
}

export interface CatalogProjectionInput {
  readonly slugs: string[];
  readonly revision?: string;
  readonly enabled: boolean;
}

/**
 * Personal projection is derived only from the active card page. During a warm
 * revisit the cached envelope supplies the same slugs/revision so an unchanged
 * page keeps its projection cache; an error or missing catalog disables it.
 */
export function catalogProjectionInput(
  source: {
    readonly catalogError: boolean;
    readonly data?: UnitCardPage | null;
    readonly cachedEnvelope?: AuthorizedQueryEnvelope<UnitCardPage> | null;
    readonly initialCards?: readonly UnitCard[] | null;
  },
  role: 'student' | 'lecturer',
): CatalogProjectionInput {
  const cards = source.catalogError
    ? null
    : (source.data ?? source.cachedEnvelope?.value ?? null);
  const items = source.catalogError
    ? []
    : (cards?.items ?? source.initialCards ?? []);
  const slugs = [...new Set(items.map((card) => card.slug))];
  return {
    slugs,
    revision: cards?.revision,
    enabled: role === 'student' && !source.catalogError && slugs.length > 0,
  };
}

/**
 * Single card-page data request. It never fetches unit details: a card summary
 * is not a UnitPublic and must not seed the detail cache.
 */
export function fetchCatalogCardPage(
  context: StudentCatalogQuery,
  options?: {
    readonly signal?: AbortSignal;
    readonly client?: Pick<typeof m02Client, 'listPublicUnitCards'>;
  },
): Promise<UnitCardPage> {
  const client = options?.client ?? m02Client;
  return client.listPublicUnitCards(
    {
      page: context.page,
      pageSize: context.pageSize,
      sort: context.sort,
      direction: context.direction,
      search: context.search || undefined,
    },
    { signal: options?.signal },
  );
}

/**
 * Debounces the search query while the raw input stays immediate. A new
 * keystroke cancels the previous timer, so obsolete requests never race the
 * latest one; every settled search returns to the first page.
 */
export function scheduleCatalogSearch(
  input: string,
  settle: (next: { search: string; page: 1 }) => void,
  timers: {
    setTimeout: (handler: () => void, ms: number) => number;
    clearTimeout: (handle: number) => void;
  } = {
    setTimeout: (handler, ms) => window.setTimeout(handler, ms),
    clearTimeout: (handle) => window.clearTimeout(handle),
  },
): () => void {
  // Clearing the field settles immediately in `catalogSearchInputChange`.
  // A delayed empty-search callback would reset a later pagination click.
  if (input === '') return () => undefined;
  const handle = timers.setTimeout(() => {
    settle({ search: input, page: 1 });
  }, CATALOG_SEARCH_DEBOUNCE_MS);
  return () => timers.clearTimeout(handle);
}

/**
 * Immediate search-input update: clearing the field clears the settled query
 * without waiting for the debounce; any change resets pagination.
 */
export function catalogSearchInputChange(next: string): {
  readonly input: string;
  readonly settled: string | null;
  readonly page: 1;
} {
  return {
    input: next,
    settled: next === '' ? '' : null,
    page: 1,
  };
}

function CatalogUnitTitleLink({
  href,
  profileSlug,
  unitSlug,
  className,
  children,
}: {
  readonly href: string;
  readonly profileSlug: string;
  readonly unitSlug: string;
  readonly className?: string;
  readonly children: React.ReactNode;
}) {
  const queryKey = React.useMemo(
    () => keys.publicUnit(profileSlug, unitSlug),
    [profileSlug, unitSlug],
  );
  const fetcher = React.useCallback(
    ({ signal }: { signal: AbortSignal }) =>
      m02Client.getPublicUnit(unitSlug, { signal }),
    [unitSlug],
  );
  const intent = useIntentPrefetch({
    queryKey,
    fetcher,
    ttl: 'publishedContent',
  });
  return (
    <Link href={href} className={className} {...intent}>
      {children}
    </Link>
  );
}

export function LearningCatalog({
  initialCards,
}: {
  initialCards?: UnitCard[];
}) {
  const { profile, locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const searchInputId = React.useId();
  const [selectedActivities, setSelectedActivities] = React.useState<
    ActivityType[]
  >([]);
  const [page, setPage] = React.useState(1);
  // Search keeps local immediate input state; queries observe the debounced
  // value so fast typing cancels obsolete fetches instead of racing them.
  const [searchInput, setSearchInput] = React.useState('');
  const [search, setSearch] = React.useState('');
  React.useEffect(
    () =>
      scheduleCatalogSearch(searchInput, ({ search: next, page: nextPage }) => {
        setSearch(next);
        setPage(nextPage);
      }),
    [searchInput],
  );
  const queryClient = useQueryClient();
  const catalogContext = React.useMemo(
    () => catalogQueryContext({ page, search }),
    [page, search],
  );
  const catalogQuery = useAuthorizedQuery<UnitCardPage>({
    profileSlug: profile.slug,
    role: 'student',
    queryKey: keys.studentCatalogCards(profile.slug, catalogContext),
    fetch: ({ signal }) => fetchCatalogCardPage(catalogContext, { signal }),
    accessFor: (data) => catalogAccessRequest(data, catalogContext),
    // The card page carries its own page-scoped revision; the fresh access
    // snapshot must prove the same revision or the hook refetches once and
    // then fails closed.
    consistency: (data, snapshot) => catalogRevisionMatches(data, snapshot),
    ttl: 'publishedContent',
    enabled: profile.role === 'student',
  });
  // Server-rendered fixtures may fill SSR markup, but client revisits never
  // trust initial props: cached data is shown only after fresh validation.
  const allowInitial = typeof window === 'undefined';
  const initialDisplayCards =
    allowInitial && initialCards && initialCards.length > 0
      ? initialCards
      : undefined;
  const cards = React.useMemo<UnitCard[]>(
    () =>
      catalogQuery.status === 'error'
        ? []
        : (catalogQuery.data?.items ?? initialDisplayCards ?? []),
    [catalogQuery.status, catalogQuery.data, initialDisplayCards],
  );
  const totalItems =
    catalogQuery.status === 'error'
      ? 0
      : catalogQuery.data
        ? Number(catalogQuery.data.pagination.total)
        : (initialDisplayCards?.length ?? 0);
  // Warm revisit: the cached envelope yields the slugs and collection
  // revision for the projection key without displaying any cached catalog
  // data. The projection's own access check still runs before it renders.
  const catalogKey = keys.studentCatalogCards(profile.slug, catalogContext);
  const cachedCatalogEnvelope =
    queryClient.getQueryData<AuthorizedQueryEnvelope<UnitCardPage>>(catalogKey);
  const projectionInput = catalogProjectionInput(
    {
      catalogError: catalogQuery.status === 'error',
      data: catalogQuery.data,
      cachedEnvelope: cachedCatalogEnvelope,
      initialCards: initialDisplayCards,
    },
    profile.role,
  );
  const projectionQuery = useAuthorizedQuery<StudentLearningProjection>({
    profileSlug: profile.slug,
    role: 'student',
    queryKey: keys.studentDashboardProjection(
      profile.slug,
      projectionInput.slugs,
      projectionInput.revision,
    ),
    fetch: ({ signal }) =>
      loadStudentLearningProjection(projectionInput.slugs, { signal }),
    access: {},
    ttl: 'personalProjection',
    enabled: projectionInput.enabled,
  });
  const projection: {
    state: 'loading' | 'ready' | 'error';
    data: StudentLearningProjection | null;
  } =
    projectionQuery.status === 'error'
      ? { state: 'error', data: null }
      : projectionQuery.status === 'ready'
        ? { state: 'ready', data: projectionQuery.data }
        : { state: 'loading', data: null };
  const status: 'loading' | 'ready' | 'error' =
    catalogQuery.status === 'loading'
      ? initialDisplayCards
        ? 'ready'
        : 'loading'
      : catalogQuery.status === 'error'
        ? 'error'
        : 'ready';
  const refreshError =
    catalogQuery.status === 'ready' ? catalogQuery.refreshError : null;
  const unitSessionStats = projection.data?.unitAttemptSummaries ?? {};
  const unitProgressMap = projection.data?.progressByUnit ?? {};

  const isAllActivities = selectedActivities.length === 0;

  const filteredCards = React.useMemo(() => {
    if (isAllActivities) return cards;
    return cards.filter((card) =>
      orderAvailableActivities(card.availableActivities).some((type) =>
        selectedActivities.includes(type),
      ),
    );
  }, [isAllActivities, selectedActivities, cards]);

  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const hasActiveFilters = search.trim().length > 0 || !isAllActivities;
  const displayedUnitCount = isAllActivities
    ? totalItems
    : filteredCards.length;

  const handleSearchChange = (next: string) => {
    const change = catalogSearchInputChange(next);
    setSearchInput(change.input);
    if (change.settled !== null) {
      setSearch(change.settled);
    }
    setPage(change.page);
  };

  const handleSelectAllActivities = () => {
    setSelectedActivities([]);
    setPage(1);
  };

  const handleToggleActivity = (activityType: ActivityType) => {
    setSelectedActivities((prev) =>
      prev.includes(activityType)
        ? prev.filter((item) => item !== activityType)
        : ACTIVITY_ORDER.filter(
            (item) => item === activityType || prev.includes(item),
          ),
    );
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearch('');
    setSearchInput('');
    setSelectedActivities([]);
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

      <div className="flex items-center gap-2.5 lg:justify-between lg:gap-4">
        <div
          role="group"
          aria-label={copy.learning.activityFilterLabel}
          className="hidden lg:flex lg:flex-wrap lg:items-center lg:gap-2"
        >
          <ChipButton
            aria-pressed={isAllActivities}
            onClick={handleSelectAllActivities}
          >
            {copy.learning.allActivitiesOption}
          </ChipButton>

          {ACTIVITY_ORDER.map((activityType) => {
            const Icon = ACTIVITY_ICON[activityType];
            const isSelected = selectedActivities.includes(activityType);
            return (
              <ChipButton
                key={activityType}
                aria-pressed={isSelected}
                onClick={() => handleToggleActivity(activityType)}
                className={cn(isSelected && ACTIVITY_CHIP_ACTIVE[activityType])}
              >
                <Icon aria-hidden="true" />
                <span>{copy.common.activityNames[activityType]}</span>
              </ChipButton>
            );
          })}
        </div>

        <div className="relative flex min-w-0 flex-1 items-center lg:min-w-60 lg:max-w-md">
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
            value={searchInput}
            onChange={(event) => handleSearchChange(event.target.value)}
            placeholder={copy.learning.searchPlaceholder}
            className={cn('pl-10', searchInput.length > 0 && 'pr-10')}
          />
          {searchInput.length > 0 ? (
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

        <div className="shrink-0 lg:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className={cn(
                  'min-h-11',
                  isAllActivities
                    ? 'w-11 px-0 sm:w-auto sm:px-4'
                    : 'px-3 sm:px-4',
                )}
                aria-label={copy.learning.activityFilterLabel}
                title={copy.learning.activityFilterLabel}
              >
                <ListFilter className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {copy.learning.activityFilterLabel}
                </span>
                {!isAllActivities ? (
                  <span
                    className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-[0.7rem] font-semibold text-primary-foreground tabular-nums"
                    aria-hidden="true"
                  >
                    {selectedActivities.length}
                  </span>
                ) : null}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
              <DropdownMenuLabel>
                {copy.learning.activityFilterLabel}
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={(event) => {
                  event.preventDefault();
                  handleSelectAllActivities();
                }}
                aria-checked={isAllActivities}
                role="menuitemcheckbox"
              >
                <span
                  className={cn(
                    'flex size-4 items-center justify-center rounded-sm border border-border',
                    isAllActivities && 'bg-primary text-primary-foreground',
                  )}
                  aria-hidden="true"
                >
                  {isAllActivities ? <Check className="size-3" /> : null}
                </span>
                <span>{copy.learning.allActivitiesOption}</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {ACTIVITY_ORDER.map((activityType) => {
                const Icon = ACTIVITY_ICON[activityType];
                const checked = selectedActivities.includes(activityType);
                return (
                  <DropdownMenuItem
                    key={activityType}
                    onSelect={(event) => {
                      event.preventDefault();
                      handleToggleActivity(activityType);
                    }}
                    aria-checked={checked}
                    role="menuitemcheckbox"
                  >
                    <span
                      className={cn(
                        'flex size-4 items-center justify-center rounded-sm border border-border',
                        checked && 'bg-primary text-primary-foreground',
                      )}
                      aria-hidden="true"
                    >
                      {checked ? <Check className="size-3" /> : null}
                    </span>
                    <Icon
                      className="size-4 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <span>{copy.common.activityNames[activityType]}</span>
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {refreshError ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground"
        >
          <span>{copy.learning.errorDescription}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => catalogQuery.refetch()}
          >
            {getUiCopy(locale).actions.retry}
          </Button>
        </div>
      ) : null}

      {status === 'loading' ? (
        <LoadingState label={copy.learning.title} />
      ) : status === 'error' ? (
        <ErrorState
          title={copy.learning.errorTitle}
          description={copy.learning.errorDescription}
          onRetry={() => void catalogQuery.refetch()}
          locale={locale}
        />
      ) : totalItems === 0 && !search.trim() && isAllActivities ? (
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
                  {displayedUnitCount}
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

          {filteredCards.length === 0 ? (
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
              <div className="grid gap-5 lg:grid-cols-2">
                {filteredCards.map((card, index) => {
                  const unitHref = localeHref(
                    `/app/learning/${card.slug}`,
                    locale,
                  );
                  const { isSynthetic, cleanTitle } = splitSyntheticTitle(
                    card.title,
                  );
                  const unitNumber = (safePage - 1) * PAGE_SIZE + index + 1;
                  const unitStats = unitSessionStats[card.slug];
                  const unitProgress = unitProgressMap[card.slug];
                  const {
                    hasReadyProgress,
                    unitTotal,
                    unitCompleted,
                    isUnitCompleted,
                    isUnitInProgress,
                    unitPercent,
                  } = deriveUnitProgressStatus(unitProgress);
                  const availableActivities = orderAvailableActivities(
                    card.availableActivities,
                  );
                  const publishedScenarioCount = card.scenarioCount;
                  const visibleObjectives = card.objectives.slice(
                    0,
                    MAX_CARD_OBJECTIVES,
                  );
                  const hiddenObjectiveCount = Math.max(
                    0,
                    card.objectiveCount - visibleObjectives.length,
                  );
                  const ctaLabel = isUnitCompleted
                    ? copy.learning.reviewUnitAction
                    : isUnitInProgress
                      ? copy.learning.continueUnitAction
                      : copy.common.openUnit;

                  return (
                    <Card
                      key={card.slug}
                      className="group relative flex h-full flex-col justify-between overflow-hidden transition-[border-color,box-shadow,transform] duration-150 hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-[var(--shadow-raised)] has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring"
                    >
                      <CardHeader className="space-y-2 pb-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-display text-xs font-medium tracking-wide text-muted-foreground tabular-nums">
                            {copy.learning.unitIndexLabel(unitNumber)}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {isSynthetic ? (
                              <Badge
                                variant="neutral"
                                size="sm"
                                className="hidden sm:inline-flex"
                              >
                                {copy.learning.syntheticBadgeLabel}
                              </Badge>
                            ) : null}
                            {isUnitCompleted ? (
                              <Badge variant="success" size="sm">
                                <CheckCircle2 aria-hidden="true" />
                                {copy.learning.unitCompletedLabel}
                              </Badge>
                            ) : isUnitInProgress ? (
                              <Badge variant="default" size="sm">
                                {copy.learning.unitInProgressLabel}
                              </Badge>
                            ) : null}
                          </div>
                        </div>
                        <CardTitle className="text-lg leading-snug tracking-tight">
                          <CatalogUnitTitleLink
                            href={unitHref}
                            profileSlug={profile.slug}
                            unitSlug={card.slug}
                            className="transition-colors duration-150 after:absolute after:inset-0 group-hover:text-primary focus-visible:outline-none"
                          >
                            {cleanTitle}
                          </CatalogUnitTitleLink>
                        </CardTitle>
                        {card.summary ? (
                          <CardDescription className="line-clamp-2">
                            {card.summary}
                          </CardDescription>
                        ) : null}
                      </CardHeader>

                      <CardContent
                        className={cn(
                          'flex flex-1 flex-col justify-between gap-4 pb-4',
                          !(projection.state === 'ready' && hasReadyProgress) &&
                            'hidden sm:flex',
                        )}
                      >
                        <div className="hidden space-y-2 sm:block">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h4 className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                              {copy.unitDetail.objectivesTitle}
                            </h4>
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {copy.learning.objectivesCount(
                                card.objectiveCount,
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
                                    className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-primary/80"
                                  />
                                  <span className="line-clamp-1 min-w-0">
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

                        {availableActivities.length > 0 ||
                        (projection.state === 'ready' && hasReadyProgress) ? (
                          <div className="space-y-3 sm:border-t sm:border-border/60 sm:pt-3">
                            {availableActivities.length > 0 ? (
                              <div className="hidden flex-wrap gap-1.5 sm:flex">
                                {availableActivities.map((activityType) => (
                                  <ActivityBadge
                                    key={activityType}
                                    activityType={activityType}
                                    size="sm"
                                  >
                                    {copy.common.activityNames[activityType]}
                                  </ActivityBadge>
                                ))}
                              </div>
                            ) : null}

                            {projection.state === 'ready' &&
                            hasReadyProgress ? (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="text-muted-foreground">
                                    {copy.learning.unitProgressLabel(
                                      unitCompleted,
                                      unitTotal,
                                    )}
                                  </span>
                                  <span className="font-semibold tabular-nums text-foreground">
                                    {unitPercent}%
                                  </span>
                                </div>
                                <ProgressMeter
                                  value={unitPercent}
                                  label={`${cleanTitle} - ${copy.unitDetail.progressTitle}`}
                                  size="sm"
                                />
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </CardContent>

                      <CardFooter className="justify-between gap-3 border-t border-border/60 pt-3.5">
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
                          <span aria-hidden="true" className="hidden sm:inline">
                            ·
                          </span>
                          <span className="hidden items-center gap-1.5 sm:inline-flex">
                            <History
                              className="size-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span>
                              {projection.state === 'ready' && unitStats
                                ? copy.learning.attemptsSummary(
                                    unitStats.sessionCount,
                                    unitStats.scoredCount,
                                  )
                                : copy.common.academicOpenShort}
                            </span>
                          </span>
                        </div>

                        <span
                          aria-hidden="true"
                          className={cn(
                            'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150',
                            isUnitCompleted
                              ? 'border-[var(--control-border)] bg-card text-foreground group-hover:border-primary group-hover:text-primary group-focus-within:border-primary group-focus-within:text-primary'
                              : 'border-primary bg-primary text-primary-foreground group-hover:bg-primary/90',
                          )}
                        >
                          <span>{ctaLabel}</span>
                          <ArrowRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                        </span>
                      </CardFooter>
                    </Card>
                  );
                })}
              </div>

              {totalPages > 1 ? (
                <Pagination
                  mode="offset"
                  page={safePage}
                  totalPages={totalPages}
                  totalItems={totalItems}
                  onPageChange={setPage}
                  locale={locale}
                />
              ) : null}

              <p className="flex items-start gap-2 pt-1 text-xs leading-relaxed text-muted-foreground">
                <Compass
                  className="mt-0.5 size-3.5 shrink-0 text-secondary"
                  aria-hidden="true"
                />
                <span>
                  {copy.learning.freeSelectionNote}{' '}
                  {copy.common.noCombinedScore}
                </span>
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
