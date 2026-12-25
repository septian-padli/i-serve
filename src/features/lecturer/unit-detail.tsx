'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronsDownUp,
  ChevronsUpDown,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import type {
  ConfigList,
  Material,
  Objective,
  Readiness,
  ScenarioManagement,
  StatisticsView,
  UnitManagement,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthorizedQuery } from '@/lib/query/scoped-queries';
import { invalidateTargets } from '@/lib/query/invalidation';
import { keys } from '@/lib/query/keys';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import { m06Client } from '@/features/results/api-client';
import { splitSyntheticTitle } from '@/features/dashboard/dashboard-shared';
import {
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  LoadingState,
  MetricGrid,
  PageHeader,
  RowActionLink,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
  type RichTextDocument,
  type StatCardProps,
} from '@/components/patterns';
import { RichTextEditor } from '@/components/patterns/rich-text-editor';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cardVariants } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { cn } from '@/lib/ui/cn';
import { getLecturerCopy } from './copy';
import {
  mapWithConcurrency,
  ReadinessPanel,
  useUnsavedNavigationGuard,
} from './shared';

interface ScenarioRowMeta {
  scenario: ScenarioManagement;
  configs: ConfigList | null;
}

function scenarioDisplayContent(s: ScenarioManagement) {
  return (
    s.draft?.content ??
    s.published?.content ?? {
      title: s.slug,
      summary: null,
      objectives: [],
      context: { publicContext: {}, facts: [], notes: null },
      materials: null,
    }
  );
}

