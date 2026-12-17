'use client';

import * as React from 'react';
import { MailPlus, XCircle } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { Invitation } from '@/contracts/dto';
import { invitationCreateSchema } from '@/contracts/dto';
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  invitationClient,
} from '@/features/identity/invitation-client';
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  SectionCard,
  StatusBadge,
  useDataTableUrlState,
  type DataTableColumn,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getLecturerCopy, type LecturerCopy } from './copy';

const INVITATIONS_DEFAULT_SORT = {
  sort: 'createdAt',
  direction: 'desc' as const,
};

function problemMessage(error: unknown, fallback: string): string {
  return error instanceof ApiProblemError ? error.message : fallback;
}

function isDeliveryFailure(error: unknown): boolean {
  return (
    error instanceof ApiProblemError &&
    error.status === 503 &&
    error.code === 'TECHNICAL_FAILURE'
  );
}

function InvitationStatusBadge({
  status,
  copy,
}: {
  status: Invitation['status'];
  copy: LecturerCopy;
}) {
  const label = copy.invitations.statuses[status];
  switch (status) {
    case 'pending':
      return <StatusBadge status="pending" label={label} />;
    case 'accepted':
      return <StatusBadge status="ready" label={label} />;
    case 'revoked':
      return <StatusBadge status="unavailable" label={label} />;
    case 'expired':
      return <StatusBadge status="expired" label={label} />;
  }
}

