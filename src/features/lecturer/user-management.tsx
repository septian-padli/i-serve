'use client';

import * as React from 'react';
import Link from 'next/link';
import { Eye, MoreHorizontal, UserCheck, UserX } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import { cardVariants } from '@/components/ui/card';
import type { Profile } from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthorizedQuery } from '@/lib/query/scoped-queries';
import { keys } from '@/lib/query/keys';
import {
  ApiProblemError,
  identityClient,
} from '@/features/identity/api-client';
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  SectionCard,
  StatusBadge,
  useDataTableUrlState,
  type DataTableColumn,
} from '@/components/patterns';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { IconButton } from '@/components/ui/icon-button';
import { toast } from 'sonner';
import { getLecturerCopy, type LecturerCopy } from './copy';
import { InvitationManagement } from './invitation-management';
import { invalidateAfterMutation } from './query-helpers';

const USERS_DEFAULT_SORT = { sort: 'createdAt', direction: 'desc' as const };

interface UserRowActionsProps {
  user: Profile;
  locale: UiLocale;
  copy: LecturerCopy;
  togglePending: boolean;
  onRequestToggle: (target: {
    userSlug: string;
    nextStatus: 'active' | 'inactive';
  }) => void;
}

function UserRowActions({
  user,
  locale,
  copy,
  togglePending,
  onRequestToggle,
}: UserRowActionsProps) {
  const openingDialogRef = React.useRef(false);
  const nextStatus = user.status === 'active' ? 'inactive' : 'active';
  const isStudent = user.role === 'student';

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          variant="ghost"
          size="sm"
          className="size-11 md:size-9"
          label={`${copy.users.columns.action}: ${user.name}`}
          icon={<MoreHorizontal aria-hidden="true" />}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          if (openingDialogRef.current) {
            event.preventDefault();
            openingDialogRef.current = false;
          }
        }}
      >
        <DropdownMenuItem asChild>
          <Link href={localeHref(`/admin/users/${user.slug}`, locale)}>
            <Eye aria-hidden="true" />
            <span>{copy.users.inspectAction}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {isStudent ? (
          <DropdownMenuItem
            variant={nextStatus === 'inactive' ? 'destructive' : 'default'}
            disabled={togglePending}
            onSelect={() => {
              openingDialogRef.current = true;
              onRequestToggle({ userSlug: user.slug, nextStatus });
            }}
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
          </DropdownMenuItem>
        ) : (
          <DropdownMenuLabel className="font-normal">
            {copy.users.lecturerReadOnlyTag}
          </DropdownMenuLabel>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function UserManagement() {
  const { profile, locale } = useProtectedSession();
  const queryClient = useQueryClient();
  const copy = getLecturerCopy(locale);

  const urlState = useDataTableUrlState({
    namespace: 'users',
    allowedSorts: ['createdAt', 'name', 'email', 'status'],
    defaultSort: USERS_DEFAULT_SORT,
    filterDefaults: { role: 'all', status: 'all' },
  });
  const search = urlState.search;
  const searchInput = urlState.searchInput;
  const setSearchInput = urlState.setSearchInput;
  const roleFilter =
    (urlState.filters.role as 'all' | 'student' | 'lecturer') ?? 'all';
  const statusFilter =
    (urlState.filters.status as 'all' | 'active' | 'inactive') ?? 'all';
  const page = urlState.page;
  const pageSize = urlState.pageSize;
  const listParams = React.useMemo(
    () => ({
      page,
      pageSize,
      sort: (urlState.sorting.sort ?? 'createdAt') as
        'createdAt' | 'name' | 'email' | 'status',
      direction: urlState.sorting.direction ?? 'desc',
      role: roleFilter === 'all' ? undefined : roleFilter,
      status: statusFilter === 'all' ? undefined : statusFilter,
      search: search || undefined,
    }),
    [
      page,
      pageSize,
      urlState.sorting.sort,
      urlState.sorting.direction,
      roleFilter,
      statusFilter,
      search,
    ],
  );
  const usersQuery = useAuthorizedQuery({
    profileSlug: profile.slug,
    role: 'lecturer',
    queryKey: keys.lecturerUsers(profile.slug, listParams),
    fetch: ({ signal }) => identityClient.listUsers(listParams, { signal }),
    access: {},
    ttl: 'lecturerManagement',
  });
  const usersData = usersQuery.status === 'ready' ? usersQuery.data : null;
  const users = usersData?.items ?? [];
  const totalItems = Number(usersData?.pagination.total ?? 0) || 0;
  const effectiveViewState: 'loading' | 'ready' | 'error' =
    usersQuery.status === 'error'
      ? 'error'
      : usersQuery.status === 'loading'
        ? 'loading'
        : 'ready';
  const usersRefreshError =
    usersQuery.status === 'ready' ? usersQuery.refreshError : null;
  const [pendingToggle, setPendingToggle] = React.useState<{
    userSlug: string;
    nextStatus: 'active' | 'inactive';
  } | null>(null);
  const [togglePending, setTogglePending] = React.useState(false);

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  React.useEffect(() => {
    if (effectiveViewState === 'ready' && page > totalPages) {
      urlState.setPage(totalPages);
    }
  }, [effectiveViewState, page, totalPages, urlState]);
  const accountCountLabel =
    locale === 'id'
      ? `${totalItems} akun`
      : `${totalItems} ${totalItems === 1 ? 'account' : 'accounts'}`;

  const renderLocaleValue = (preferredLocale: Profile['preferredLocale']) =>
    preferredLocale ? (
      <Badge variant="outline" size="sm">
        {preferredLocale.toUpperCase()}
      </Badge>
    ) : (
      <span className="text-xs text-muted-foreground">
        {copy.common.notSet}
      </span>
    );

  const renderUserCard = (user: Profile) => {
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
            <p
              className="truncate font-mono text-[11px] text-muted-foreground/80"
              title={user.slug}
            >
              {user.slug}
            </p>
            <p className="break-words text-sm text-muted-foreground">
              {user.email}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <StatusBadge status={user.status} locale={locale} />
            <UserRowActions
              user={user}
              locale={locale}
              copy={copy}
              togglePending={togglePending}
              onRequestToggle={setPendingToggle}
            />
          </div>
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
              {renderLocaleValue(user.preferredLocale)}
            </dd>
          </div>
        </dl>
      </article>
    );
  };

  const resetFilters = () => {
    urlState.reset();
  };

  const handleConfirmToggle = async () => {
    if (!pendingToggle || togglePending) return;
    const target = pendingToggle;
    setTogglePending(true);

    try {
      await invalidateAfterMutation(
        queryClient,
        { profileSlug: profile.slug, role: 'lecturer' },
        [
          { resource: 'lecturer-user', userSlug: target.userSlug },
          { resource: 'lecturer-users', userSlug: target.userSlug },
        ],
        async () => {
          const current = await identityClient.getUser(target.userSlug);
          if (!current.etag) {
            throw new Error('Missing user ETag');
          }
          await identityClient.setUserStatus(
            target.userSlug,
            target.nextStatus,
            current.etag,
          );
        },
      );
      setPendingToggle(null);
      toast.success(copy.common.statusUpdatedFeedback);
    } catch (error) {
      setPendingToggle(null);
      toast.error(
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
      cellClassName: 'whitespace-nowrap',
      enableSorting: true,
      sortKey: 'name',
      cell: (user) => (
        <div className="min-w-0 space-y-0.5">
          <Link
            href={localeHref(`/admin/users/${user.slug}`, locale)}
            className="inline-flex min-h-11 min-w-11 items-center font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-0 md:min-w-0"
          >
            {user.name}
          </Link>
          <p
            className="max-w-[18ch] truncate font-mono text-[11px] text-muted-foreground/80"
            title={user.slug}
          >
            {user.slug}
          </p>
        </div>
      ),
    },
    {
      id: 'email',
      header: copy.users.columns.email,
      cellClassName: 'whitespace-nowrap',
      enableSorting: true,
      sortKey: 'email',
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
      cellClassName: 'whitespace-nowrap',
      cell: (user) => renderLocaleValue(user.preferredLocale),
    },
    {
      id: 'status',
      header: copy.users.columns.status,
      enableSorting: true,
      sortKey: 'status',
      cell: (user) => <StatusBadge status={user.status} locale={locale} />,
    },
    {
      id: 'action',
      header: copy.users.columns.action,
      align: 'right',
      hideable: false,
      cell: (user) => (
        <div className="flex justify-end">
          <UserRowActions
            user={user}
            locale={locale}
            copy={copy}
            togglePending={togglePending}
            onRequestToggle={setPendingToggle}
          />
        </div>
      ),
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

      <SectionCard
        title={copy.users.studentsTitle}
        description={copy.users.studentsDescription}
        badge={
          effectiveViewState === 'ready' ? (
            <Badge variant="neutral">{accountCountLabel}</Badge>
          ) : undefined
        }
      >
        <div className="space-y-4">
          {usersRefreshError ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
            >
              <span>
                {locale === 'id'
                  ? 'Gagal memperbarui daftar pengguna. Data terakhir tetap ditampilkan.'
                  : 'Unable to refresh users. Showing the last loaded data.'}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => usersQuery.refetch()}
              >
                {locale === 'id' ? 'Coba lagi' : 'Try again'}
              </Button>
            </div>
          ) : null}
          <DataTable
            columns={userColumns}
            rows={users}
            getRowKey={(user) => user.slug}
            caption={copy.users.studentsTitle}
            state={effectiveViewState}
            refreshing={
              usersQuery.status === 'ready' && usersQuery.isRefreshing
            }
            mobileLayout="cards"
            mobileRender={renderUserCard}
            locale={locale}
            preferences={{ tableId: 'lecturer-users' }}
            sorting={{
              sort: urlState.sorting.sort,
              direction: urlState.sorting.direction,
              defaultSort: USERS_DEFAULT_SORT,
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
              variant: 'embedded',
              search: {
                value: searchInput,
                onChange: setSearchInput,
                placeholder: copy.users.searchPlaceholder,
              },
              filters: [
                {
                  id: 'user-role',
                  label: copy.users.roleFilterLabel,
                  value: roleFilter,
                  options: [
                    { value: 'all', label: copy.users.allRoles },
                    { value: 'student', label: copy.users.roleStudent },
                    { value: 'lecturer', label: copy.users.roleLecturer },
                  ],
                  onChange: (value) => urlState.setFilter('role', value),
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
                  onChange: (value) => urlState.setFilter('status', value),
                },
              ],
              hasActiveFilters: urlState.hasActiveFilters,
              onReset: resetFilters,
            }}
            loadingState={<LoadingState label={copy.users.loadingLabel} />}
            errorState={
              <ErrorState
                title={copy.users.errorTitle}
                description={copy.users.errorDescription}
                onRetry={() => void usersQuery.refetch()}
                locale={locale}
              />
            }
            emptyState={
              <EmptyState
                title={copy.users.emptyTitle}
                description={copy.users.emptyDescription}
              />
            }
            noResultsState={
              <EmptyState
                title={copy.users.emptyTitle}
                description={copy.users.emptyDescription}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    onClick={resetFilters}
                  >
                    {locale === 'id' ? 'Atur ulang filter' : 'Reset filters'}
                  </Button>
                }
              />
            }
          />
        </div>
      </SectionCard>

      <SectionCard
        title={copy.users.lecturersTitle}
        description={copy.users.lecturersDescription}
      >
        <div className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-0.5">
              <p className="text-base font-semibold text-foreground">
                {profile.name}
              </p>
              <p className="break-words text-sm text-muted-foreground">
                {profile.email}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Badge variant="secondary">
                {copy.users.currentAccountBadge}
              </Badge>
              <StatusBadge status={profile.status} locale={locale} />
            </div>
          </div>
          <p className="border-t border-border/70 pt-3 text-xs leading-relaxed text-muted-foreground">
            {copy.users.realAccountNote}
          </p>
        </div>
      </SectionCard>

      <InvitationManagement />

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
        confirmIcon={
          pendingToggle?.nextStatus === 'active' ? (
            <UserCheck aria-hidden="true" />
          ) : (
            <UserX aria-hidden="true" />
          )
        }
        variant={
          pendingToggle?.nextStatus === 'inactive' ? 'destructive' : 'success'
        }
        locale={locale}
        onConfirm={() => void handleConfirmToggle()}
      />
    </div>
  );
}
