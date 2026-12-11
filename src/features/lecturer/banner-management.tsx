'use client';

import * as React from 'react';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import { Plus, RotateCcw } from 'lucide-react';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { StudentBannerCarousel } from '@/features/dashboard/student-banner-carousel';
import { getStudentDashboardCopy } from '@/features/dashboard/student-dashboard-copy';
import type { StudentBannerDraft } from '@/features/dashboard/types';
import {
  DemoNotice,
  EmptyState,
  PageHeader,
  SectionCard,
  SectionHeader,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getBannerManagementCopy } from './banner-copy';
import {
  createEmptyBannerDraft,
  createInitialBannerDrafts,
  duplicateBannerDraft,
  toStudentBannerSlides,
} from './banner-helpers';
import { BannerRepeaterItem } from './banner-repeater-item';
import { getLecturerCopy } from './copy';

export function BannerManagement() {
  const { locale } = useProtectedSession();
  const copy = getBannerManagementCopy(locale);
  const lecturerCopy = getLecturerCopy(locale);
  const uiCopy = getUiCopy(locale);

  const [drafts, setDrafts] = React.useState<StudentBannerDraft[]>(() =>
    createInitialBannerDrafts(),
  );
  const [expandedIds, setExpandedIds] = React.useState<Record<string, boolean>>(
    () => {
      const initial = createInitialBannerDrafts();
      return initial[0] ? { [initial[0].id]: true } : {};
    },
  );
  const [previewLocaleOverride, setPreviewLocaleOverride] =
    React.useState<UiLocale | null>(null);
  const previewLocale = previewLocaleOverride ?? locale;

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
    setDrafts((prev) => {
      const nextItem = createEmptyBannerDraft(prev.length + 1);
      setExpandedIds((current) => ({ ...current, [nextItem.id]: true }));
      return [...prev, nextItem];
    });
  }, []);

  const handleDuplicate = React.useCallback((index: number) => {
    setDrafts((prev) => {
      const target = prev[index];
      if (!target) {
        return prev;
      }
      const copyDraft = duplicateBannerDraft(target);
      const next = [...prev];
      next.splice(index + 1, 0, copyDraft);
      setExpandedIds((current) => ({ ...current, [copyDraft.id]: true }));
      return next;
    });
  }, []);

  const handleRemove = React.useCallback((id: string) => {
    setDrafts((prev) => prev.filter((item) => item.id !== id));
    setExpandedIds((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const handleResetDefaults = React.useCallback(() => {
    const initial = createInitialBannerDrafts();
    setDrafts(initial);
    setExpandedIds(initial[0] ? { [initial[0].id]: true } : {});
  }, []);

  const toggleExpand = React.useCallback((id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  }, []);

  const headingId = React.useId();
  const previewKey = `${previewLocale}-${activePreviewSlides.map((s) => s.id).join(',')}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.pageTitle}
        description={copy.pageDescription}
        breadcrumbs={[
          {
            label: lecturerCopy.nav.dashboard,
            href: localeHref('/admin', locale),
          },
          { label: copy.navLabel },
        ]}
        breadcrumbLabel={lecturerCopy.nav.workspaceNavLabel}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetDefaults}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>{copy.resetDefaultAction}</span>
            </Button>
            <Button type="button" size="sm" onClick={handleAddBanner}>
              <Plus className="size-4" aria-hidden="true" />
              <span>{copy.addBannerAction}</span>
            </Button>
          </div>
        }
      />

      <DemoNotice
        variant="synthetic"
        locale={locale}
        title={copy.uiOnlyNoticeTitle}
        description={copy.uiOnlyNoticeBody}
      />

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
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{copy.addBannerAction}</span>
              </Button>
            </div>
          }
        />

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
                  onToggleExpand={() => toggleExpand(draft.id)}
                  onMove={handleMove}
                  onChange={(nextDraft) =>
                    handleUpdateDraft(draft.id, nextDraft)
                  }
                  onDuplicate={() => handleDuplicate(index)}
                  onRemove={() => handleRemove(draft.id)}
                />
              ))}
            </div>
          )}
        </DndProvider>
      </section>
    </div>
  );
}
