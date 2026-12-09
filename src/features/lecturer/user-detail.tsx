'use client';

import * as React from 'react';
import Link from 'next/link';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ActivityTypeBadge,
  SessionOutcomeDisplay,
  formatUtcTimestamp,
} from '@/features/dashboard/dashboard-shared';
import {
  usePrototypeActions,
  useSessions,
  useUsers,
  type PrototypeSession,
} from '@/features/prototype';
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  MetricGrid,
  PageHeader,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
  type StatCardProps,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLecturerCopy } from './copy';
import {
  ActionFeedbackAlert,
  LecturerRouteStrip,
  LecturerSyntheticBanner,
} from './shared';

export function UserDetail({ userSlug }: { userSlug: string }) {
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);
  const users = useUsers();
  const sessions = useSessions();
  const actions = usePrototypeActions();

  const user = users.find((item) => item.slug === userSlug);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  if (!user) {
    return (
      <div className="space-y-6">
        <LecturerRouteStrip locale={locale} />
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

  const userSessions = sessions.filter(
    (session) => session.ownerSlug === user.slug,
  );
  const nextStatus = user.status === 'active' ? 'inactive' : 'active';

  const studentStats: StatCardProps[] = [
    {
      label: locale === 'id' ? 'Total sesi' : 'Total sessions',
      value: userSessions.length,
      tone: 'primary',
    },
    {
      label: locale === 'id' ? 'Sesi berskor' : 'Scored sessions',
      value: userSessions.filter((s) => s.finalScore !== null).length,
    },
    {
      label: 'AI Conversation',
      value: userSessions.filter((s) => s.activityType === 'conversation')
        .length,
    },
    {
      label: 'AI Activity',
      value: userSessions.filter((s) => s.activityType === 'activity').length,
    },
    {
      label: 'Vocab Focus',
      value: userSessions.filter((s) => s.activityType === 'vocab_focus')
        .length,
    },
    {
      label: locale === 'id' ? 'Tanpa skor' : 'Not scored',
      value: userSessions.filter((s) => s.finalScore === null).length,
      tone: 'muted',
    },
  ];

  const historyColumns: DataTableColumn<PrototypeSession>[] = [
    {
      id: 'activity',
      header: copy.results.columns.activity,
      cell: (session) => (
        <ActivityTypeBadge
          locale={locale}
          activityType={session.activityType}
        />
      ),
    },
    {
      id: 'unitScenario',
      header: copy.results.columns.unitScenario,
      isRowHeader: true,
      cell: (session) => (
        <div className="space-y-0.5">
          <p className="font-medium text-foreground">{session.scenarioTitle}</p>
          <p className="text-xs text-muted-foreground">{session.unitTitle}</p>
        </div>
      ),
    },
    {
      id: 'status',
      header: copy.results.columns.status,
      cell: (session) => (
        <SessionOutcomeDisplay
          locale={locale}
          summary={{
            status: {
              sessionSlug: session.canonicalSlug,
              activityType: session.activityType,
              interactionStatus: session.interactionStatus,
              endReason: session.endReason,
              assessmentStatus: session.assessmentStatus,
              feedbackStatus: session.feedbackStatus,
              stateRevision: session.stateRevision,
              startedAt: session.startedAt,
              endedAt: session.endedAt,
              createdAt: session.createdAt,
              updatedAt: session.updatedAt,
              pollAfterMs: session.pollAfterMs,
            },
            unitSlug: session.unitSlug,
            scenarioSlug: session.scenarioSlug,
            unitTitle: session.unitTitle,
            scenarioTitle: session.scenarioTitle,
            finalScore: session.finalScore,
          }}
        />
      ),
    },
    {
      id: 'createdAt',
      header: copy.results.columns.createdAt,
      cell: (session) => (
        <span className="text-xs text-muted-foreground">
          {formatUtcTimestamp(session.createdAt, locale)}
        </span>
      ),
    },
    {
      id: 'action',
      header: copy.results.columns.action,
      align: 'right',
      cell: (session) => (
        <Button asChild variant="outline" size="sm">
          <Link href={localeHref(`/admin/results/${session.slug}`, locale)}>
            {copy.userDetail.inspectResultAction}
          </Link>
        </Button>
      ),
    },
  ];

  const handleConfirmToggle = () => {
    setFeedback(null);
    setActionError(null);
    const outcome = actions.updateUserStatus(user.slug, nextStatus);
    setConfirmOpen(false);
    if (!outcome.ok) {
      setActionError(
        `${copy.common.errorPrefix}: ${outcome.reason ?? 'error'}`,
      );
      return;
    }
    setFeedback(copy.common.statusUpdatedFeedback);
  };

  return (
    <div className="space-y-6">
      <LecturerRouteStrip locale={locale} />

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

      <LecturerSyntheticBanner locale={locale} />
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
          title={copy.userDetail.statusPreviewTitle}
          description={copy.userDetail.statusPreviewDescription}
          badge={<StatusBadge status="synthetic" locale={locale} />}
        >
          <Button
            type="button"
            variant={nextStatus === 'inactive' ? 'destructive' : 'default'}
            onClick={() => setConfirmOpen(true)}
          >
            {nextStatus === 'active'
              ? copy.users.toggleActiveAction
              : copy.users.toggleInactiveAction}
          </Button>
        </SectionCard>
      </div>

      {user.role === 'student' ? (
        <>
          <SectionCard
            title={copy.userDetail.statsTitle}
            description={copy.userDetail.statsDescription}
            badge={<StatusBadge status="synthetic" locale={locale} />}
          >
            <MetricGrid items={studentStats} columns={6} />
          </SectionCard>

          <SectionCard
            title={copy.userDetail.historyTitle}
            description={copy.userDetail.historyDescription}
          >
            <DataTable
              columns={historyColumns}
              rows={userSessions}
              getRowKey={(session) => session.slug}
              caption={copy.userDetail.historyTitle}
              mobileLayout="cards"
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
        onOpenChange={setConfirmOpen}
        title={copy.users.confirmToggleTitle}
        description={
          nextStatus === 'active'
            ? copy.users.confirmActivateBody
            : copy.users.confirmDeactivateBody
        }
        variant={nextStatus === 'inactive' ? 'destructive' : 'default'}
        locale={locale}
        onConfirm={handleConfirmToggle}
      />
    </div>
  );
}
