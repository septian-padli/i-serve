'use client';

import * as React from 'react';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { Plus, Save, Trash2 } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthorizedQuery } from '@/lib/query/scoped-queries';
import { invalidateTargets } from '@/lib/query/invalidation';
import { keys } from '@/lib/query/keys';
import { bannersClient } from '@/features/banners/api-client';
import {
  toBannerDraft,
  toBannerDrafts,
  toBannerWrite,
} from '@/features/banners/banner-mappers';
import { StudentBannerCarousel } from '@/features/dashboard/student-banner-carousel';
import { getStudentDashboardCopy } from '@/features/dashboard/student-dashboard-copy';
import type { StudentBannerDraft } from '@/features/dashboard/types';
import { ApiProblemError } from '@/features/learning-content/api-client';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
  SectionCard,
  SectionHeader,
  ConfirmDialog,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { getBannerManagementCopy } from './banner-copy';
import {
  BANNER_MAX_COUNT,
  computeBannerAdminEtag,
  createEmptyBannerDraft,
  duplicateBannerDraft,
  toStudentBannerSlides,
} from './banner-helpers';
import { decideBannerHydration } from './banner-draft-state';
import { BannerRepeaterItem } from './banner-repeater-item';
import { getLecturerCopy } from './copy';

type BusyAction = 'save' | 'discard' | 'create' | 'duplicate' | 'delete' | null;

