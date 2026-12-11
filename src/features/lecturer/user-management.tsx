'use client';

import * as React from 'react';
import Link from 'next/link';
import { LockKeyhole, UserCheck, UserX } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import { getUiCopy } from '@/lib/ui/i18n';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  usePrototypeActions,
  useSessions,
  useUsers,
  type PrototypeUser,
} from '@/features/prototype';
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  FilterBar,
  PageHeader,
  Pagination,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLecturerCopy } from './copy';
import { ActionFeedbackAlert } from './shared';

const PAGE_SIZE = 5;
const CELL_DENSITY = 'px-3 xl:px-4';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

function UserMonogram({
  name,
  size = 'md',
}: {
  name: string;
  size?: 'md' | 'lg';
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-primary-subtle font-semibold text-accent-foreground ring-1 ring-primary/15',
        size === 'lg' ? 'size-12 text-sm' : 'size-9 text-xs',
      )}
    >
      {getInitials(name)}
    </span>
  );
}

export function UserManagement() {
  const { profile, locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);
  const uiCopy = getUiCopy(locale);
  const users = useUsers();
  const sessions = useSessions();
  const actions = usePrototypeActions();

  const [search, setSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<
    'all' | 'active' | 'inactive'
  >('all');
  const [page, setPage] = React.useState(1);
  const [pendingToggle, setPendingToggle] = React.useState<{
    userSlug: string;
    nextStatus: 'active' | 'inactive';
  } | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const sessionCountByUser = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const session of sessions) {
      map.set(session.ownerSlug, (map.get(session.ownerSlug) ?? 0) + 1);
    }
    return map;
  }, [sessions]);

  const students = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return users
      .filter((user) => user.role === 'student')
      .filter((user) => {
        if (statusFilter !== 'all' && user.status !== statusFilter) {
          return false;
        }
        if (!query) return true;
        return (
          user.name.toLowerCase().includes(query) ||
          user.email.toLowerCase().includes(query) ||
          user.slug.toLowerCase().includes(query)
        );
      });
  }, [search, statusFilter, users]);

  const totalPages = Math.max(1, Math.ceil(students.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedStudents = React.useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return students.slice(start, start + PAGE_SIZE);
  }, [safePage, students]);

  const hasActiveFilters = search.trim().length > 0 || statusFilter !== 'all';

  const renderStudentCard = (user: PrototypeUser) => {
    const nextStatus = user.status === 'active' ? 'inactive' : 'active';
    return (
      <article className={cn(cardVariants(), 'p-4')}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <UserMonogram name={user.name} size="lg" />
            <Link
              href={localeHref(`/admin/users/${user.slug}`, locale)}
              className="inline-flex min-h-11 min-w-0 items-center text-base font-semibold leading-tight text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {user.name}
            </Link>
          </div>
          <StatusBadge
            status={user.status}
            locale={locale}
            className="shrink-0"
          />
        </div>
        <p className="mt-2 break-words text-sm text-muted-foreground">
          {user.email}
        </p>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3">
          <div className="space-y-0.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.users.columns.locale}
            </dt>
            <dd className="text-sm text-foreground">
              {user.preferredLocale
                ? user.preferredLocale.toUpperCase()
                : copy.common.notSet}
            </dd>
          </div>
          <div className="space-y-0.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.users.columns.sessions}
            </dt>
            <dd className="text-sm font-semibold tabular-nums text-foreground">
              {sessionCountByUser.get(user.slug) ?? 0}
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button asChild className="w-full sm:flex-1">
            <Link
              href={localeHref(`/admin/users/${user.slug}`, locale)}
              aria-label={`${copy.users.inspectAction}: ${user.name}`}
            >
              {copy.users.inspectAction}
            </Link>
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full sm:flex-1"
            aria-label={`${
              nextStatus === 'active'
                ? copy.users.toggleActiveAction
                : copy.users.toggleInactiveAction
            }: ${user.name}`}
            onClick={() =>
              setPendingToggle({ userSlug: user.slug, nextStatus })
            }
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
        </div>
      </article>
    );
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setPage(1);
  };

  const handleConfirmToggle = () => {
    if (!pendingToggle) return;
    setFeedback(null);
    setActionError(null);
    const outcome = actions.updateUserStatus(
      pendingToggle.userSlug,
      pendingToggle.nextStatus,
    );
    setPendingToggle(null);
    if (!outcome.ok) {
      setActionError(
        `${copy.common.errorPrefix}: ${outcome.reason ?? 'error'}`,
      );
      return;
    }
    setFeedback(copy.common.statusUpdatedFeedback);
  };

  const studentColumns: DataTableColumn<PrototypeUser>[] = [
    {
      id: 'name',
      header: copy.users.columns.name,
      isRowHeader: true,
      headerClassName: CELL_DENSITY,
      cellClassName: CELL_DENSITY,
      cell: (user) => (
        <div className="flex items-center gap-3">
          <UserMonogram name={user.name} />
          <div className="min-w-0 space-y-0.5">
            <Link
              href={localeHref(`/admin/users/${user.slug}`, locale)}
              className="inline-flex min-h-11 min-w-11 items-center font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-0 md:min-w-0"
            >
              {user.name}
            </Link>
            <p className="break-words text-xs text-muted-foreground">
              {user.email}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'locale',
      header: copy.users.columns.locale,
      headerClassName: CELL_DENSITY,
      cellClassName: CELL_DENSITY,
      cell: (user) =>
        user.preferredLocale
          ? user.preferredLocale.toUpperCase()
          : copy.common.notSet,
    },
    {
      id: 'status',
      header: copy.users.columns.status,
      headerClassName: CELL_DENSITY,
      cellClassName: CELL_DENSITY,
      cell: (user) => <StatusBadge status={user.status} locale={locale} />,
    },
    {
      id: 'sessions',
      header: copy.users.columns.sessions,
      align: 'right',
      headerClassName: CELL_DENSITY,
      cellClassName: CELL_DENSITY,
      cell: (user) => sessionCountByUser.get(user.slug) ?? 0,
    },
    {
      id: 'action',
      header: copy.users.columns.action,
      align: 'right',
      headerClassName: CELL_DENSITY,
      cellClassName: CELL_DENSITY,
      cell: (user) => {
        const nextStatus = user.status === 'active' ? 'inactive' : 'active';
        return (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button asChild variant="outline" size="sm">
              <Link
                href={localeHref(`/admin/users/${user.slug}`, locale)}
                aria-label={`${copy.users.inspectAction}: ${user.name}`}
              >
                {copy.users.inspectAction}
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`${
                nextStatus === 'active'
                  ? copy.users.toggleActiveAction
                  : copy.users.toggleInactiveAction
              }: ${user.name}`}
              onClick={() =>
                setPendingToggle({ userSlug: user.slug, nextStatus })
              }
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
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.users.title}
        description={copy.users.description}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          { label: copy.nav.users },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
      />

      <ActionFeedbackAlert feedback={feedback} error={actionError} />

      <div className="grid items-start gap-6 min-[1440px]:grid-cols-[minmax(0,1fr)_18rem]">
        <SectionCard
          title={copy.users.studentsTitle}
          description={copy.users.studentsDescription}
          badge={
            <Badge variant="neutral" size="sm" className="tabular-nums">
              {copy.users.studentCount(students.length)}
            </Badge>
          }
          className="min-w-0"
        >
          <div className="space-y-4">
            <div className="border-b border-border pb-4">
              <FilterBar
                locale={locale}
                className="rounded-none border-0 bg-transparent p-0"
                search={{
                  value: search,
                  onChange: (value) => {
                    setSearch(value);
                    setPage(1);
                  },
                  placeholder: copy.users.searchPlaceholder,
                }}
                filters={[
                  {
                    id: 'user-status',
                    label: copy.users.statusFilterLabel,
                    value: statusFilter,
                    options: [
                      { value: 'all', label: copy.users.allStatuses },
                      {
                        value: 'active',
                        label: locale === 'id' ? 'Aktif' : 'Active',
                      },
                      {
                        value: 'inactive',
                        label: locale === 'id' ? 'Nonaktif' : 'Inactive',
                      },
                    ],
                    onChange: (value) => {
                      setStatusFilter(value as 'all' | 'active' | 'inactive');
                      setPage(1);
                    },
                  },
                ]}
                hasActiveFilters={hasActiveFilters}
                onReset={students.length > 0 ? resetFilters : undefined}
              />
            </div>

            <DataTable
              columns={studentColumns}
              rows={pagedStudents}
              getRowKey={(user) => user.slug}
              caption={copy.users.studentsTitle}
              mobileLayout="cards"
              mobileRender={renderStudentCard}
              locale={locale}
              emptyState={
                hasActiveFilters ? (
                  <EmptyState
                    title={copy.users.filteredEmptyTitle}
                    description={copy.users.filteredEmptyDescription}
                    action={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={resetFilters}
                      >
                        {uiCopy.patterns.filterBar.reset}
                      </Button>
                    }
                  />
                ) : undefined
              }
            />

            {totalPages > 1 ? (
              <Pagination
                mode="offset"
                page={safePage}
                totalPages={totalPages}
                totalItems={students.length}
                onPageChange={setPage}
                locale={locale}
              />
            ) : null}
          </div>
        </SectionCard>

        <SectionCard
          title={copy.users.lecturersTitle}
          description={copy.users.lecturersDescription}
          className="min-w-0 min-[1440px]:sticky min-[1440px]:top-20"
        >
          <div className="grid gap-5 md:max-[1439px]:grid-cols-2 md:max-[1439px]:gap-8">
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <UserMonogram name={profile.name} size="lg" />
                <div className="min-w-0 space-y-1.5">
                  <p className="text-base font-semibold leading-tight text-foreground">
                    {profile.name}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="secondary" size="sm">
                      {copy.users.currentAccountBadge}
                    </Badge>
                    <StatusBadge status={profile.status} locale={locale} />
                  </div>
                  <p className="break-words text-sm text-muted-foreground">
                    {profile.email}
                  </p>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.users.realAccountNote}
              </p>
            </div>

            <div className="space-y-3 border-t border-border pt-5 md:max-[1439px]:border-t-0 md:max-[1439px]:border-l md:max-[1439px]:pl-8 md:max-[1439px]:pt-0">
              <div className="flex flex-wrap items-center gap-2">
                <LockKeyhole
                  className="size-4 text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="font-semibold text-foreground">
                  {copy.users.inviteUnavailableTitle}
                </p>
                <StatusBadge status="unavailable" locale={locale} />
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {copy.users.inviteUnavailableBody}
              </p>
            </div>
          </div>
        </SectionCard>
      </div>

      <ConfirmDialog
        open={pendingToggle !== null}
        onOpenChange={(open) => {
          if (!open) setPendingToggle(null);
        }}
        title={copy.users.confirmToggleTitle}
        description={
          pendingToggle?.nextStatus === 'active'
            ? copy.users.confirmActivateBody
            : copy.users.confirmDeactivateBody
        }
        variant={
          pendingToggle?.nextStatus === 'inactive' ? 'destructive' : 'default'
        }
        locale={locale}
        onConfirm={handleConfirmToggle}
      />
    </div>
  );
}
