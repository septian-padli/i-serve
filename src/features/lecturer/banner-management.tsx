'use client';

import * as React from 'react';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { Plus, Save } from 'lucide-react';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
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
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getBannerManagementCopy } from './banner-copy';
import {
  BANNER_MAX_COUNT,
  computeBannerAdminEtag,
  createEmptyBannerDraft,
  duplicateBannerDraft,
  toStudentBannerSlides,
} from './banner-helpers';
import { BannerRepeaterItem } from './banner-repeater-item';
import { getLecturerCopy } from './copy';
import { ActionFeedbackAlert } from './shared';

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
  const { locale } = useProtectedSession();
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
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [previewLocaleOverride, setPreviewLocaleOverride] =
    React.useState<UiLocale | null>(null);
  const previewLocale = previewLocaleOverride ?? locale;

  const refreshFromServer = React.useCallback(
    async (options: {
      showLoading: boolean;
      resetExpansion: boolean;
      errorFallback: string;
    }) => {
      if (options.showLoading) {
        setLoadState('loading');
      }
      setActionError(null);
      setFeedback(null);
      try {
        const { items } = await bannersClient.listAdmin();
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
        setLoadState('ready');
      } catch (error) {
        if (options.showLoading) {
          setLoadState('error');
        } else {
          setActionError(errorMessage(error, options.errorFallback));
        }
      }
    },
    [],
  );

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      void refreshFromServer({
        showLoading: true,
        resetExpansion: true,
        errorFallback: '',
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshFromServer]);

  const dirtyIds = React.useMemo(
    () =>
      drafts
        .filter((draft) => baselines[draft.id] !== draftSignature(draft))
        .map((draft) => draft.id),
    [drafts, baselines],
  );

  const dirtyIdSet = React.useMemo(() => new Set(dirtyIds), [dirtyIds]);

  const orderChanged = React.useMemo(() => {
    if (savedOrder.length !== drafts.length) {
      return true;
    }
    return drafts.some((draft, index) => draft.id !== savedOrder[index]);
  }, [drafts, savedOrder]);

  const hasUnsavedChanges = dirtyIds.length > 0 || orderChanged;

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
    setFeedback(null);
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
      setFeedback(null);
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
    setActionError(null);
    setFeedback(null);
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
      } catch (error) {
        setActionError(errorMessage(error, copy.saveErrorFallback));
      } finally {
        setBusy(null);
      }
    })();
  }, [busy, drafts.length, copy.saveErrorFallback]);

  const handleDuplicate = React.useCallback(
    (index: number) => {
      const source = drafts[index];
      if (busy !== null || !source || drafts.length >= BANNER_MAX_COUNT) {
        return;
      }
      setBusy('duplicate');
      setActionError(null);
      setFeedback(null);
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
        } catch (error) {
          setActionError(errorMessage(error, copy.saveErrorFallback));
        } finally {
          setBusy(null);
        }
      })();
    },
    [busy, drafts, copy.saveErrorFallback],
  );

  const handleRequestRemove = React.useCallback(
    (id: string) => {
      if (busy !== null) {
        return;
      }
      setDeleteTargetId(id);
    },
    [busy],
  );

  const handleConfirmDelete = React.useCallback(async () => {
    if (!deleteTargetId || busy !== null) {
      return;
    }
    setBusy('delete');
    setActionError(null);
    setFeedback(null);
    try {
      const etag = etags[deleteTargetId];
      if (!etag) {
        throw new Error(copy.deleteErrorFallback);
      }
      await bannersClient.remove(deleteTargetId, etag);
      setDrafts((prev) => prev.filter((item) => item.id !== deleteTargetId));
      setBaselines((prev) => {
        const next = { ...prev };
        delete next[deleteTargetId];
        return next;
      });
      setEtags((prev) => {
        const next = { ...prev };
        delete next[deleteTargetId];
        return next;
      });
      setSavedOrder((prev) => prev.filter((item) => item !== deleteTargetId));
      setExpandedIds((prev) => {
        const next = { ...prev };
        delete next[deleteTargetId];
        return next;
      });
    } catch (error) {
      setActionError(errorMessage(error, copy.deleteErrorFallback));
    } finally {
      setBusy(null);
      setDeleteTargetId(null);
    }
  }, [deleteTargetId, busy, etags, copy.deleteErrorFallback]);

  const handleSave = React.useCallback(() => {
    if (busy !== null || !hasUnsavedChanges) {
      return;
    }
    setBusy('save');
    setActionError(null);
    setFeedback(null);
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
        setFeedback(copy.saveSuccessMessage);
      } catch (error) {
        setActionError(errorMessage(error, copy.saveErrorFallback));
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
      } catch (error) {
        throw new Error(errorMessage(error, copy.imageField.errorUploadFailed));
      }
    },
    [etags, copy.imageField.errorUploadFailed],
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
      } catch (error) {
        throw new Error(errorMessage(error, copy.imageField.errorRemoveFailed));
      }
    },
    [etags, copy.imageField.errorRemoveFailed],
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

  if (loadState === 'loading') {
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

  if (loadState === 'error') {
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
          onRetry={() =>
            void refreshFromServer({
              showLoading: true,
              resetExpansion: true,
              errorFallback: copy.loadErrorDescription,
            })
          }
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
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleAddBanner}
              disabled={addDisabled}
              title={limitReached ? copy.limitReachedMessage : undefined}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>{copy.addBannerAction}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDiscard}
              disabled={busy !== null || !hasUnsavedChanges}
            >
              {copy.discardChangesAction}
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              disabled={busy !== null || !hasUnsavedChanges}
              loading={busy === 'save'}
              loadingLabel={copy.savingLabel}
            >
              <Save className="size-4" aria-hidden="true" />
              <span>{copy.saveChangesAction}</span>
            </Button>
          </div>
        }
      />

      {hasUnsavedChanges ? (
        <Alert variant="warning">{copy.unsavedChangesNotice}</Alert>
      ) : null}

      <ActionFeedbackAlert feedback={feedback} error={actionError} />

      <SectionCard
        title={copy.previewSectionTitle}
        description={copy.previewSectionDescription}
        actions={
          <div
            role="group"
            aria-label={copy.previewLocaleLabel}
            className="inline-flex items-center rounded-full border border-border bg-muted p-0.5"
          >
            {(['en', 'id'] as const).map((targetLocale) => (
              <Button
                key={targetLocale}
                type="button"
                size="sm"
                aria-pressed={previewLocale === targetLocale}
                variant={previewLocale === targetLocale ? 'default' : 'ghost'}
                onClick={() => setPreviewLocaleOverride(targetLocale)}
                className="h-8 rounded-full px-3 text-xs"
              >
                {targetLocale.toUpperCase()}
              </Button>
            ))}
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
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="neutral">
                {copy.repeaterCountSummary(drafts.length, activeCount)}
              </Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddBanner}
                disabled={addDisabled}
                title={limitReached ? copy.limitReachedMessage : undefined}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{copy.addBannerAction}</span>
              </Button>
            </div>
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
        variant="destructive"
        loading={busy === 'delete'}
        locale={locale}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