function draftSignature(draft: StudentBannerDraft): string {
  return JSON.stringify(toBannerWrite(draft));
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiProblemError && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export function BannerManagement() {
  const { locale, profile } = useProtectedSession();
  const queryClient = useQueryClient();
  const bannersQuery = useAuthorizedQuery({
    profileSlug: profile.slug,
    role: 'lecturer',
    queryKey: keys.lecturerBanners(profile.slug),
    fetch: ({ signal }) => bannersClient.listAdmin({ signal }),
    access: {},
    ttl: 'lecturerManagement',
  });
  const copy = getBannerManagementCopy(locale);
  const lecturerCopy = getLecturerCopy(locale);
  const uiCopy = getUiCopy(locale);

  const [drafts, setDrafts] = React.useState<StudentBannerDraft[]>([]);
  const [etags, setEtags] = React.useState<Record<string, string>>({});
  const [baselines, setBaselines] = React.useState<Record<string, string>>({});
  const [savedOrder, setSavedOrder] = React.useState<string[]>([]);
  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'error'
  >('loading');
  const [expandedIds, setExpandedIds] = React.useState<Record<string, boolean>>(
    {},
  );
  const [deleteTargetId, setDeleteTargetId] = React.useState<string | null>(
    null,
  );
  const [busy, setBusy] = React.useState<BusyAction>(null);
  const [previewLocaleOverride, setPreviewLocaleOverride] =
    React.useState<UiLocale | null>(null);
  const previewLocale = previewLocaleOverride ?? locale;
  const skipHydrationRef = React.useRef(false);
  const refreshFromServer = React.useCallback(
    async (options: {
      showLoading: boolean;
      resetExpansion: boolean;
      errorFallback: string;
      // Force a fresh authorized read when no mutation already invalidated the
      // lecturer banner query (discard, retry). Mutation paths invalidate and
      // await the same query first, so reading the cache reuses that single
      // server-authoritative fetch instead of issuing a second one.
      refetch?: boolean;
    }) => {
      const queryKey = keys.lecturerBanners(profile.slug);
      if (options.showLoading) {
        setLoadState('loading');
      }
      try {
        if (options.refetch) {
          await queryClient.refetchQueries(
            { queryKey, exact: true, type: 'active' },
            { cancelRefetch: false },
          );
        }
        const state = queryClient.getQueryState<{
          value: { items: Parameters<typeof toBannerDrafts>[0] };
        }>(queryKey);
        if (!state || state.status === 'error' || state.data === undefined) {
          throw state?.error ?? new Error(options.errorFallback);
        }
        const items = state.data.value.items;
        const nextDrafts = toBannerDrafts(items);
        const etagEntries = await Promise.all(
          items.map(
            async (banner) =>
              [banner.id, await computeBannerAdminEtag(banner)] as const,
          ),
        );

        setDrafts(nextDrafts);
        setEtags(Object.fromEntries(etagEntries));
        setBaselines(
          Object.fromEntries(
            nextDrafts.map((draft) => [draft.id, draftSignature(draft)]),
          ),
        );
        setSavedOrder(nextDrafts.map((draft) => draft.id));
        if (options.resetExpansion) {
          setExpandedIds(nextDrafts[0] ? { [nextDrafts[0].id]: true } : {});
        }
        skipHydrationRef.current = true;
        setLoadState('ready');
      } catch (error) {
        if (options.showLoading) {
          setLoadState('error');
        } else {
          toast.error(errorMessage(error, options.errorFallback));
        }
      }
    },
    [queryClient, profile.slug],
  );
  const dirtyIds = React.useMemo(
    () =>
      drafts
        .filter((draft) => baselines[draft.id] !== draftSignature(draft))
        .map((draft) => draft.id),
    [drafts, baselines],
  );

  const dirtyIdSet = React.useMemo(() => new Set(dirtyIds), [dirtyIds]);

  // Mutation dependents (lecturer banner list + student banner alias) are only
  // invalidated after the server accepted the write.
  const invalidateBannerCaches = React.useCallback(
    () =>
      invalidateTargets(
        queryClient,
        { profileSlug: profile.slug, role: 'lecturer' },
        [{ resource: 'lecturer-banners' }],
      ),
    [queryClient, profile.slug],
  );

  const orderChanged = React.useMemo(() => {
    if (savedOrder.length !== drafts.length) {
      return true;
    }
    return drafts.some((draft, index) => draft.id !== savedOrder[index]);
  }, [drafts, savedOrder]);

  const hasUnsavedChanges = dirtyIds.length > 0 || orderChanged;
  const lastHydratedDataRef = React.useRef<unknown>(null);
  const effectiveLoadState: 'loading' | 'ready' | 'error' =
    bannersQuery.status === 'error'
      ? 'error'
      : bannersQuery.status === 'loading'
        ? 'loading'
        : loadState;
  const bannersRefreshError =
    bannersQuery.status === 'ready' ? bannersQuery.refreshError : null;
  React.useEffect(() => {
    if (bannersQuery.status !== 'ready') {
      return;
    }
    const data = bannersQuery.data;
    const decision = decideBannerHydration({
      alreadyHydrated: lastHydratedDataRef.current === data,
      hasUnsavedChanges,
      skipRequested: skipHydrationRef.current,
    });
    if (decision === 'already-hydrated') {
      return;
    }
    if (decision === 'skip-once') {
      skipHydrationRef.current = false;
    }
    if (decision !== 'hydrate') {
      // Never clobber unsaved draft edits with a background refresh.
      lastHydratedDataRef.current = data;
      return;
    }
    lastHydratedDataRef.current = data;
    const items = data.items;
    let cancelled = false;
    async function hydrate() {
      const nextDrafts = toBannerDrafts(items);
      const etagEntries = await Promise.all(
        items.map(
          async (banner) =>
            [banner.id, await computeBannerAdminEtag(banner)] as const,
        ),
      );
      if (cancelled) return;
      setDrafts(nextDrafts);
      setEtags(Object.fromEntries(etagEntries));
      setBaselines(
        Object.fromEntries(
          nextDrafts.map((draft) => [draft.id, draftSignature(draft)]),
        ),
      );
      setSavedOrder(nextDrafts.map((draft) => draft.id));
      setExpandedIds(nextDrafts[0] ? { [nextDrafts[0].id]: true } : {});
      setLoadState('ready');
    }
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [bannersQuery.status, bannersQuery.data, hasUnsavedChanges]);

  React.useEffect(() => {
    if (!hasUnsavedChanges) {
      return;
    }
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const unsavedNotifiedRef = React.useRef(false);

  React.useEffect(() => {
    if (hasUnsavedChanges && !unsavedNotifiedRef.current) {
      toast.warning(copy.unsavedChangesNotice);
    }
    unsavedNotifiedRef.current = hasUnsavedChanges;
  }, [hasUnsavedChanges, copy.unsavedChangesNotice]);

  const previewCopy = React.useMemo(
    () => getStudentDashboardCopy(previewLocale).student,
    [previewLocale],
  );

  const activePreviewSlides = React.useMemo(
    () => toStudentBannerSlides(drafts, previewLocale),
    [drafts, previewLocale],
  );

  const activeCount = React.useMemo(
    () => drafts.filter((draft) => draft.isActive).length,
    [drafts],
  );

  const limitReached = drafts.length >= BANNER_MAX_COUNT;

  const handleMove = React.useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) {
      return;
    }
    setDrafts((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      if (!moved) {
        return prev;
      }
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const handleUpdateDraft = React.useCallback(
    (id: string, nextDraft: StudentBannerDraft) => {
      setDrafts((prev) =>
        prev.map((item) => (item.id === id ? nextDraft : item)),
      );
    },
    [],
  );

  const handleAddBanner = React.useCallback(() => {
    if (busy !== null || drafts.length >= BANNER_MAX_COUNT) {
      return;
    }
    setBusy('create');
    void (async () => {
      try {
        const base = createEmptyBannerDraft(drafts.length + 1);
        const input = toBannerWrite({ ...base, isActive: false });
        const { banner, etag } = await bannersClient.create(input);
        const draft = toBannerDraft(banner);
        const nextEtag = etag ?? (await computeBannerAdminEtag(banner));
        setDrafts((prev) => [...prev, draft]);
        setBaselines((prev) => ({
          ...prev,
          [draft.id]: draftSignature(draft),
        }));
        setEtags((prev) => ({ ...prev, [draft.id]: nextEtag }));
        setSavedOrder((prev) => [...prev, draft.id]);
        setExpandedIds((prev) => ({ ...prev, [draft.id]: true }));
        await invalidateBannerCaches();
      } catch (error) {
        toast.error(errorMessage(error, copy.saveErrorFallback));
      } finally {
        setBusy(null);
      }
    })();
  }, [busy, drafts.length, copy.saveErrorFallback, invalidateBannerCaches]);

  const handleDuplicate = React.useCallback(
    (index: number) => {
      const source = drafts[index];
      if (busy !== null || !source || drafts.length >= BANNER_MAX_COUNT) {
        return;
      }
      setBusy('duplicate');
      void (async () => {
        try {
          const copyDraft = duplicateBannerDraft(source);
          const input = toBannerWrite({ ...copyDraft, image: undefined });
          const { banner, etag } = await bannersClient.create(input);
          const draft = toBannerDraft(banner);
          const nextEtag = etag ?? (await computeBannerAdminEtag(banner));
          setDrafts((prev) => {
            const sourceIndex = prev.findIndex((item) => item.id === source.id);
            if (sourceIndex < 0) {
              return [...prev, draft];
            }
            const next = [...prev];
            next.splice(sourceIndex + 1, 0, draft);
            return next;
          });
          setBaselines((prev) => ({
            ...prev,
            [draft.id]: draftSignature(draft),
          }));
          setEtags((prev) => ({ ...prev, [draft.id]: nextEtag }));
          setSavedOrder((prev) => [...prev, draft.id]);
          setExpandedIds((prev) => ({ ...prev, [draft.id]: true }));
          await invalidateBannerCaches();
        } catch (error) {
          toast.error(errorMessage(error, copy.saveErrorFallback));
        } finally {
          setBusy(null);
        }
      })();
    },
    [busy, drafts, copy.saveErrorFallback, invalidateBannerCaches],
  );

  const handleRequestRemove = React.useCallback(
    (id: string) => {
      if (busy !== null) {
        return;
      }
      if (hasUnsavedChanges) {
        toast.warning(copy.unsavedChangesNotice);
        return;
      }
      setDeleteTargetId(id);
    },
    [busy, hasUnsavedChanges, copy.unsavedChangesNotice],
  );

  const handleConfirmDelete = React.useCallback(async () => {
    if (!deleteTargetId || busy !== null) {
      return;
    }
    setBusy('delete');
    try {
      const etag = etags[deleteTargetId];
      if (!etag) {
        throw new Error(copy.deleteErrorFallback);
      }
      await bannersClient.remove(deleteTargetId, etag);
      await invalidateBannerCaches();
      // Deleting a banner compacts the positions of later banners, so refresh
      // their authoritative ETags before the next save.
      await refreshFromServer({
        showLoading: false,
        resetExpansion: false,
        errorFallback: copy.deleteErrorFallback,
      });
    } catch (error) {
      toast.error(errorMessage(error, copy.deleteErrorFallback));
    } finally {
      setBusy(null);
      setDeleteTargetId(null);
    }
  }, [
    deleteTargetId,
    busy,
    etags,
    copy.deleteErrorFallback,
    refreshFromServer,
    invalidateBannerCaches,
  ]);

  const handleSave = React.useCallback(() => {
    if (busy !== null || !hasUnsavedChanges) {
      return;
    }
    setBusy('save');
    void (async () => {
      const writesById = new Map(
        drafts.map((draft) => [
          draft.id,
          { input: toBannerWrite(draft), signature: draftSignature(draft) },
        ]),
      );
      const workingEtags = { ...etags };
      try {
        for (const draft of drafts) {
          if (!dirtyIdSet.has(draft.id)) {
            continue;
          }
          const entry = writesById.get(draft.id);
          const currentEtag = workingEtags[draft.id];
          if (!entry || !currentEtag) {
            throw new Error(copy.saveErrorFallback);
          }
          const { banner, etag } = await bannersClient.update(
            draft.id,
            entry.input,
            currentEtag,
          );
          const nextEtag = etag ?? (await computeBannerAdminEtag(banner));
          workingEtags[draft.id] = nextEtag;
          setEtags((prev) => ({ ...prev, [draft.id]: nextEtag }));
          setBaselines((prev) => ({
            ...prev,
            [draft.id]: entry.signature,
          }));
        }

        if (orderChanged) {
          const { items } = await bannersClient.reorder(
            drafts.map((draft) => draft.id),
          );
          const etagEntries = await Promise.all(
            items.map(
              async (banner) =>
                [banner.id, await computeBannerAdminEtag(banner)] as const,
            ),
          );
          const nextEtags = Object.fromEntries(etagEntries);
          setEtags((prev) => ({ ...prev, ...nextEtags }));
        }

        setSavedOrder(drafts.map((draft) => draft.id));
        await invalidateBannerCaches();
        toast.success(copy.saveSuccessMessage);
      } catch (error) {
        toast.error(errorMessage(error, copy.saveErrorFallback));
      } finally {
        setBusy(null);
      }
    })();
  }, [
    busy,
    hasUnsavedChanges,
    drafts,
    etags,
    dirtyIdSet,
    orderChanged,
    copy.saveErrorFallback,
    copy.saveSuccessMessage,
    invalidateBannerCaches,
  ]);

  const handleDiscard = React.useCallback(() => {
    if (busy !== null || !hasUnsavedChanges) {
      return;
    }
    setBusy('discard');
    void (async () => {
      await refreshFromServer({
        showLoading: false,
        resetExpansion: false,
        errorFallback: copy.discardErrorFallback,
        refetch: true,
      });
      setBusy(null);
    })();
  }, [busy, hasUnsavedChanges, refreshFromServer, copy.discardErrorFallback]);

  const handleUploadImage = React.useCallback(
    async (bannerId: string, blob: Blob, fileName?: string) => {
      const etag = etags[bannerId];
      if (!etag) {
        throw new Error(copy.imageField.errorUploadFailed);
      }
      try {
        const { banner, etag: nextEtag } = await bannersClient.uploadImage(
          bannerId,
          blob,
          etag,
        );
        const resolvedEtag = nextEtag ?? (await computeBannerAdminEtag(banner));
        setEtags((prev) => ({ ...prev, [bannerId]: resolvedEtag }));
        const nextImage = toBannerDrafts([banner])[0]?.image;
        if (!nextImage) {
          return;
        }
        setDrafts((prev) =>
          prev.map((draft) =>
            draft.id === bannerId
              ? {
                  ...draft,
                  image: {
                    ...nextImage,
                    alt: draft.image?.alt ?? nextImage.alt,
                    fileName: fileName ?? draft.image?.fileName,
                  },
                }
              : draft,
          ),
        );
        await invalidateBannerCaches();
      } catch (error) {
        throw new Error(errorMessage(error, copy.imageField.errorUploadFailed));
      }
    },
    [etags, copy.imageField.errorUploadFailed, invalidateBannerCaches],
  );

  const handleRemoveImage = React.useCallback(
    async (bannerId: string) => {
      const etag = etags[bannerId];
      if (!etag) {
        throw new Error(copy.imageField.errorRemoveFailed);
      }
      try {
        const { banner, etag: nextEtag } = await bannersClient.removeImage(
          bannerId,
          etag,
        );
        const resolvedEtag = nextEtag ?? (await computeBannerAdminEtag(banner));
        setEtags((prev) => ({ ...prev, [bannerId]: resolvedEtag }));
        setDrafts((prev) =>
          prev.map((draft) =>
            draft.id === bannerId ? { ...draft, image: undefined } : draft,
          ),
        );
        await invalidateBannerCaches();
      } catch (error) {
        throw new Error(errorMessage(error, copy.imageField.errorRemoveFailed));
      }
    },
    [etags, copy.imageField.errorRemoveFailed, invalidateBannerCaches],
  );

  const toggleExpand = React.useCallback((id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }, []);

  const headingId = React.useId();
  const previewKey = `${previewLocale}-${activePreviewSlides.map((s) => s.id).join(',')}`;

  const breadcrumbs = [
    {
      label: lecturerCopy.nav.dashboard,
      href: localeHref('/admin', locale),
    },
    { label: copy.navLabel },
  ];

  if (effectiveLoadState === 'loading') {
    return (
      <div className="space-y-6">
        <PageHeader
          title={copy.pageTitle}
          description={copy.pageDescription}
          breadcrumbs={breadcrumbs}
          breadcrumbLabel={lecturerCopy.nav.workspaceNavLabel}
        />
        <LoadingState label={copy.loadingLabel} />
      </div>
    );
  }

  if (effectiveLoadState === 'error') {
    return (
      <div className="space-y-6">
        <PageHeader
          title={copy.pageTitle}
          description={copy.pageDescription}
          breadcrumbs={breadcrumbs}
          breadcrumbLabel={lecturerCopy.nav.workspaceNavLabel}
        />
        <ErrorState
          title={copy.loadErrorTitle}
          description={copy.loadErrorDescription}
          retryLabel={copy.retryAction}
          onRetry={() => {
            void refreshFromServer({
              showLoading: true,
              resetExpansion: true,
              errorFallback: copy.loadErrorDescription,
              refetch: true,
            });
          }}
        />
      </div>
    );
  }

  const addDisabled = busy !== null || limitReached;

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.pageTitle}
        description={copy.pageDescription}
        breadcrumbs={breadcrumbs}
        breadcrumbLabel={lecturerCopy.nav.workspaceNavLabel}
        actions={
          <Button
            type="button"
            size="default"
            className="w-full sm:w-auto"
            onClick={handleAddBanner}
            disabled={addDisabled}
            title={limitReached ? copy.limitReachedMessage : undefined}
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>{copy.addBannerAction}</span>
          </Button>
        }
      />

      {bannersRefreshError ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
        >
          <span>
            {locale === 'id'
              ? 'Gagal memperbarui banner. Data terakhir tetap ditampilkan.'
              : 'Unable to refresh banners. Showing the last loaded data.'}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => bannersQuery.refetch()}
          >
            {locale === 'id' ? 'Coba lagi' : 'Try again'}
          </Button>
        </div>
      ) : null}

      <SectionCard
        title={copy.previewSectionTitle}
        description={copy.previewSectionDescription}
        actions={
          <div
            role="group"
            aria-label={copy.previewLocaleLabel}
            className="inline-flex w-fit items-center gap-1 rounded-full border border-border bg-muted p-1"
          >
            {(['en', 'id'] as const).map((targetLocale) => {
              const isSelected = previewLocale === targetLocale;
              return (
                <Button
                  key={targetLocale}
                  type="button"
                  size="sm"
                  aria-pressed={isSelected}
                  variant={isSelected ? 'secondary' : 'ghost'}
                  onClick={() => setPreviewLocaleOverride(targetLocale)}
                  className={cn(
                    'min-h-10 rounded-full px-3.5 text-xs sm:min-h-8 sm:px-3',
                    isSelected
                      ? 'font-semibold'
                      : 'text-muted-foreground hover:bg-card/60 hover:text-foreground',
                  )}
                >
                  {targetLocale.toUpperCase()}
                </Button>
              );
            })}
          </div>
        }
      >
        {activePreviewSlides.length > 0 ? (
          <StudentBannerCarousel
            key={previewKey}
            locale={previewLocale}
            copy={previewCopy}
            slides={activePreviewSlides}
            autoplayDelayMs={6000}
          />
        ) : (
          <EmptyState
            title={copy.previewEmptyTitle}
            description={copy.previewEmptyDescription}
          />
        )}
      </SectionCard>

      <section aria-labelledby={headingId} className="space-y-4">
        <SectionHeader
          id={headingId}
          title={copy.repeaterSectionTitle}
          description={copy.repeaterSectionDescription}
          divider
          badge={
            <Badge variant="neutral" size="sm">
              {copy.repeaterCountSummary(drafts.length, activeCount)}
            </Badge>
          }
          actions={
            hasUnsavedChanges || busy === 'save' ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="default"
                  className="flex-1 sm:flex-initial"
                  onClick={handleDiscard}
                  disabled={busy !== null || !hasUnsavedChanges}
                >
                  {copy.discardChangesAction}
                </Button>
                <Button
                  type="button"
                  size="default"
                  className="flex-1 sm:flex-initial"
                  onClick={handleSave}
                  disabled={busy !== null || !hasUnsavedChanges}
                  loading={busy === 'save'}
                  loadingLabel={copy.savingLabel}
                >
                  <Save className="size-4" aria-hidden="true" />
                  <span>{copy.saveChangesAction}</span>
                </Button>
              </>
            ) : undefined
          }
        />

        {limitReached ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {copy.limitReachedMessage}
          </p>
        ) : null}

        <DndProvider backend={HTML5Backend}>
          {drafts.length === 0 ? (
            <EmptyState
              title={copy.repeaterEmptyTitle}
              description={copy.repeaterEmptyDescription}
              action={
                <Button type="button" size="sm" onClick={handleAddBanner}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>{copy.addBannerAction}</span>
                </Button>
              }
            />
          ) : (
            <div className="space-y-4">
              {drafts.map((draft, index) => (
                <BannerRepeaterItem
                  key={draft.id}
                  draft={draft}
                  index={index}
                  totalCount={drafts.length}
                  expanded={Boolean(expandedIds[draft.id])}
                  locale={locale}
                  copy={copy}
                  closeLabel={uiCopy.actions.close}
                  dirty={dirtyIdSet.has(draft.id)}
                  duplicateDisabled={addDisabled}
                  onToggleExpand={() => toggleExpand(draft.id)}
                  onMove={handleMove}
                  onChange={(nextDraft) =>
                    handleUpdateDraft(draft.id, nextDraft)
                  }
                  onUploadImage={(blob, fileName) =>
                    handleUploadImage(draft.id, blob, fileName)
                  }
                  onRemoveImage={() => handleRemoveImage(draft.id)}
                  onDuplicate={() => handleDuplicate(index)}
                  onRemove={() => handleRequestRemove(draft.id)}
                />
              ))}
            </div>
          )}
        </DndProvider>
      </section>

      <ConfirmDialog
        open={deleteTargetId !== null}
        onOpenChange={(open) => {
          if (!open && busy !== 'delete') {
            setDeleteTargetId(null);
          }
        }}
        title={copy.deleteDialogTitle}
        description={copy.deleteDialogDescription}
        confirmLabel={copy.deleteConfirmAction}
        confirmIcon={<Trash2 aria-hidden="true" />}
        variant="destructive"
        loading={busy === 'delete'}
        locale={locale}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