export function InvitationManagement() {
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);
  const emailFieldId = React.useId();

  const urlState = useDataTableUrlState({
    namespace: 'invitations',
    allowedSorts: ['createdAt', 'expiresAt'],
    defaultSort: INVITATIONS_DEFAULT_SORT,
  });
  const page = urlState.page;
  const pageSize = urlState.pageSize;
  const setPage = urlState.setPage;
  const [reloadNonce, setReloadNonce] = React.useState(0);

  const [viewState, setViewState] = React.useState<'ready' | 'error'>('ready');
  const [loadedKey, setLoadedKey] = React.useState('');
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [invitations, setInvitations] = React.useState<Invitation[]>([]);
  const [totalItems, setTotalItems] = React.useState(0);

  const [email, setEmail] = React.useState('');
  const [emailError, setEmailError] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);

  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const [pendingRevoke, setPendingRevoke] = React.useState<Invitation | null>(
    null,
  );
  const [revokePending, setRevokePending] = React.useState(false);

  const queryKey = `${page}:${pageSize}:${urlState.sorting.sort}:${urlState.sorting.direction}:${reloadNonce}`;
  const effectiveViewState: 'loading' | 'ready' | 'error' =
    loadedKey !== queryKey ? 'loading' : viewState;

  React.useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const result = await invitationClient.list({
          page,
          pageSize,
          sort: (urlState.sorting.sort ?? 'createdAt') as
            'createdAt' | 'expiresAt',
          direction: urlState.sorting.direction ?? 'desc',
        });
        if (cancelled) return;
        setInvitations(result.items);
        setTotalItems(Number(result.pagination.total) || 0);
        setLoadError(null);
        setViewState('ready');
        setLoadedKey(queryKey);
      } catch (error) {
        if (cancelled) return;
        setLoadError(error instanceof ApiProblemError ? error.message : null);
        setViewState('error');
        setLoadedKey(queryKey);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [
    page,
    pageSize,
    urlState.sorting.sort,
    urlState.sorting.direction,
    reloadNonce,
    queryKey,
  ]);

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  React.useEffect(() => {
    if (effectiveViewState === 'ready' && page > totalPages) {
      urlState.setPage(totalPages);
    }
  }, [effectiveViewState, page, totalPages, urlState]);

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (creating) return;

    setFeedback(null);
    setActionError(null);

    const parsed = invitationCreateSchema.safeParse({ email: email.trim() });
    if (!parsed.success) {
      setEmailError(copy.invitations.emailInvalid);
      return;
    }

    setEmailError(null);
    setCreating(true);
    try {
      await invitationClient.create(parsed.data.email);
      setEmail('');
      setFeedback(copy.invitations.createSuccess);
      setPage(1);
      setReloadNonce((value) => value + 1);
    } catch (error) {
      setActionError(
        isDeliveryFailure(error)
          ? `${copy.common.errorPrefix}: ${copy.invitations.deliveryFailureError}`
          : `${copy.common.errorPrefix}: ${problemMessage(
              error,
              copy.invitations.genericError,
            )}`,
      );
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!pendingRevoke || revokePending) return;
    const target = pendingRevoke;

    setFeedback(null);
    setActionError(null);
    setRevokePending(true);
    try {
      await invitationClient.revoke(target.invitationId);
      setPendingRevoke(null);
      setFeedback(copy.invitations.revokeSuccess);
      setReloadNonce((value) => value + 1);
    } catch (error) {
      setPendingRevoke(null);
      setActionError(
        `${copy.common.errorPrefix}: ${problemMessage(
          error,
          copy.invitations.genericError,
        )}`,
      );
    } finally {
      setRevokePending(false);
    }
  };

  const columns: DataTableColumn<Invitation>[] = [
    {
      id: 'email',
      header: copy.invitations.columns.email,
      isRowHeader: true,
      cell: (invitation) => (
        <span className="break-all text-sm font-medium text-foreground">
          {invitation.email}
        </span>
      ),
    },
    {
      id: 'status',
      header: copy.invitations.columns.status,
      cell: (invitation) => (
        <InvitationStatusBadge status={invitation.status} copy={copy} />
      ),
    },
    {
      id: 'createdAt',
      header: copy.invitations.columns.createdAt,
      enableSorting: true,
      sortKey: 'createdAt',
      headerClassName: 'whitespace-nowrap',
      cellClassName: 'whitespace-nowrap',
      cell: (invitation) => (
        <span className="text-xs tabular-nums text-muted-foreground">
          {formatUtcTimestamp(invitation.createdAt, locale)}
        </span>
      ),
    },
    {
      id: 'expiresAt',
      header: copy.invitations.columns.expiresAt,
      enableSorting: true,
      sortKey: 'expiresAt',
      headerClassName: 'whitespace-nowrap',
      cellClassName: 'whitespace-nowrap',
      cell: (invitation) => (
        <span className="text-xs tabular-nums text-muted-foreground">
          {formatUtcTimestamp(invitation.expiresAt, locale)}
        </span>
      ),
    },
    {
      id: 'action',
      header: copy.invitations.columns.action,
      align: 'right',
      hideable: false,
      cell: (invitation) =>
        invitation.status === 'pending' ? (
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={revokePending}
              onClick={() => setPendingRevoke(invitation)}
            >
              <XCircle aria-hidden="true" />
              <span>{copy.invitations.revokeAction}</span>
            </Button>
          </div>
        ) : null,
    },
  ];

  const renderInvitationCard = (invitation: Invitation) => (
    <article className={cn(cardVariants(), 'p-4')}>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-all text-sm font-semibold text-foreground">
          {invitation.email}
        </p>
        <InvitationStatusBadge status={invitation.status} copy={copy} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3">
        <div className="space-y-0.5">
          <dt className="text-xs font-medium text-muted-foreground">
            {copy.invitations.columns.createdAt}
          </dt>
          <dd className="text-xs tabular-nums text-foreground">
            {formatUtcTimestamp(invitation.createdAt, locale)}
          </dd>
        </div>
        <div className="space-y-0.5">
          <dt className="text-xs font-medium text-muted-foreground">
            {copy.invitations.columns.expiresAt}
          </dt>
          <dd className="text-xs tabular-nums text-foreground">
            {formatUtcTimestamp(invitation.expiresAt, locale)}
          </dd>
        </div>
      </dl>

      {invitation.status === 'pending' ? (
        <div className="mt-4 flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={revokePending}
            onClick={() => setPendingRevoke(invitation)}
          >
            <XCircle aria-hidden="true" />
            <span>{copy.invitations.revokeAction}</span>
          </Button>
        </div>
      ) : null}
    </article>
  );

  return (
    <SectionCard
      title={copy.invitations.title}
      description={copy.invitations.description}
      badge={
        effectiveViewState === 'ready' ? (
          <Badge variant="neutral">
            {copy.invitations.countLabel(totalItems)}
          </Badge>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <form className="space-y-2" onSubmit={handleCreate} noValidate>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-1.5">
              <label
                htmlFor={emailFieldId}
                className="text-sm font-medium text-foreground"
              >
                {copy.invitations.emailLabel}
              </label>
              <Input
                id={emailFieldId}
                type="email"
                autoComplete="email"
                value={email}
                placeholder={copy.invitations.emailPlaceholder}
                aria-invalid={emailError ? true : undefined}
                aria-describedby={`${emailFieldId}-helper`}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (emailError) setEmailError(null);
                }}
              />
            </div>
            <Button
              type="submit"
              loading={creating}
              loadingLabel={copy.invitations.creatingAction}
            >
              <MailPlus aria-hidden="true" />
              <span>{copy.invitations.createAction}</span>
            </Button>
          </div>
          <p
            id={`${emailFieldId}-helper`}
            className="text-xs leading-relaxed text-muted-foreground"
          >
            {copy.invitations.emailHelper}
          </p>
          {emailError ? (
            <p role="alert" className="text-xs font-medium text-destructive">
              {emailError}
            </p>
          ) : null}
        </form>

        {feedback ? <Alert variant="success">{feedback}</Alert> : null}
        {actionError ? (
          <Alert variant="destructive">{actionError}</Alert>
        ) : null}

        <DataTable
          columns={columns}
          rows={invitations}
          getRowKey={(invitation) => invitation.invitationId}
          caption={copy.invitations.listCaption}
          state={effectiveViewState}
          mobileLayout="cards"
          mobileRender={renderInvitationCard}
          locale={locale}
          preferences={{ tableId: 'lecturer-invitations' }}
          sorting={{
            sort: urlState.sorting.sort,
            direction: urlState.sorting.direction,
            defaultSort: INVITATIONS_DEFAULT_SORT,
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
          loadingState={<LoadingState label={copy.invitations.loadingLabel} />}
          errorState={
            <ErrorState
              title={copy.invitations.errorTitle}
              description={loadError ?? copy.invitations.errorDescription}
              onRetry={() => setReloadNonce((value) => value + 1)}
            />
          }
          emptyState={
            <EmptyState
              title={copy.invitations.emptyTitle}
              description={copy.invitations.emptyDescription}
            />
          }
        />
      </div>

      <ConfirmDialog
        open={pendingRevoke !== null}
        onOpenChange={(open) => {
          if (!open && !revokePending) setPendingRevoke(null);
        }}
        title={copy.invitations.confirmRevokeTitle}
        description={
          pendingRevoke
            ? copy.invitations.confirmRevokeBody(pendingRevoke.email)
            : ''
        }
        variant="destructive"
        loading={revokePending}
        locale={locale}
        onConfirm={() => void handleConfirmRevoke()}
      />
    </SectionCard>
  );
}
