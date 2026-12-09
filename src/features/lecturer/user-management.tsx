'use client';

import * as React from 'react';
import Link from 'next/link';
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
  DemoNotice,
  FilterBar,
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
import {
  ActionFeedbackAlert,
  LecturerRouteStrip,
  LecturerSyntheticBanner,
} from './shared';

const PAGE_SIZE = 5;

export function UserManagement() {
  const { profile, locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);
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
      cell: (user) => (
        <div className="space-y-0.5">
          <Link
            href={localeHref(`/admin/users/${user.slug}`, locale)}
            className="font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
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
      id: 'sessions',
      header: copy.users.columns.sessions,
      align: 'right',
      cell: (user) => sessionCountByUser.get(user.slug) ?? 0,
    },
    {
      id: 'action',
      header: copy.users.columns.action,
      align: 'right',
      cell: (user) => {
        const nextStatus = user.status === 'active' ? 'inactive' : 'active';
        return (
          <div className="flex flex-wrap justify-end gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={localeHref(`/admin/users/${user.slug}`, locale)}>
                {copy.users.inspectAction}
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setPendingToggle({ userSlug: user.slug, nextStatus })
              }
            >
              {nextStatus === 'active'
                ? copy.users.toggleActiveAction
                : copy.users.toggleInactiveAction}
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <LecturerRouteStrip locale={locale} />

      <PageHeader
        title={copy.users.title}
        description={copy.users.description}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          { label: copy.nav.users },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        status={<StatusBadge status="synthetic" locale={locale} />}
      />

      <LecturerSyntheticBanner locale={locale} />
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
        hasActiveFilters={search.trim().length > 0 || statusFilter !== 'all'}
        onReset={resetFilters}
      />

      <SectionCard
        title={copy.users.studentsTitle}
        description={copy.users.studentsDescription}
        badge={<StatusBadge status="synthetic" locale={locale} />}
      >
        <div className="space-y-4">
          <DataTable
            columns={studentColumns}
            rows={pagedStudents}
            getRowKey={(user) => user.slug}
            caption={copy.users.studentsTitle}
            mobileLayout="cards"
            locale={locale}
          />
          {students.length > 0 ? (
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
      >
        <div className="space-y-6">
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-background p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-foreground">{profile.name}</p>
                <Badge variant="secondary">
                  {copy.users.currentAccountBadge}
                </Badge>
                <StatusBadge status={profile.status} locale={locale} />
              </div>
              <p className="text-sm text-muted-foreground">{profile.email}</p>
              <p className="text-xs text-muted-foreground">
                {copy.users.realAccountNote}
              </p>
            </div>
          </div>

          <DemoNotice
            variant="unavailable"
            title={copy.users.inviteUnavailableTitle}
            description={copy.users.inviteUnavailableBody}
            locale={locale}
          />

          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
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