export function UnitDetail({ unitSlug }: { unitSlug: string }) {
  const router = useRouter();
  const { profile, locale } = useProtectedSession();
  const queryClient = useQueryClient();
  const copy = getLecturerCopy(locale);

  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'not_found' | 'error'
  >('loading');
  const [unit, setUnit] = React.useState<UnitManagement | null>(null);
  const [etag, setEtag] = React.useState<string>('');
  const [readiness, setReadiness] = React.useState<Readiness>({
    ready: false,
    issues: [],
    activities: [],
  });
  const [scenarios, setScenarios] = React.useState<ScenarioRowMeta[]>([]);
  const [scenarioSearch, setScenarioSearch] = React.useState('');
  const [scenarioStatusFilter, setScenarioStatusFilter] = React.useState<
    'all' | 'published' | 'draft'
  >('all');

  const [title, setTitle] = React.useState('');
  const [summary, setSummary] = React.useState('');
  const [objectives, setObjectives] = React.useState<Objective[]>([]);
  const [newObjective, setNewObjective] = React.useState('');
  const [material, setMaterial] = React.useState<RichTextDocument>({
    type: 'doc',
    content: [],
  });
  const [materialsOpen, setMaterialsOpen] = React.useState(false);
  const materialsPanelId = React.useId();

  const [titleError, setTitleError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [statusConfirm, setStatusConfirm] = React.useState<
    'published' | 'unpublish' | 'discard' | 'delete' | null
  >(null);
  const [baselineSnapshot, setBaselineSnapshot] = React.useState('');
  const formSnapshot = React.useMemo(
    () =>
      JSON.stringify({
        title,
        summary,
        objectives,
        material,
        newObjective,
      }),
    [title, summary, objectives, material, newObjective],
  );
  const hasUnsavedChanges =
    loadState === 'ready' &&
    baselineSnapshot.length > 0 &&
    formSnapshot !== baselineSnapshot;
  const { pendingHref, setPendingHref, confirmLeave } =
    useUnsavedNavigationGuard(hasUnsavedChanges, (href) => router.push(href));

  const syncFormFromUnit = React.useCallback((u: UnitManagement) => {
    const active = u.draft?.content ?? u.published?.content;
    if (!active) return;
    const nextMaterial = active.materials as RichTextDocument;
    setTitle(active.title);
    setSummary(active.summary ?? '');
    setObjectives([...active.objectives]);
    setMaterial(nextMaterial);
    setBaselineSnapshot(
      JSON.stringify({
        title: active.title,
        summary: active.summary ?? '',
        objectives: [...active.objectives],
        material: nextMaterial,
        newObjective: '',
      }),
    );
  }, []);

  const fetchUnitBundle = React.useCallback(async () => {
    const [unitRes, readinessRes] = await Promise.all([
      m02Client.getUnit(unitSlug),
      m02Client.checkUnitReadiness(unitSlug),
    ]);
    const scenarioItems: ScenarioManagement[] = [];
    let scenarioPageNo = 1;
    let scenarioTotal = 0;
    for (;;) {
      const pageRes = await m02Client.listScenarios(unitSlug, {
        page: scenarioPageNo,
        pageSize: 100,
        sort: 'updatedAt',
        direction: 'desc',
      });
      scenarioItems.push(...pageRes.items);
      scenarioTotal = Number(pageRes.pagination.total);
      if (scenarioItems.length >= scenarioTotal || pageRes.items.length === 0) {
        break;
      }
      scenarioPageNo += 1;
    }
    const metas = await mapWithConcurrency(
      scenarioItems,
      4,
      async (scenario) => {
        try {
          const configs = await m02Client.listActivityConfigs(
            unitSlug,
            scenario.slug,
          );
          return { scenario, configs };
        } catch {
          return { scenario, configs: null };
        }
      },
    );
    return { unitRes, readinessRes, metas };
  }, [unitSlug]);

  const refreshAll = React.useCallback(async () => {
    try {
      const { unitRes, readinessRes, metas } = await fetchUnitBundle();
      setUnit(unitRes.data);
      setEtag(unitRes.etag ?? '');
      setReadiness(readinessRes);
      setScenarios(metas);
      syncFormFromUnit(unitRes.data);
      setLoadState('ready');
    } catch (err) {
      if (
        err instanceof ApiProblemError &&
        (err.status === 404 || err.status === 400)
      ) {
        setLoadState('not_found');
      } else {
        setLoadState('error');
      }
    }
  }, [fetchUnitBundle, syncFormFromUnit]);

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const { unitRes, readinessRes, metas } = await fetchUnitBundle();
        if (cancelled) return;
        setUnit(unitRes.data);
        setEtag(unitRes.etag ?? '');
        setReadiness(readinessRes);
        setScenarios(metas);
        syncFormFromUnit(unitRes.data);
        setLoadState('ready');
      } catch (err) {
        if (cancelled) return;
        if (
          err instanceof ApiProblemError &&
          (err.status === 404 || err.status === 400)
        ) {
          setLoadState('not_found');
        } else {
          setLoadState('error');
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [fetchUnitBundle, syncFormFromUnit]);
  // The editor bundle (draft content, readiness, ETag) is fetched fresh and
  // never cached: it is mutable form/write-precondition state. Only the
  // read-only statistics aggregate is eligible for the scoped cache.
  const statisticsQuery = useAuthorizedQuery({
    profileSlug: profile.slug,
    role: 'lecturer',
    queryKey: keys.lecturerUnitStatistics(profile.slug, unitSlug),
    fetch: ({ signal }) => m06Client.getUnitStatistics(unitSlug, { signal }),
    access: {},
    ttl: 'lecturerManagement',
  });
  const statistics: StatisticsView | null =
    statisticsQuery.status === 'ready' ? statisticsQuery.data : null;
  const aggregate =
    statistics?.status === 'ready' ? statistics.aggregate : null;
  const totalSessions = aggregate ? Number(aggregate.sourceSessionCount) : null;
  const scoredSessions = aggregate
    ? Number(aggregate.scoredSessionCount)
    : null;
  const activityCount = (
    activityType: 'conversation' | 'activity' | 'vocab_focus',
  ) => {
    const entry = aggregate?.activityBreakdown.find(
      (item) => item.activityType === activityType,
    );
    return entry ? Number(entry.sessionCount) : null;
  };
  const statsItems: StatCardProps[] = [
    {
      label: locale === 'id' ? 'Total sesi' : 'Total sessions',
      value: totalSessions,
      emptyValueLabel: copy.common.unavailableLabel,
      tone: 'vocab-focus',
    },
    {
      label: locale === 'id' ? 'Sesi berskor' : 'Scored sessions',
      value: scoredSessions,
      emptyValueLabel: copy.common.unavailableLabel,
      tone: 'conversation',
    },
    {
      label: locale === 'id' ? 'Tanpa skor' : 'Not scored',
      value:
        totalSessions !== null && scoredSessions !== null
          ? totalSessions - scoredSessions
          : null,
      emptyValueLabel: copy.common.unavailableLabel,
      tone: 'ai-activity',
    },
    {
      label: 'Meet the Guest',
      value: activityCount('conversation'),
      emptyValueLabel: copy.common.unavailableLabel,
      tone: 'conversation',
    },
    {
      label: 'Catch the Point',
      value: activityCount('activity'),
      emptyValueLabel: copy.common.unavailableLabel,
      tone: 'ai-activity',
    },
    {
      label: 'Language Boost',
      value: activityCount('vocab_focus'),
      emptyValueLabel: copy.common.unavailableLabel,
      tone: 'vocab-focus',
    },
  ];

  const renderScenarioActivities = (row: ScenarioRowMeta) => {
    const active = (row.configs?.items ?? [])
      .filter((c) => c.enabled && c.published !== null)
      .map((c) => copy.scenarioDetail.activityLabels[c.activityType]);
    if (active.length === 0) {
      return (
        <span className="text-sm text-muted-foreground">
          {copy.common.notSet}
        </span>
      );
    }
    return (
      <div className="flex flex-wrap gap-1.5">
        {active.map((label) => (
          <Badge key={label} variant="neutral" className="font-normal">
            {label}
          </Badge>
        ))}
      </div>
    );
  };

  const renderScenarioCard = (row: ScenarioRowMeta) => {
    const { scenario } = row;
    const content = scenarioDisplayContent(scenario);
    return (
      <article className={cn(cardVariants(), 'p-4')}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <Link
              href={localeHref(
                `/admin/learning/${unitSlug}/scenarios/${scenario.slug}`,
                locale,
              )}
              className="inline-flex min-h-11 items-center text-base font-semibold leading-tight text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {splitSyntheticTitle(content.title)}
            </Link>
            <p className="break-words text-xs text-muted-foreground">
              {scenario.slug}
            </p>
          </div>
          <StatusBadge
            status={scenario.status}
            locale={locale}
            className="shrink-0"
          />
        </div>

        <div className="mt-3 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            {copy.unitDetail.scenarioColumns.activities}
          </p>
          {renderScenarioActivities(row)}
        </div>

        <Button asChild variant="outline" className="mt-4 w-full">
          <Link
            href={localeHref(
              `/admin/learning/${unitSlug}/scenarios/${scenario.slug}`,
              locale,
            )}
          >
            {copy.unitDetail.manageScenario}
          </Link>
        </Button>
      </article>
    );
  };

  const filteredScenarios = React.useMemo(
    () =>
      scenarios.filter((row) => {
        if (
          scenarioStatusFilter !== 'all' &&
          row.scenario.status !== scenarioStatusFilter
        ) {
          return false;
        }
        return true;
      }),
    [scenarioStatusFilter, scenarios],
  );

  const scenarioColumns: DataTableColumn<ScenarioRowMeta>[] = [
    {
      id: 'scenario',
      header: copy.unitDetail.scenarioColumns.scenario,
      isRowHeader: true,
      enableSorting: true,
      sortValue: (row) => scenarioDisplayContent(row.scenario).title,
      filterValue: (row) =>
        `${scenarioDisplayContent(row.scenario).title} ${row.scenario.slug}`,
      cell: (row) => {
        const content = scenarioDisplayContent(row.scenario);
        return (
          <div className="space-y-0.5">
            <Link
              href={localeHref(
                `/admin/learning/${unitSlug}/scenarios/${row.scenario.slug}`,
                locale,
              )}
              className="inline-flex min-h-11 min-w-11 items-center font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-0 md:min-w-0"
            >
              {splitSyntheticTitle(content.title)}
            </Link>
            <p className="text-xs text-muted-foreground">{row.scenario.slug}</p>
          </div>
        );
      },
    },
    {
      id: 'status',
      header: copy.unitDetail.scenarioColumns.status,
      cell: (row) => (
        <StatusBadge status={row.scenario.status} locale={locale} />
      ),
    },
    {
      id: 'activities',
      header: copy.unitDetail.scenarioColumns.activities,
      cell: (row) => renderScenarioActivities(row),
    },
    {
      id: 'action',
      header: copy.unitDetail.scenarioColumns.action,
      align: 'right',
      hideable: false,
      cell: (row) => (
        <div className="flex justify-end">
          <RowActionLink
            href={localeHref(
              `/admin/learning/${unitSlug}/scenarios/${row.scenario.slug}`,
              locale,
            )}
            label={copy.unitDetail.manageScenario}
            icon={<Settings2 aria-hidden="true" />}
          />
        </div>
      ),
    },
  ];

  const invalidateUnitCaches = React.useCallback(
    () =>
      invalidateTargets(
        queryClient,
        { profileSlug: profile.slug, role: 'lecturer' },
        [
          { resource: 'lecturer-unit', unitSlug },
          { resource: 'lecturer-lookups' },
        ],
      ),
    [queryClient, profile.slug, unitSlug],
  );

  const handleSaveDraft = async (event: React.FormEvent) => {
    event.preventDefault();

    if (!title.trim()) {
      setTitleError(copy.unitCreate.validationTitleRequired);
      return;
    }

    setBusy(true);
    try {
      const cleanedObjectives = objectives
        .map((item) => ({ ...item, text: item.text.trim() }))
        .filter((item) => item.text.length > 0);
      const res = await m02Client.editUnitDraft(unitSlug, etag, {
        title: title.trim(),
        summary: summary.trim() ? summary.trim() : null,
        objectives: cleanedObjectives,
        materials: material as Material,
      });
      setUnit(res.data);
      setEtag(res.etag ?? '');
      syncFormFromUnit(res.data);
      setReadiness(await m02Client.checkUnitReadiness(unitSlug));
      await invalidateUnitCaches();
      toast.success(copy.common.savedFeedback);
    } catch (err) {
      if (err instanceof ApiProblemError && err.status === 412) {
        // Stale precondition: refresh the authoritative unit/ETag but keep the
        // dirty draft fields the lecturer is editing.
        const fresh = await m02Client.getUnit(unitSlug).catch(() => null);
        if (fresh) {
          setUnit(fresh.data);
          setEtag(fresh.etag ?? '');
          const freshReadiness = await m02Client
            .checkUnitReadiness(unitSlug)
            .catch(() => null);
          if (freshReadiness) setReadiness(freshReadiness);
        }
      }
      toast.error(
        err instanceof Error
          ? `${copy.common.errorPrefix}: ${err.message}`
          : copy.common.errorPrefix,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAddObjective = () => {
    const trimmed = newObjective.trim();
    if (!trimmed) return;
    setObjectives((prev) => [
      ...prev,
      {
        key: `obj-${prev.length + 1}-${Date.now().toString(36)}`,
        text: trimmed,
      },
    ]);
    setNewObjective('');
  };

  const handleConfirmAction = async () => {
    const action = statusConfirm;
    setStatusConfirm(null);
    if (!action || !unit) return;

    setBusy(true);
    try {
      if (action === 'delete') {
        await m02Client.deleteUnit(unitSlug, etag);
        await invalidateUnitCaches();
        router.push(localeHref('/admin/learning', locale));
        return;
      }
      if (action === 'discard') {
        await m02Client.discardUnitDraft(unitSlug, etag);
        await invalidateUnitCaches();
        await refreshAll();
        toast.success(copy.common.deletedFeedback);
        return;
      }
      if (action === 'published') {
        const res = await m02Client.publishUnit(unitSlug, etag);
        setUnit(res.data);
        setEtag(res.etag ?? '');
        syncFormFromUnit(res.data);
        setReadiness(await m02Client.checkUnitReadiness(unitSlug));
        await invalidateUnitCaches();
        toast.success(copy.common.statusUpdatedFeedback);
        return;
      }
      if (action === 'unpublish') {
        const res = await m02Client.unpublishUnit(unitSlug, etag);
        setUnit(res.data);
        setEtag(res.etag ?? '');
        syncFormFromUnit(res.data);
        setReadiness(await m02Client.checkUnitReadiness(unitSlug));
        await invalidateUnitCaches();
        toast.success(copy.common.statusUpdatedFeedback);
      }
    } catch (err) {
      toast.error(
        err instanceof Error
          ? `${copy.common.errorPrefix}: ${err.message}`
          : copy.common.errorPrefix,
      );
    } finally {
      setBusy(false);
    }
  };

  if (loadState === 'loading') {
    return (
      <div className="space-y-6">
        <LoadingState label={copy.learning.loadingLabel} />
      </div>
    );
  }

  if (loadState === 'error') {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.learning.errorTitle}
          description={copy.learning.errorDescription}
          onRetry={() => {
            setLoadState('loading');
            void refreshAll();
          }}
          locale={locale}
        />
      </div>
    );
  }

  if (loadState === 'not_found' || !unit) {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.unitDetail.notFoundTitle}
          description={copy.unitDetail.notFoundDescription}
          action={
            <Button asChild variant="outline">
              <Link href={localeHref('/admin/learning', locale)}>
                {copy.nav.backToLearning}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const activeVersion = unit.draft ?? unit.published;
  const hasDraft = unit.draft !== null;
  const isPublished = unit.status === 'published';
  const canDeleteUnit =
    !unit.slugLocked && !isPublished && scenarios.length === 0;
  const canDiscardDraft = hasDraft && unit.published !== null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={splitSyntheticTitle(activeVersion?.content.title ?? unit.slug)}
        description={activeVersion?.content.summary ?? undefined}
        backLink={{
          label: copy.nav.backToLearning,
          href: localeHref('/admin/learning', locale),
        }}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          {
            label: copy.nav.learning,
            href: localeHref('/admin/learning', locale),
          },
          {
            label: splitSyntheticTitle(
              activeVersion?.content.title ?? unit.slug,
            ),
          },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        status={<StatusBadge status={unit.status} locale={locale} />}
        actions={
          <div
            role="group"
            aria-label={copy.learning.columns.status}
            className="flex flex-wrap items-center gap-2"
          >
            {hasDraft ? (
              <Button
                type="button"
                size="sm"
                disabled={busy || !readiness.ready}
                onClick={() => setStatusConfirm('published')}
              >
                {copy.common.publishSynthetic}
              </Button>
            ) : null}
            {isPublished ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setStatusConfirm('unpublish')}
              >
                {copy.common.unpublishSynthetic}
              </Button>
            ) : null}
            {canDiscardDraft ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setStatusConfirm('discard')}
              >
                {locale === 'id' ? 'Buang draf' : 'Discard draft'}
              </Button>
            ) : null}
            {canDeleteUnit ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={busy}
                onClick={() => setStatusConfirm('delete')}
              >
                <Trash2 aria-hidden="true" />
                <span>{copy.common.deleteDraft}</span>
              </Button>
            ) : null}
          </div>
        }
      />

      <ReadinessPanel
        report={readiness}
        locale={locale}
        isPublished={isPublished}
        hasDraft={hasDraft}
      />

      <form onSubmit={handleSaveDraft} className="space-y-6" noValidate>
        <SectionCard
          title={copy.unitDetail.infoTitle}
          badge={
            <span className="text-xs font-medium text-muted-foreground">
              {hasDraft
                ? `Draft v${unit.draft!.version}`
                : `Published v${unit.published?.version ?? 1}`}{' '}
              ({unit.slug})
            </span>
          }
        >
          <div className="space-y-6">
            <div className="space-y-4">
              <FormField
                id="unit-detail-title"
                label={copy.unitCreate.titleLabel}
                required
                requiredText={locale === 'id' ? 'Wajib diisi' : 'Required'}
                error={titleError}
              >
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    value={title}
                    onChange={(event) => {
                      setTitle(event.target.value);
                      setTitleError(null);
                    }}
                  />
                )}
              </FormField>

              <FormField
                id="unit-detail-summary"
                label={copy.unitCreate.summaryLabel}
              >
                {(fieldProps) => (
                  <Textarea
                    {...fieldProps}
                    rows={3}
                    value={summary}
                    onChange={(event) => setSummary(event.target.value)}
                  />
                )}
              </FormField>
            </div>

            <div className="space-y-3 border-t border-border pt-5">
              <h3 className="text-sm font-semibold text-foreground">
                {copy.unitCreate.objectivesTitle}
              </h3>

              {objectives.map((objective, idx) => (
                <div key={objective.key} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="w-5 shrink-0 pt-3 text-right text-xs font-medium tabular-nums text-muted-foreground"
                  >
                    {idx + 1}
                  </span>
                  <Input
                    className="min-w-0 flex-1"
                    aria-label={`${copy.unitCreate.objectivesTitle} ${idx + 1}`}
                    value={objective.text}
                    onChange={(event) => {
                      setObjectives((prev) =>
                        prev.map((item) =>
                          item.key === objective.key
                            ? { ...item, text: event.target.value }
                            : item,
                        ),
                      );
                    }}
                  />
                  <Button
                    type="button"
                    variant="destructive-outline"
                    size="icon"
                    aria-label={`${copy.common.removeItem} ${idx + 1}`}
                    className="shrink-0"
                    onClick={() => {
                      setObjectives((prev) =>
                        prev.filter((item) => item.key !== objective.key),
                      );
                    }}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              ))}

              <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
                <Input
                  className="min-w-0 flex-1"
                  aria-label={copy.unitCreate.objectivePlaceholder}
                  value={newObjective}
                  onChange={(event) => setNewObjective(event.target.value)}
                  placeholder={copy.unitCreate.objectivePlaceholder}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="shrink-0"
                  onClick={handleAddObjective}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>{copy.unitCreate.addObjective}</span>
                </Button>
              </div>
            </div>

            <div className="border-t border-border pt-5">
              <h3>
                <button
                  type="button"
                  aria-expanded={materialsOpen}
                  aria-controls={materialsPanelId}
                  onClick={() => setMaterialsOpen((prev) => !prev)}
                  className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-md)] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="text-sm font-semibold text-foreground transition-colors group-hover:text-primary">
                    {copy.unitCreate.materialsTitle}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'inline-flex size-10 shrink-0 items-center justify-center rounded-full border transition-colors lg:size-9',
                      materialsOpen
                        ? 'border-transparent bg-primary-subtle text-accent-foreground'
                        : 'border-[var(--control-border)] bg-transparent text-foreground group-hover:bg-[color-mix(in_srgb,currentColor_8%,transparent)]',
                    )}
                  >
                    {materialsOpen ? (
                      <ChevronsDownUp className="size-4" />
                    ) : (
                      <ChevronsUpDown className="size-4" />
                    )}
                  </span>
                </button>
              </h3>
              <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">
                {copy.unitCreate.materialsDescription}
              </p>

              <div
                id={materialsPanelId}
                hidden={!materialsOpen}
                className="pt-4"
              >
                <RichTextEditor
                  id="unit-detail-material"
                  label={copy.unitCreate.materialLabel}
                  value={material}
                  onChange={setMaterial}
                  resolveAssetUrl={(assetId) =>
                    `/api/v1/assets/${assetId}/mock-content`
                  }
                  locale={locale}
                  surface="inline"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
              <Button
                type="submit"
                disabled={busy}
                className="w-full sm:w-auto"
              >
                {hasDraft
                  ? copy.common.saveDraft
                  : locale === 'id'
                    ? 'Simpan sebagai draf baru'
                    : 'Save as new draft'}
              </Button>
            </div>
          </div>
        </SectionCard>
      </form>

      <SectionCard
        title={copy.unitDetail.scenariosTitle}
        description={copy.unitDetail.scenariosDescription}
        actions={
          <Button asChild size="sm">
            <Link
              href={localeHref(
                `/admin/learning/${unit.slug}/scenarios/create`,
                locale,
              )}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>{copy.unitDetail.createScenarioCta}</span>
            </Link>
          </Button>
        }
      >
        <DataTable
          columns={scenarioColumns}
          rows={filteredScenarios}
          getRowKey={(row) => row.scenario.slug}
          caption={copy.unitDetail.scenariosTitle}
          mobileLayout="cards"
          mobileRender={renderScenarioCard}
          locale={locale}
          preferences={{ tableId: 'lecturer-unit-scenarios' }}
          pagination={{ mode: 'client', initialPageSize: 10 }}
          toolbar={{
            className: 'border-border/70 bg-background/60 p-3.5',
            search: {
              value: scenarioSearch,
              onChange: setScenarioSearch,
              placeholder:
                locale === 'id' ? 'Cari skenario...' : 'Search scenarios...',
            },
            filters: [
              {
                id: 'scenario-status',
                label: locale === 'id' ? 'Status skenario' : 'Scenario status',
                value: scenarioStatusFilter,
                options: [
                  { value: 'all', label: locale === 'id' ? 'Semua' : 'All' },
                  {
                    value: 'published',
                    label: locale === 'id' ? 'Terbit' : 'Published',
                  },
                  { value: 'draft', label: locale === 'id' ? 'Draf' : 'Draft' },
                ],
                onChange: (value) =>
                  setScenarioStatusFilter(
                    value as 'all' | 'published' | 'draft',
                  ),
              },
            ],
            hasActiveFilters:
              scenarioSearch.trim().length > 0 ||
              scenarioStatusFilter !== 'all',
            onReset: () => {
              setScenarioSearch('');
              setScenarioStatusFilter('all');
            },
          }}
          emptyState={
            <EmptyState
              title={copy.unitDetail.noScenariosTitle}
              description={copy.unitDetail.noScenariosDescription}
              action={
                <Button asChild>
                  <Link
                    href={localeHref(
                      `/admin/learning/${unit.slug}/scenarios/create`,
                      locale,
                    )}
                  >
                    {copy.unitDetail.createScenarioCta}
                  </Link>
                </Button>
              }
            />
          }
        />
      </SectionCard>

      <SectionCard
        title={copy.unitDetail.statsTitle}
        description={copy.unitDetail.statsDescription}
      >
        <MetricGrid items={statsItems} columns={6} />
      </SectionCard>

      <ConfirmDialog
        open={statusConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setStatusConfirm(null);
        }}
        title={
          statusConfirm === 'published'
            ? copy.unitDetail.publishConfirmTitle
            : statusConfirm === 'delete'
              ? copy.unitDetail.deleteConfirmTitle
              : statusConfirm === 'discard'
                ? locale === 'id'
                  ? 'Buang draf unit?'
                  : 'Discard unit draft?'
                : copy.unitDetail.unpublishConfirmTitle
        }
        description={
          statusConfirm === 'published'
            ? copy.unitDetail.publishConfirmDescription
            : statusConfirm === 'delete'
              ? copy.unitDetail.deleteConfirmDescription
              : statusConfirm === 'discard'
                ? locale === 'id'
                  ? 'Perubahan draf yang belum diterbitkan akan dihapus.'
                  : 'Unpublished draft changes will be discarded.'
                : copy.unitDetail.unpublishConfirmDescription
        }
        confirmIcon={
          statusConfirm === 'delete' || statusConfirm === 'discard' ? (
            <Trash2 aria-hidden="true" />
          ) : undefined
        }
        variant={
          statusConfirm === 'delete' || statusConfirm === 'discard'
            ? 'destructive'
            : 'default'
        }
        locale={locale}
        onConfirm={() => void handleConfirmAction()}
      />
      <ConfirmDialog
        open={pendingHref !== null}
        onOpenChange={(open) => {
          if (!open) setPendingHref(null);
        }}
        title={copy.common.unsavedTitle}
        description={copy.common.unsavedDescription}
        confirmLabel={copy.common.leaveWithoutSaving}
        cancelLabel={copy.common.stayAndEdit}
        variant="destructive"
        locale={locale}
        onConfirm={confirmLeave}
      />
    </div>
  );
}
