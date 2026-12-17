'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  UserCheck,
  UserX,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import type {
  LecturerResultSummary,
  Profile,
  StatisticsView,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ActivityTypeBadge,
  formatUtcTimestamp,
} from '@/features/dashboard/dashboard-shared';
import {
  ApiProblemError,
  identityClient,
} from '@/features/identity/api-client';
import { m06Client } from '@/features/results/api-client';
import { ACTIVITY_ICON } from '@/components/patterns/activity-badge';
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  MetricGrid,
  PageHeader,
  RowActionLink,
  SectionCard,
  StatusBadge,
  useDataTableUrlState,
  type DataTableColumn,
  type StatCardProps,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { getLecturerCopy } from './copy';
import { ActionFeedbackAlert } from './shared';

export function UserDetail({ userSlug }: { userSlug: string }) {
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  const etagRef = React.useRef<string | null>(null);
  const [viewState, setViewState] = React.useState<
    'ready' | 'not_found' | 'error'
  >('ready');
  const [loadedKey, setLoadedKey] = React.useState('');
  const [user, setUser] = React.useState<Profile | null>(null);
  const [stats, setStats] = React.useState<StatisticsView | null>(null);
  const [sessions, setSessions] = React.useState<LecturerResultSummary[]>([]);
  const [totalItems, setTotalItems] = React.useState(0);
  const [historyState, setHistoryState] = React.useState<
    'loading' | 'ready' | 'error'
  >('loading');
  const [reloadNonce, setReloadNonce] = React.useState(0);
  const urlState = useDataTableUrlState({
    namespace: 'user-detail',
    allowedSorts: ['createdAt'],
    defaultSort: { sort: 'createdAt', direction: 'desc' },
  });
  const page = urlState.page;
  const pageSize = urlState.pageSize;

  const detailKey = `${userSlug}:${reloadNonce}`;
  const effectiveViewState: 'loading' | 'ready' | 'not_found' | 'error' =
    loadedKey !== detailKey ? 'loading' : viewState;

  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [togglePending, setTogglePending] = React.useState(false);
  const [copiedSlug, setCopiedSlug] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!copiedSlug) return;
    const timer = window.setTimeout(() => setCopiedSlug(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedSlug]);

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await identityClient.getUser(userSlug);
        if (cancelled) return;
        etagRef.current = res.etag;
        setUser(res.data);

        if (res.data.role === 'student') {
          const statsRes = await identityClient
            .getUserStatistics(userSlug)
            .catch(() => null);
          if (cancelled) return;
          setStats(statsRes);
        } else {
          setStats(null);
          setSessions([]);
          setTotalItems(0);
          setHistoryState('ready');
        }
        setViewState('ready');
        setLoadedKey(detailKey);
      } catch (error) {
        if (cancelled) return;
        if (
          error instanceof ApiProblemError &&
          (error.status === 404 || error.status === 400)
        ) {
          setViewState('not_found');
        } else {
          setViewState('error');
        }
        setLoadedKey(detailKey);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [userSlug, reloadNonce, detailKey]);

  React.useEffect(() => {
    if (!user || user.role !== 'student') return;
    let cancelled = false;
    async function loadHistory() {
      setHistoryState('loading');
      try {
        const results = await m06Client.listResults({
          studentSlug: userSlug,
          page,
          pageSize,
          sort: (urlState.sorting.sort ?? 'createdAt') as
            'createdAt' | 'updatedAt' | 'studentName' | 'activityType',
          direction: urlState.sorting.direction ?? 'desc',
          search: urlState.search || undefined,
        });
        if (cancelled) return;
        setSessions(results.items);
        setTotalItems(Number(results.pagination.total) || 0);
        setHistoryState('ready');
      } catch {
        if (cancelled) return;
        setHistoryState('error');
      }
    }
    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [
    user,
    userSlug,
    page,
    pageSize,
    urlState.sorting.sort,
    urlState.sorting.direction,
    urlState.search,
    reloadNonce,
  ]);

  const historyTotalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  React.useEffect(() => {
    if (historyState === 'ready' && page > historyTotalPages) {
      urlState.setPage(historyTotalPages);
    }
  }, [historyState, page, historyTotalPages, urlState]);

  if (effectiveViewState === 'loading') {
    return (
      <div className="space-y-6">
        <LoadingState label={copy.userDetail.loadingLabel} />
      </div>
    );
  }

  if (effectiveViewState === 'not_found' || !user) {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.userDetail.notFoundTitle}
          description={copy.userDetail.notFoundDescription}
          action={
            <Button asChild variant="outline">
              <Link href={localeHref('/admin/users', locale)}>
                {copy.nav.backToUsers}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (effectiveViewState === 'error') {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.userDetail.errorTitle}
          description={copy.userDetail.errorDescription}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
      </div>
    );
  }

  const isStudent = user.role === 'student';
  const nextStatus = user.status === 'active' ? 'inactive' : 'active';
  const aggregate = stats?.status === 'ready' ? stats.aggregate : null;
  const totalSessions = Number(aggregate?.sourceSessionCount ?? 0);
  const scoredSessions = Number(aggregate?.scoredSessionCount ?? 0);
  const countForActivity = (
    activity: 'conversation' | 'activity' | 'vocab_focus',
  ) =>
    Number(
      aggregate?.activityBreakdown.find((b) => b.activityType === activity)
        ?.sessionCount ?? 0,
    );

  const ConversationIcon = ACTIVITY_ICON.conversation;
  const ActivityIcon = ACTIVITY_ICON.activity;
  const VocabIcon = ACTIVITY_ICON.vocab_focus;

  const summaryStats: StatCardProps[] = [
    {
      label: locale === 'id' ? 'Total sesi' : 'Total sessions',
      value: totalSessions,
      icon: <BarChart3 className="size-4" />,
    },
    {
      label: locale === 'id' ? 'Sesi berskor' : 'Scored sessions',
      value: scoredSessions,
      tone: 'primary',
      icon: <CheckCircle2 className="size-4 text-primary" />,
    },
    {
      label: locale === 'id' ? 'Tanpa skor' : 'Not scored',
      value: Math.max(0, totalSessions - scoredSessions),
      tone: 'muted',
      icon: <Clock className="size-4" />,
    },
  ];

  const activityStats: StatCardProps[] = [
    {
      label: 'Meet the Guest',
      value: countForActivity('conversation'),
      tone: 'conversation',
      icon: (
        <ConversationIcon className="size-4 text-[var(--activity-conversation-ink)]" />
      ),
    },
    {
      label: 'Catch the Point',
      value: countForActivity('activity'),
      tone: 'ai-activity',
      icon: <ActivityIcon className="size-4 text-[var(--activity-ai-ink)]" />,
    },
    {
      label: 'Language Boost',
      value: countForActivity('vocab_focus'),
      tone: 'vocab-focus',
      icon: <VocabIcon className="size-4 text-[var(--activity-vocab-ink)]" />,
    },
  ];

  const handleCopySlug = async () => {
    try {
      await navigator.clipboard?.writeText(user.slug);
      setCopiedSlug(true);
    } catch {
      // Clipboard may be unavailable in restricted browser contexts.
    }
  };

  const historyColumns: DataTableColumn<LecturerResultSummary>[] = [
    {
      id: 'activity',
      header: copy.results.columns.activity,
      cell: (row) => (
        <ActivityTypeBadge
          locale={locale}
          activityType={row.session.status.activityType}
        />
      ),
    },
    {
      id: 'unitScenario',
      header: copy.results.columns.unitScenario,
      isRowHeader: true,
      cell: (row) => (
        <div className="space-y-0.5">
          <p className="font-medium text-foreground">
            {row.session.scenarioTitle}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.session.unitTitle}
          </p>
        </div>
      ),
    },
    {
      id: 'status',
      header: copy.results.columns.status,
      cell: (row) => {
        const s = row.session.status;
        return (
          <div className="flex flex-wrap gap-1.5">
            <StatusBadge
              status={
                s.interactionStatus === 'created'
                  ? 'pending'
                  : s.interactionStatus
              }
              label={
                s.interactionStatus === 'created'
                  ? locale === 'id'
                    ? 'Dibuat'
                    : 'Created'
                  : undefined
              }
              locale={locale}
            />
            {s.assessmentStatus ? (
              <StatusBadge
                status={
                  s.assessmentStatus === 'not_applicable'
                    ? 'unavailable'
                    : s.assessmentStatus
                }
                label={
                  s.assessmentStatus === 'not_applicable'
                    ? copy.common.noScoreRecorded
                    : undefined
                }
                locale={locale}
              />
            ) : null}
          </div>
        );
      },
    },
    {
      id: 'createdAt',
      header: copy.results.columns.createdAt,
      enableSorting: true,
      sortKey: 'createdAt',
      cell: (row) => (
        <span className="text-xs text-muted-foreground">
          {formatUtcTimestamp(row.session.status.createdAt, locale)}
        </span>
      ),
    },
    {
      id: 'action',
      header: copy.results.columns.action,
      align: 'right',
      hideable: false,
      cell: (row) => (
        <div className="flex justify-end">
          <RowActionLink
            href={localeHref(
              `/admin/results/${row.session.status.sessionSlug}`,
              locale,
            )}
            label={`${copy.userDetail.inspectResultAction}: ${row.session.scenarioTitle}`}
            tooltip={copy.userDetail.inspectResultAction}
          />
        </div>
      ),
    },
  ];

  const renderHistoryCard = (row: LecturerResultSummary) => {
    const s = row.session.status;
    return (
      <article className={cn(cardVariants(), 'p-4')}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <ActivityTypeBadge
            locale={locale}
            activityType={row.session.status.activityType}
          />
          <StatusBadge
            status={
              s.interactionStatus === 'created'
                ? 'pending'
                : s.interactionStatus
            }
            locale={locale}
          />
        </div>

        <div className="mt-3 min-w-0 space-y-1">
          <p className="break-words font-semibold text-foreground">
            {row.session.scenarioTitle}
          </p>
          <p className="break-words text-xs text-muted-foreground">
            {row.session.unitTitle}
          </p>
          <p className="text-xs text-muted-foreground">
            {formatUtcTimestamp(s.createdAt, locale)}
          </p>
        </div>

        <Button asChild variant="outline" className="mt-4 w-full">
          <Link
            href={localeHref(
              `/admin/results/${row.session.status.sessionSlug}`,
              locale,
            )}
            aria-label={`${copy.userDetail.inspectResultAction}: ${row.session.scenarioTitle}`}
          >
            {copy.userDetail.inspectResultAction}
          </Link>
        </Button>
      </article>
    );
  };

  const handleConfirmToggle = async () => {
    if (togglePending) return;
    setFeedback(null);
    setActionError(null);
    setTogglePending(true);

    try {
      let etag = etagRef.current;
      if (!etag) {
        const latest = await identityClient.getUser(user.slug);
        etag = latest.etag;
      }
      if (!etag) {
        throw new Error('Missing user ETag');
      }
      const updated = await identityClient.setUserStatus(
        user.slug,
        nextStatus,
        etag,
      );
      etagRef.current = updated.etag;
      setUser(updated.data);
      setConfirmOpen(false);
      setFeedback(copy.common.statusUpdatedFeedback);
    } catch (error) {
      setConfirmOpen(false);
      if (error instanceof ApiProblemError && error.status === 412) {
        const refreshed = await identityClient
          .getUser(user.slug)
          .catch(() => null);
        if (refreshed) {
          etagRef.current = refreshed.etag;
          setUser(refreshed.data);
        }
      }
      setActionError(
        `${copy.common.errorPrefix}: ${
          error instanceof ApiProblemError ? error.message : 'error'
        }`,
      );
    } finally {
      setTogglePending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={user.name}
        description={user.email}
        backLink={{
          label: copy.nav.backToUsers,
          href: localeHref('/admin/users', locale),
        }}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          {
            label: copy.nav.users,
            href: localeHref('/admin/users', locale),
          },
          { label: user.name },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        actions={
          isStudent ? (
            <Button
              type="button"
              size="sm"
              variant={nextStatus === 'active' ? 'subtle' : 'outline'}
              className={cn(
                nextStatus === 'inactive' &&
                  'border-destructive/30 text-destructive hover:bg-destructive-subtle hover:text-destructive-subtle-foreground',
              )}
              disabled={togglePending}
              onClick={() => setConfirmOpen(true)}
            >
              {nextStatus === 'active' ? (
                <UserCheck aria-hidden="true" />
              ) : (
                <UserX aria-hidden="true" />
              )}
              <span>
                {nextStatus === 'active'
                  ? copy.users.toggleActiveAction
                  : copy.users.toggleInactiveAction}
              </span>
            </Button>
          ) : (
            <Badge variant="neutral">{copy.users.lecturerReadOnlyTag}</Badge>
          )
        }
      />

      <ActionFeedbackAlert feedback={feedback} error={actionError} />

      <SectionCard
        title={copy.userDetail.profileTitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isStudent ? 'outline' : 'secondary'}>
              {isStudent ? copy.users.roleStudent : copy.users.roleLecturer}
            </Badge>
            <StatusBadge status={user.status} locale={locale} />
          </div>
        }
      >
        <div className="space-y-4">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.userDetail.slugLabel}
              </dt>
              <dd className="mt-1 flex items-center gap-1">
                <code
                  className="min-w-0 truncate font-mono text-xs text-foreground"
                  title={user.slug}
                >
                  {user.slug}
                </code>
                <IconButton
                  size="sm"
                  variant="ghost"
                  label={
                    copiedSlug
                      ? copy.userDetail.copiedSlugFeedback
                      : copy.userDetail.copySlugAction
                  }
                  icon={
                    copiedSlug ? (
                      <Check className="text-success" aria-hidden="true" />
                    ) : (
                      <Copy aria-hidden="true" />
                    )
                  }
                  onClick={() => void handleCopySlug()}
                />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.userDetail.localeLabel}
              </dt>
              <dd className="mt-1.5 text-sm text-foreground">
                {user.preferredLocale ? (
                  <Badge variant="outline" size="sm">
                    {user.preferredLocale.toUpperCase()}
                  </Badge>
                ) : (
                  <span className="text-sm text-muted-foreground">
                    {copy.common.notSet}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.userDetail.createdLabel}
              </dt>
              <dd className="mt-1.5 text-sm text-foreground">
                {formatUtcTimestamp(user.createdAt, locale)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.userDetail.updatedLabel}
              </dt>
              <dd className="mt-1.5 text-sm text-foreground">
                {formatUtcTimestamp(user.updatedAt, locale)}
              </dd>
            </div>
          </dl>

          {!isStudent ? (
            <Alert variant="info">
              {copy.userDetail.statusLecturerBlockedNote}
            </Alert>
          ) : null}
        </div>
      </SectionCard>

      {isStudent ? (
        <>
          <SectionCard
            title={copy.userDetail.statsTitle}
            description={copy.userDetail.statsDescription}
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {copy.userDetail.statsSummaryLabel}
                </p>
                <MetricGrid
                  items={summaryStats}
                  columns={3}
                  ariaLabel={copy.userDetail.statsSummaryLabel}
                />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {copy.userDetail.statsActivityLabel}
                </p>
                <MetricGrid
                  items={activityStats}
                  columns={3}
                  ariaLabel={copy.userDetail.statsActivityLabel}
                />
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title={copy.userDetail.historyTitle}
            description={copy.userDetail.historyDescription}
            badge={
              totalItems > 0 ? (
                <Badge variant="neutral">{totalItems}</Badge>
              ) : undefined
            }
          >
            <DataTable
              columns={historyColumns}
              rows={sessions}
              getRowKey={(row) => row.session.status.sessionSlug}
              caption={copy.userDetail.historyTitle}
              state={historyState}
              mobileLayout="cards"
              mobileRender={renderHistoryCard}
              locale={locale}
              preferences={{ tableId: 'lecturer-user-detail-history' }}
              sorting={{
                sort: urlState.sorting.sort,
                direction: urlState.sorting.direction,
                defaultSort: { sort: 'createdAt', direction: 'desc' },
                onChange: urlState.setSorting,
              }}
              pagination={{
                mode: 'server',
                page,
                pageSize,
                totalItems,
                onPageChange: urlState.setPage,
                onPageSizeChange: urlState.setPageSize,
              }}
              toolbar={{
                className: 'border-border/70 bg-background/60 p-3.5',
                search: {
                  value: urlState.searchInput,
                  onChange: urlState.setSearchInput,
                  placeholder: copy.results.searchPlaceholder,
                },
                hasActiveFilters: urlState.hasActiveFilters,
                onReset: urlState.reset,
              }}
              loadingState={
                <LoadingState label={copy.userDetail.loadingLabel} />
              }
              errorState={
                <ErrorState
                  title={copy.userDetail.errorTitle}
                  description={copy.userDetail.errorDescription}
                  onRetry={() => setReloadNonce((n) => n + 1)}
                />
              }
              emptyState={
                <EmptyState
                  title={copy.userDetail.historyEmptyTitle}
                  description={copy.userDetail.historyEmptyDescription}
                  className="items-center border-dashed bg-background/50 py-10 text-center shadow-none"
                />
              }
              noResultsState={
                <EmptyState
                  title={copy.userDetail.historyEmptyTitle}
                  description={copy.userDetail.historyEmptyDescription}
                />
              }
            />
          </SectionCard>
        </>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!togglePending) setConfirmOpen(open);
        }}
        title={copy.users.confirmToggleTitle}
        description={
          nextStatus === 'active'
            ? copy.users.confirmActivateBody
            : copy.users.confirmDeactivateBody
        }
        variant={nextStatus === 'inactive' ? 'destructive' : 'default'}
        locale={locale}
        onConfirm={() => void handleConfirmToggle()}
      />
    </div>
  );
}
