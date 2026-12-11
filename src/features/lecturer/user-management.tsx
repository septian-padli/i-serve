'use client';

import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import type { Profile } from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  identityClient,
} from '@/features/identity/api-client';
import {
  ConfirmDialog,
  DataTable,
  DemoNotice,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingState,
  PageHeader,
  Pagination,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { getLecturerCopy } from './copy';
import { ActionFeedbackAlert } from './shared';

const PAGE_SIZE = 10;

export function UserManagement() {
  const { profile, locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  const [search, setSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState<
    'all' | 'student' | 'lecturer'
  >('all');
  const [statusFilter, setStatusFilter] = React.useState<
    'all' | 'active' | 'inactive'
  >('all');
  const [page, setPage] = React.useState(1);
  const [reloadNonce, setReloadNonce] = React.useState(0);

  const [viewState, setViewState] = React.useState<'ready' | 'error'>('ready');
  const [loadedKey, setLoadedKey] = React.useState('');
  const [users, setUsers] = React.useState<Profile[]>([]);
  const [totalItems, setTotalItems] = React.useState(0);

  const queryKey = `${page}:${roleFilter}:${statusFilter}:${search}:${reloadNonce}`;
  const effectiveViewState: 'loading' | 'ready' | 'error' =
    loadedKey !== queryKey ? 'loading' : viewState;

  const [pendingToggle, setPendingToggle] = React.useState<{
    userSlug: string;
    nextStatus: 'active' | 'inactive';
  } | null>(null);
  const [togglePending, setTogglePending] = React.useState(false);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const res = await identityClient.listUsers({
          page,
          pageSize: PAGE_SIZE,
          sort: 'createdAt',
          direction: 'desc',
          role: roleFilter === 'all' ? undefined : roleFilter,
          status: statusFilter === 'all' ? undefined : statusFilter,
          search: search.trim() || undefined,
        });
        if (cancelled) return;
        setUsers(res.items);
        setTotalItems(Number(res.pagination.total) || 0);
        setViewState('ready');
        setLoadedKey(queryKey);
      } catch {
        if (!cancelled) {
          setViewState('error');
          setLoadedKey(queryKey);
        }
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [page, roleFilter, statusFilter, search, reloadNonce, queryKey]);

  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));

  const renderUserCard = (user: Profile) => {
    const nextStatus = user.status === 'active' ? 'inactive' : 'active';
    const isStudent = user.role === 'student';
    return (
      <article className={cn(cardVariants(), 'p-4')}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <Link
              href={localeHref(`/admin/users/${user.slug}`, locale)}
              className="inline-flex min-h-11 items-center text-base font-semibold leading-tight text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {user.name}
            </Link>
            <p className="break-words text-xs text-muted-foreground">
              {user.slug}
            </p>
            <p className="break-words text-sm text-muted-foreground">
              {user.email}
            </p>
          </div>
          <StatusBadge status={user.status} locale={locale} />
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3">
          <div className="space-y-0.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.users.columns.role}
            </dt>
            <dd className="text-sm text-foreground">
              <Badge variant={isStudent ? 'outline' : 'secondary'}>
                {isStudent ? copy.users.roleStudent : copy.users.roleLecturer}
              </Badge>
            </dd>
          </div>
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
        </dl>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Button asChild variant="outline" className="w-full">
            <Link
              href={localeHref(`/admin/users/${user.slug}`, locale)}
              aria-label={`${copy.users.inspectAction}: ${user.name}`}
            >
              {copy.users.inspectAction}
            </Link>
          </Button>
          {isStudent ? (
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={togglePending}
              aria-label={`${
                nextStatus === 'active'
                  ? copy.users.toggleActiveAction
                  : copy.users.toggleInactiveAction
              }: ${user.name}`}
              onClick={() =>
                setPendingToggle({ userSlug: user.slug, nextStatus })
              }
            >
              {nextStatus === 'active'
                ? copy.users.toggleActiveAction
                : copy.users.toggleInactiveAction}
            </Button>
          ) : (
            <div className="flex items-center justify-center rounded-full border border-border px-3 py-2 text-xs text-muted-foreground">
              {copy.users.lecturerReadOnlyTag}
            </div>
          )}
        </div>
      </article>
    );
  };

  const resetFilters = () => {
    setSearch('');
    setRoleFilter('all');
    setStatusFilter('all');
    setPage(1);
  };

  const handleConfirmToggle = async () => {
    if (!pendingToggle || togglePending) return;
    const target = pendingToggle;
    setFeedback(null);
    setActionError(null);
    setTogglePending(true);

    try {
      const current = await identityClient.getUser(target.userSlug);
      if (!current.etag) {
        throw new Error('Missing user ETag');
      }
      await identityClient.setUserStatus(
        target.userSlug,
        target.nextStatus,
        current.etag,
      );
      setPendingToggle(null);
      setFeedback(copy.common.statusUpdatedFeedback);
      setReloadNonce((n) => n + 1);
    } catch (error) {
      setPendingToggle(null);
      setActionError(
        `${copy.common.errorPrefix}: ${
          error instanceof ApiProblemError ? error.message : 'error'
        }`,
      );
    } finally {
      setTogglePending(false);
    }
  };

  const userColumns: DataTableColumn<Profile>[] = [
    {
      id: 'name',
      header: copy.users.columns.name,
      isRowHeader: true,
      cell: (user) => (
        <div className="space-y-0.5">
          <Link
            href={localeHref(`/admin/users/${user.slug}`, locale)}
            className="inline-flex min-h-11 min-w-11 items-center font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-0 md:min-w-0"
          >
            {user.name}
          </Link>
          <p className="text-xs text-muted-foreground">{user.slug}</p>
        </div>
      ),
    },
    {
      id: 'email',
      header: copy.users.columns.email,
      cell: (user) => (
        <span className="text-xs text-muted-foreground">{user.email}</span>
      ),
    },
    {
      id: 'role',
      header: copy.users.columns.role,
      cell: (user) => (
        <Badge variant={user.role === 'student' ? 'outline' : 'secondary'}>
          {user.role === 'student'
            ? copy.users.roleStudent
            : copy.users.roleLecturer}
        </Badge>
      ),
    },
    {
      id: 'locale',
      header: copy.users.columns.locale,
      cell: (user) =>
        user.preferredLocale
          ? user.preferredLocale.toUpperCase()
          : copy.common.notSet,
    },
    {
      id: 'status',
      header: copy.users.columns.status,
      cell: (user) => <StatusBadge status={user.status} locale={locale} />,
    },
    {
      id: 'action',
      header: copy.users.columns.action,
      align: 'right',
      cell: (user) => {
        const nextStatus = user.status === 'active' ? 'inactive' : 'active';
        const isStudent = user.role === 'student';
        return (
          <div className="flex flex-wrap justify-end gap-2">
            <Button asChild variant="outline" size="sm">
              <Link
                href={localeHref(`/admin/users/${user.slug}`, locale)}
                aria-label={`${copy.users.inspectAction}: ${user.name}`}
              >
                {copy.users.inspectAction}
              </Link>
            </Button>
            {isStudent ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={togglePending}
                aria-label={`${
                  nextStatus === 'active'
                    ? copy.users.toggleActiveAction
                    : copy.users.toggleInactiveAction
                }: ${user.name}`}
                onClick={() =>
                  setPendingToggle({ userSlug: user.slug, nextStatus })
                }
              >
                {nextStatus === 'active'
                  ? copy.users.toggleActiveAction
                  : copy.users.toggleInactiveAction}
              </Button>
            ) : null}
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

      <FilterBar
        locale={locale}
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
            id: 'user-role',
            label: copy.users.roleFilterLabel,
            value: roleFilter,
            options: [
              { value: 'all', label: copy.users.allRoles },
              { value: 'student', label: copy.users.roleStudent },
              { value: 'lecturer', label: copy.users.roleLecturer },
            ],
            onChange: (value) => {
              setRoleFilter(value as 'all' | 'student' | 'lecturer');
              setPage(1);
            },
          },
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
        hasActiveFilters={
          search.trim().length > 0 ||
          roleFilter !== 'all' ||
          statusFilter !== 'all'
        }
        onReset={resetFilters}
      />

      <SectionCard
        title={copy.users.studentsTitle}
        description={copy.users.studentsDescription}
      >
        {effectiveViewState === 'loading' ? (
          <LoadingState label={copy.users.loadingLabel} />
        ) : effectiveViewState === 'error' ? (
          <ErrorState
            title={copy.users.errorTitle}
            description={copy.users.errorDescription}
            onRetry={() => setReloadNonce((n) => n + 1)}
          />
        ) : (
          <div className="space-y-4">
            <DataTable
              columns={userColumns}
              rows={users}
              getRowKey={(user) => user.slug}
              caption={copy.users.studentsTitle}
              mobileLayout="cards"
              mobileRender={renderUserCard}
              locale={locale}
              emptyState={
                <EmptyState
                  title={copy.users.emptyTitle}
                  description={copy.users.emptyDescription}
                />
              }
            />
            {totalItems > 0 ? (
              <Pagination
                mode="offset"
                page={page}
                totalPages={totalPages}
                totalItems={totalItems}
                onPageChange={setPage}
                locale={locale}
              />
            ) : null}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title={copy.users.lecturersTitle}
        description={copy.users.lecturersDescription}
      >
        <div className="space-y-6">
          <div className="space-y-1 border-b border-border pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-semibold text-foreground">{profile.name}</p>
              <Badge variant="secondary">
                {copy.users.currentAccountBadge}
              </Badge>
              <StatusBadge status={profile.status} locale={locale} />
            </div>
            <p className="break-words text-sm text-muted-foreground">
              {profile.email}
            </p>
            <p className="text-xs text-muted-foreground">
              {copy.users.realAccountNote}
            </p>
          </div>

          <DemoNotice
            variant="unavailable"
            title={copy.users.inviteUnavailableTitle}
            description={copy.users.inviteUnavailableBody}
            locale={locale}
          />

          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <FormField
              id="lecturer-invite-email"
              label={copy.users.inviteEmailLabel}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  type="email"
                  disabled
                  value=""
                  placeholder={copy.users.inviteEmailPlaceholder}
                />
              )}
            </FormField>
            <Button type="button" variant="outline" disabled>
              {copy.users.inviteDisabledButton}
            </Button>
          </div>
        </div>
      </SectionCard>

      <ConfirmDialog
        open={pendingToggle !== null}
        onOpenChange={(open) => {
          if (!open && !togglePending) setPendingToggle(null);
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
        onConfirm={() => void handleConfirmToggle()}
      />
    </div>
  );
}
