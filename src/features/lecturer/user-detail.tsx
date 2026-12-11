'use client';

import * as React from 'react';
import Link from 'next/link';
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
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  MetricGrid,
  PageHeader,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
  type StatCardProps,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
  const [reloadNonce, setReloadNonce] = React.useState(0);

  const detailKey = `${userSlug}:${reloadNonce}`;
  const effectiveViewState: 'loading' | 'ready' | 'not_found' | 'error' =
    loadedKey !== detailKey ? 'loading' : viewState;

  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [togglePending, setTogglePending] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await identityClient.getUser(userSlug);
        if (cancelled) return;
        etagRef.current = res.etag;
        setUser(res.data);

        if (res.data.role === 'student') {
          const [statsRes, resultsRes] = await Promise.all([
            identityClient.getUserStatistics(userSlug).catch(() => null),
            m06Client
              .listResults({
                studentSlug: userSlug,
                page: 1,
                pageSize: 20,
                sort: 'createdAt',
                direction: 'desc',
              })
              .catch(() => null),
          ]);
          if (cancelled) return;
          setStats(statsRes);
          setSessions(resultsRes?.items ?? []);
        } else {
          setStats(null);
          setSessions([]);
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

  const studentStats: StatCardProps[] = [
    {
      label: locale === 'id' ? 'Total sesi' : 'Total sessions',
      value: totalSessions,
    },
    {
      label: locale === 'id' ? 'Sesi berskor' : 'Scored sessions',
      value: scoredSessions,
    },
    {
      label: 'AI Conversation',
      value: countForActivity('conversation'),
      tone: 'primary',
    },
    {
      label: 'AI Activity',
      value: countForActivity('activity'),
      tone: 'secondary',
    },
    {
      label: 'Vocab Focus',
      value: countForActivity('vocab_focus'),
      tone: 'muted',
    },
    {
      label: locale === 'id' ? 'Tanpa skor' : 'Not scored',
      value: Math.max(0, totalSessions - scoredSessions),
    },
  ];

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
      cell: (row) => (
        <Button asChild variant="outline" size="sm">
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
        status={<StatusBadge status={user.status} locale={locale} />}
      />

      <ActionFeedbackAlert feedback={feedback} error={actionError} />

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title={copy.userDetail.profileTitle}>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.userDetail.roleLabel}
              </dt>
              <dd className="mt-1">
                <Badge variant="secondary">
                  {user.role === 'student'
                    ? locale === 'id'
                      ? 'Mahasiswa'
                      : 'Student'
                    : locale === 'id'
                      ? 'Dosen'
                      : 'Lecturer'}
                </Badge>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.userDetail.statusLabel}
              </dt>
              <dd className="mt-1">
                <StatusBadge status={user.status} locale={locale} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.userDetail.emailLabel}
              </dt>
              <dd className="mt-1 text-sm text-foreground">{user.email}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.userDetail.localeLabel}
              </dt>
              <dd className="mt-1 text-sm text-foreground">
                {user.preferredLocale
                  ? user.preferredLocale.toUpperCase()
                  : copy.common.notSet}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.userDetail.createdLabel}
              </dt>
              <dd className="mt-1 text-xs text-muted-foreground">
                {formatUtcTimestamp(user.createdAt, locale)}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.userDetail.updatedLabel}
              </dt>
              <dd className="mt-1 text-xs text-muted-foreground">
                {formatUtcTimestamp(user.updatedAt, locale)}
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard
          title={copy.userDetail.statusActionTitle}
          description={copy.userDetail.statusStudentDescription}
        >
          {user.role === 'student' ? (
            <Button
              type="button"
              variant={nextStatus === 'inactive' ? 'destructive' : 'default'}
              disabled={togglePending}
              onClick={() => setConfirmOpen(true)}
            >
              {nextStatus === 'active'
                ? copy.users.toggleActiveAction
                : copy.users.toggleInactiveAction}
            </Button>
          ) : (
            <Alert variant="info">
              {copy.userDetail.statusLecturerBlockedNote}
            </Alert>
          )}
        </SectionCard>
      </div>

      {user.role === 'student' ? (
        <>
          <SectionCard
            title={copy.userDetail.statsTitle}
            description={copy.userDetail.statsDescription}
          >
            <MetricGrid
              items={studentStats}
              columns={6}
              ariaLabel={copy.userDetail.statsTitle}
            />
          </SectionCard>

          <SectionCard
            title={copy.userDetail.historyTitle}
            description={copy.userDetail.historyDescription}
          >
            <DataTable
              columns={historyColumns}
              rows={sessions}
              getRowKey={(row) => row.session.status.sessionSlug}
              caption={copy.userDetail.historyTitle}
              mobileLayout="cards"
              mobileRender={renderHistoryCard}
              locale={locale}
              emptyState={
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
