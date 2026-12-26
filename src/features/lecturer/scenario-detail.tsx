'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import type {
  ConfigManagement,
  Material,
  Objective,
  Question,
  Readiness,
  ScenarioContext,
  ScenarioManagement,
  StatisticsView,
  UnitManagement,
  VocabReference,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { useQueryClient } from '@tanstack/react-query';
import { invalidateTargets } from '@/lib/query/invalidation';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import { m06Client } from '@/features/results/api-client';
import { splitSyntheticTitle } from '@/features/dashboard/dashboard-shared';
import {
  ConfirmDialog,
  ErrorState,
  LoadingState,
  MetricGrid,
  PageHeader,
  SectionCard,
  StatusBadge,
  Tabs,
  createEmptyMaterialDocument,
  type RichTextDocument,
  type StatCardProps,
  type TabItem,
} from '@/components/patterns';
import { RichTextEditor } from '@/components/patterns/rich-text-editor';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { headingVariants } from '@/components/ui/typography';
import { cn } from '@/lib/ui/cn';
import { toast } from 'sonner';
import { getLecturerCopy } from './copy';
import { ScenarioActivityTab } from './scenario-activity-tab';
import { ScenarioConversationTab } from './scenario-conversation-tab';
import { ScenarioVocabTab } from './scenario-vocab-tab';
import { ReadinessPanel, useUnsavedNavigationGuard } from './shared';

const TAB_ACTIVITY_TYPE: Partial<
  Record<string, ConfigManagement['activityType']>
> = {
  conversation: 'conversation',
  activity: 'activity',
  vocab: 'vocab_focus',
};
type ConfigEntry = { config: ConfigManagement | null; etag: string | null };
interface TabData {
  activityType: ConfigManagement['activityType'];
  entry: ConfigEntry;
  nextQuestions?: Question[];
  nextVocab?: VocabReference[];
}
async function fetchAllQuestions(
  unitSlug: string,
  scenarioSlug: string,
): Promise<Question[]> {
  try {
    const nextQuestions: Question[] = [];
    let pageNo = 1;
    let total = 0;
    for (;;) {
      const qPage = await m02Client.listQuestions(unitSlug, scenarioSlug, {
        page: pageNo,
        pageSize: 100,
        sort: 'position',
        direction: 'asc',
      });
      nextQuestions.push(...qPage.data.items);
      total = Number(qPage.data.pagination.total);
      if (nextQuestions.length >= total || qPage.data.items.length === 0) {
        break;
      }
      pageNo += 1;
    }
    return nextQuestions;
  } catch {
    return [];
  }
}
async function fetchAllVocab(
  unitSlug: string,
  scenarioSlug: string,
): Promise<VocabReference[]> {
  try {
    const nextVocab: VocabReference[] = [];
    let pageNo = 1;
    let total = 0;
    for (;;) {
      const vPage = await m02Client.listVocabReferences(
        unitSlug,
        scenarioSlug,
        {
          page: pageNo,
          pageSize: 100,
          sort: 'position',
          direction: 'asc',
        },
      );
      nextVocab.push(...vPage.data.items);
      total = Number(vPage.data.pagination.total);
      if (nextVocab.length >= total || vPage.data.items.length === 0) {
        break;
      }
      pageNo += 1;
    }
    return nextVocab;
  } catch {
    return [];
  }
}
const ACTIVITY_ORDER: ReadonlyArray<ConfigManagement['activityType']> = [
  'conversation',
  'activity',
  'vocab_focus',
];

export function ScenarioDetail({
  unitSlug,
  scenarioSlug,
}: {
  unitSlug: string;
  scenarioSlug: string;
}) {
  const router = useRouter();
  const { profile, locale } = useProtectedSession();
  const queryClient = useQueryClient();
  const copy = getLecturerCopy(locale);
  const [statistics, setStatistics] = React.useState<StatisticsView | null>(
    null,
  );

  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'not_found' | 'error'
  >('loading');
  const [unit, setUnit] = React.useState<UnitManagement | null>(null);
  const [scenario, setScenario] = React.useState<ScenarioManagement | null>(
    null,
  );
  const [scenarioEtag, setScenarioEtag] = React.useState('');
  const [readiness, setReadiness] = React.useState<Readiness>({
    ready: false,
    issues: [],
    activities: [],
  });
  const [configsByType, setConfigsByType] = React.useState<
    Record<
      ConfigManagement['activityType'],
      { config: ConfigManagement | null; etag: string | null }
    >
  >({
    conversation: { config: null, etag: null },
    activity: { config: null, etag: null },
    vocab_focus: { config: null, etag: null },
  });
  const [questions, setQuestions] = React.useState<Question[]>([]);
  const [vocabReferences, setVocabReferences] = React.useState<
    VocabReference[]
  >([]);

  const [title, setTitle] = React.useState('');
  const [summary, setSummary] = React.useState('');
  const [briefContext, setBriefContext] = React.useState('');
  const [baseContext, setBaseContext] = React.useState<ScenarioContext>({
    publicContext: {},
    facts: [],
    notes: null,
  });
  const [objectives, setObjectives] = React.useState<Objective[]>([]);
  const [newObjective, setNewObjective] = React.useState('');
  const [materials, setMaterials] = React.useState<RichTextDocument>(() =>
    createEmptyMaterialDocument(),
  );

  const [busy, setBusy] = React.useState(false);
  const [activityDirty, setActivityDirty] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState('overview');
  const [availabilityOpen, setAvailabilityOpen] = React.useState(false);
  const availabilityContentId = React.useId();
  const [pendingTab, setPendingTab] = React.useState<string | null>(null);
  const [statusConfirm, setStatusConfirm] = React.useState<
    'published' | 'unpublish' | 'discard' | 'delete' | null
  >(null);
  const [baselineSnapshot, setBaselineSnapshot] = React.useState('');
  const overviewSnapshot = React.useMemo(
    () =>
      JSON.stringify({
        title,
        summary,
        briefContext,
        baseContext,
        objectives,
        newObjective,
        materials,
      }),
    [
      title,
      summary,
      briefContext,
      baseContext,
      objectives,
      newObjective,
      materials,
    ],
  );
  const overviewDirty =
    loadState === 'ready' &&
    baselineSnapshot.length > 0 &&
    overviewSnapshot !== baselineSnapshot;
  const overviewDirtyRef = React.useRef(false);
  React.useEffect(() => {
    overviewDirtyRef.current = overviewDirty;
  }, [overviewDirty]);
  const { pendingHref, setPendingHref, confirmLeave } =
    useUnsavedNavigationGuard(overviewDirty, (href) => router.push(href));

  const [tabError, setTabError] = React.useState<string | null>(null);
  const [tabReloadKey, setTabReloadKey] = React.useState(0);
  const [loadedTabs, setLoadedTabs] = React.useState<ReadonlySet<string>>(
    () => new Set(['overview']),
  );

  const fetchTabData = React.useCallback(
    async (tab: string): Promise<TabData | null> => {
      const activityType = TAB_ACTIVITY_TYPE[tab];
      if (!activityType) return null;
      let entry: ConfigEntry = { config: null, etag: null };
      try {
        const detail = await m02Client.getActivityConfig(
          unitSlug,
          scenarioSlug,
          activityType,
        );
        entry = { config: detail.data, etag: detail.etag };
      } catch (err) {
        if (err instanceof ApiProblemError && err.status === 404) {
          entry = { config: null, etag: null };
        } else {
          throw err;
        }
      }
      const nextQuestions: Question[] | undefined =
        activityType === 'activity' && entry.config
          ? await fetchAllQuestions(unitSlug, scenarioSlug)
          : undefined;
      const nextVocab: VocabReference[] | undefined =
        activityType === 'vocab_focus' && entry.config
          ? await fetchAllVocab(unitSlug, scenarioSlug)
          : undefined;
      return { activityType, entry, nextQuestions, nextVocab };
    },
    [scenarioSlug, unitSlug],
  );
  const applyTabData = React.useCallback((data: TabData) => {
    setConfigsByType((prev) => ({
      ...prev,
      [data.activityType]: data.entry,
    }));
    if (data.nextQuestions !== undefined) {
      setQuestions(data.nextQuestions);
    }
    if (data.nextVocab !== undefined) {
      setVocabReferences(data.nextVocab);
    }
  }, []);

  const syncForm = React.useCallback(
    (sc: ScenarioManagement) => {
      const active = sc.draft?.content ?? sc.published?.content;
      if (!active) return;
      const nextBrief =
        active.context.publicContext.brief ??
        active.context.publicContext.setting ??
        '';
      const nextMaterials =
        (active.materials as RichTextDocument | null) ??
        createEmptyMaterialDocument();
      setTitle(active.title);
      setSummary(active.summary ?? '');
      setBaseContext(active.context);
      setBriefContext(nextBrief);
      setObjectives([...active.objectives]);
      setMaterials(nextMaterials);
      setBaselineSnapshot(
        JSON.stringify({
          title: active.title,
          summary: active.summary ?? '',
          briefContext: nextBrief,
          baseContext: active.context,
          objectives: [...active.objectives],
          newObjective: '',
          materials: nextMaterials,
        }),
      );
    },
    [
      setBaseContext,
      setBaselineSnapshot,
      setBriefContext,
      setMaterials,
      setObjectives,
      setSummary,
      setTitle,
    ],
  );

  const fetchScenarioBundle = React.useCallback(
    async (tab: string) => {
      const [unitRes, scenarioRes, readinessRes, configList] =
        await Promise.all([
          m02Client.getUnit(unitSlug),
          m02Client.getScenario(unitSlug, scenarioSlug),
          m02Client.checkScenarioReadiness(unitSlug, scenarioSlug),
          m02Client.listActivityConfigs(unitSlug, scenarioSlug),
        ]);

      const nextConfigs: Record<
        ConfigManagement['activityType'],
        { config: ConfigManagement | null; etag: string | null }
      > = {
        conversation: { config: null, etag: null },
        activity: { config: null, etag: null },
        vocab_focus: { config: null, etag: null },
      };
      for (const item of configList.items) {
        nextConfigs[item.activityType] = { config: item, etag: null };
      }

      const tabData = await fetchTabData(tab);
      if (tabData) {
        nextConfigs[tabData.activityType] = tabData.entry;
      }

      // The tab badges count these lists, so they load even while the tab is
      // closed. Tab config details stay lazy.
      const [nextQuestions, nextVocab] = await Promise.all([
        tabData?.nextQuestions ??
          (nextConfigs.activity.config
            ? fetchAllQuestions(unitSlug, scenarioSlug)
            : []),
        tabData?.nextVocab ??
          (nextConfigs.vocab_focus.config
            ? fetchAllVocab(unitSlug, scenarioSlug)
            : []),
      ]);

      return {
        unitRes,
        scenarioRes,
        readinessRes,
        nextConfigs,
        nextQuestions,
        nextVocab,
      };
    },
    [fetchTabData, scenarioSlug, unitSlug],
  );

  const refreshAll = React.useCallback(
    async (options?: { forceSync?: boolean }) => {
      try {
        const bundle = await fetchScenarioBundle(activeTab);
        setUnit(bundle.unitRes.data);
        setScenario(bundle.scenarioRes.data);
        setScenarioEtag(bundle.scenarioRes.etag ?? '');
        setReadiness(bundle.readinessRes);
        setConfigsByType(bundle.nextConfigs);
        setQuestions(bundle.nextQuestions);
        setVocabReferences(bundle.nextVocab);
        setLoadedTabs(new Set(['overview', activeTab]));
        setTabError(null);
        if (options?.forceSync || !overviewDirtyRef.current) {
          syncForm(bundle.scenarioRes.data);
        }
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
    },
    [activeTab, fetchScenarioBundle, syncForm],
  );

  const invalidateScenarioCaches = React.useCallback(
    () =>
      invalidateTargets(
        queryClient,
        { profileSlug: profile.slug, role: 'lecturer' },
        [{ resource: 'lecturer-scenario', unitSlug, scenarioSlug }],
      ),
    [queryClient, profile.slug, unitSlug, scenarioSlug],
  );

  // Tab editors call this only after an authoritative server read/write (or a
  // stale-version refresh), so dependent scoped caches are refreshed there.
  const refreshAfterMutation = React.useCallback(async () => {
    await refreshAll();
    await invalidateScenarioCaches();
  }, [refreshAll, invalidateScenarioCaches]);

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const bundle = await fetchScenarioBundle('overview');
        if (cancelled) return;
        setLoadedTabs(new Set(['overview']));
        setTabError(null);
        setUnit(bundle.unitRes.data);
        setScenario(bundle.scenarioRes.data);
        setScenarioEtag(bundle.scenarioRes.etag ?? '');
        setReadiness(bundle.readinessRes);
        setConfigsByType(bundle.nextConfigs);
        setQuestions(bundle.nextQuestions);
        setVocabReferences(bundle.nextVocab);
        syncForm(bundle.scenarioRes.data);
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
  }, [fetchScenarioBundle, syncForm]);
  React.useEffect(() => {
    if (loadState !== 'ready') return;
    if (activeTab === 'overview' || loadedTabs.has(activeTab)) {
      return;
    }
    let cancelled = false;
    void fetchTabData(activeTab)
      .then((data) => {
        if (cancelled) return;
        if (data) applyTabData(data);
        setLoadedTabs((prev) => new Set(prev).add(activeTab));
        setTabError(null);
      })
      .catch(() => {
        if (cancelled) return;
        setTabError(activeTab);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeTab,
    applyTabData,
    fetchTabData,
    loadState,
    loadedTabs,
    tabReloadKey,
  ]);
  React.useEffect(() => {
    let cancelled = false;
    m06Client
      .getScenarioStatistics(unitSlug, scenarioSlug)
      .then((view) => {
        if (!cancelled) setStatistics(view);
      })
      .catch(() => {
        if (!cancelled) setStatistics(null);
      });
    return () => {
      cancelled = true;
    };
  }, [scenarioSlug, unitSlug]);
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
      tone: 'primary',
    },
    {
      label: locale === 'id' ? 'Sesi berskor' : 'Scored sessions',
      value: scoredSessions,
      emptyValueLabel: copy.common.unavailableLabel,
    },
    {
      label: 'Meet the Guest',
      value: activityCount('conversation'),
      emptyValueLabel: copy.common.unavailableLabel,
    },
    {
      label: 'Catch the Point',
      value: activityCount('activity'),
      emptyValueLabel: copy.common.unavailableLabel,
    },
    {
      label: 'Language Boost',
      value: activityCount('vocab_focus'),
      emptyValueLabel: copy.common.unavailableLabel,
    },
    {
      label: locale === 'id' ? 'Tanpa skor' : 'Not scored',
      value:
        totalSessions !== null && scoredSessions !== null
          ? totalSessions - scoredSessions
          : null,
      emptyValueLabel: copy.common.unavailableLabel,
      tone: 'muted',
    },
  ];

  const handleSaveOverview = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      toast.error(copy.scenarioCreate.validationTitleRequired);
      return;
    }

    setBusy(true);
    try {
      const cleanedObjectives = objectives
        .map((item) => ({ ...item, text: item.text.trim() }))
        .filter((item) => item.text.length > 0);
      const nextContext: ScenarioContext = {
        ...baseContext,
        publicContext: {
          ...baseContext.publicContext,
          ...(briefContext.trim() ? { brief: briefContext.trim() } : {}),
        },
      };
      await m02Client.editScenarioDraft(unitSlug, scenarioSlug, scenarioEtag, {
        title: title.trim(),
        summary: summary.trim() ? summary.trim() : null,
        objectives: cleanedObjectives,
        context: nextContext,
        materials: materials as Material,
      });
      await refreshAll({ forceSync: true });
      await invalidateScenarioCaches();
      toast.success(copy.common.savedFeedback);
    } catch (err) {
      if (err instanceof ApiProblemError && err.status === 412) {
        // Stale precondition: refresh the authoritative scenario ETag without
        // resetting the lecturer's dirty overview draft.
        const fresh = await m02Client
          .getScenario(unitSlug, scenarioSlug)
          .catch(() => null);
        if (fresh) {
          setScenario(fresh.data);
          setScenarioEtag(fresh.etag ?? '');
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

  const handleToggleAvailability = async (
    activityType: ConfigManagement['activityType'],
    nextAvailable: boolean,
  ) => {
    const entry = configsByType[activityType];
    if (!entry.config) {
      toast.error(
        locale === 'id'
          ? 'Konfigurasi aktivitas belum dibuat.'
          : 'Activity configuration has not been created yet.',
      );
      return;
    }
    setBusy(true);
    try {
      const etag =
        entry.etag ??
        (
          await m02Client.getActivityConfig(
            unitSlug,
            scenarioSlug,
            activityType,
          )
        ).etag;
      if (!etag) {
        toast.error(
          locale === 'id'
            ? 'Konfigurasi aktivitas belum dibuat.'
            : 'Activity configuration has not been created yet.',
        );
        return;
      }
      await m02Client.setActivityAvailability(
        unitSlug,
        scenarioSlug,
        activityType,
        etag,
        { enabled: nextAvailable },
      );
      await refreshAll();
      await invalidateScenarioCaches();
      toast.success(copy.common.statusUpdatedFeedback);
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

  const handleConfirmStatus = async () => {
    const action = statusConfirm;
    setStatusConfirm(null);
    if (!action || !scenario) return;

    setBusy(true);
    try {
      if (action === 'delete') {
        await m02Client.deleteScenario(unitSlug, scenarioSlug, scenarioEtag);
        await invalidateScenarioCaches();
        router.push(localeHref(`/admin/learning/${unitSlug}`, locale));
        return;
      }
      if (action === 'discard') {
        await m02Client.discardScenarioDraft(
          unitSlug,
          scenarioSlug,
          scenarioEtag,
        );
        await refreshAll({ forceSync: true });
        await invalidateScenarioCaches();
        toast.success(copy.common.deletedFeedback);
        return;
      }
      if (action === 'published') {
        await m02Client.publishScenario(unitSlug, scenarioSlug, scenarioEtag);
        await refreshAll();
        await invalidateScenarioCaches();
        toast.success(copy.common.statusUpdatedFeedback);
        return;
      }
      if (action === 'unpublish') {
        await m02Client.unpublishScenario(unitSlug, scenarioSlug, scenarioEtag);
        await refreshAll();
        await invalidateScenarioCaches();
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
          onRetry={() => void refreshAll()}
          locale={locale}
        />
      </div>
    );
  }

  if (loadState === 'not_found' || !unit || !scenario) {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.scenarioDetail.notFoundTitle}
          description={copy.scenarioDetail.notFoundDescription}
          action={
            <Button asChild variant="outline">
              <Link
                href={localeHref(
                  unit ? `/admin/learning/${unit.slug}` : '/admin/learning',
                  locale,
                )}
              >
                {copy.nav.backToLearning}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const unitTitle = splitSyntheticTitle(
    unit.draft?.content.title ?? unit.published?.content.title ?? unit.slug,
  );
  const activeScenario = scenario.draft ?? scenario.published;
  const hasDraft = scenario.draft !== null;
  const isPublished = scenario.status === 'published';
  const hasConfigs = ACTIVITY_ORDER.some(
    (type) => configsByType[type].config !== null,
  );
  const canDeleteScenario = !scenario.slugLocked && !isPublished && !hasConfigs;
  const canDiscardDraft = hasDraft && scenario.published !== null;
  const hasLifecycleActions =
    hasDraft || isPublished || canDiscardDraft || canDeleteScenario;

  const eligibleQuestionCount = questions.filter((q) => q.eligible).length;
  const eligibleVocabCount = vocabReferences.filter((r) => r.eligible).length;
  const guardTabContent = (tab: string, content: React.ReactNode) => {
    if (tab === 'overview') return content;
    if (tabError === tab) {
      return (
        <ErrorState
          title={copy.common.errorPrefix}
          description={
            locale === 'id'
              ? 'Gagal memuat data tab aktif.'
              : 'Failed to load active tab data.'
          }
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setTabError(null);
                setTabReloadKey((key) => key + 1);
              }}
            >
              {locale === 'id' ? 'Coba lagi' : 'Retry'}
            </Button>
          }
        />
      );
    }
    if (loadState === 'ready' && !loadedTabs.has(tab)) {
      return <LoadingState label={copy.learning.loadingLabel} />;
    }
    return content;
  };
  const availabilityGrid = (
    <div className="grid divide-y divide-border md:grid-cols-3 md:divide-x md:divide-y-0">
      {ACTIVITY_ORDER.map((activityType) => {
        const cfg = configsByType[activityType].config;
        const actReadiness = readiness.activities.find(
          (a) => a.activityType === activityType,
        );
        const isAvailable = Boolean(cfg?.enabled && cfg?.published);
        const isPublishedCfg = Boolean(cfg?.published);

        return (
          <div
            key={activityType}
            className="py-4 first:pt-0 last:pb-0 md:px-5 md:py-0 md:first:pl-0 md:last:pr-0"
          >
            <Switch
              id={`avail-${activityType}`}
              label={copy.scenarioDetail.activityLabels[activityType]}
              description={
                isAvailable
                  ? copy.scenarioDetail.availabilityEnabled
                  : isPublishedCfg
                    ? copy.scenarioDetail.availabilityDisabled
                    : (actReadiness?.issues[0]?.message ??
                      (locale === 'id'
                        ? 'Terbitkan konfigurasi terlebih dahulu sebelum mengaktifkan.'
                        : 'Publish configuration before enabling.'))
              }
              checked={isAvailable}
              disabled={busy || activityDirty || !isPublishedCfg}
              onCheckedChange={(checked) =>
                void handleToggleAvailability(activityType, checked)
              }
            />
          </div>
        );
      })}
    </div>
  );
  const collapsibleAvailability = (
    <Card
      role="group"
      aria-label={copy.scenarioDetail.availabilityTitle}
      className="overflow-clip"
    >
      <CardHeader className="p-3.5 sm:px-6 sm:py-4">
        <h2>
          <button
            type="button"
            aria-expanded={availabilityOpen}
            aria-controls={availabilityContentId}
            onClick={() => setAvailabilityOpen((prev) => !prev)}
            className="group -mx-1.5 -my-1 flex min-h-11 w-[calc(100%+0.75rem)] cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-control-soft)] px-1.5 py-1 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span
              className={cn(
                headingVariants({ role: 'section' }),
                'min-w-0 flex-1 text-balance',
              )}
            >
              {copy.scenarioDetail.availabilityTitle}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:text-foreground',
                availabilityOpen && 'rotate-180',
              )}
            />
          </button>
        </h2>
      </CardHeader>

      <CardContent
        id={availabilityContentId}
        className={cn(
          !availabilityOpen && 'hidden',
          availabilityOpen && 'space-y-4 border-t border-border/60 pt-4',
        )}
      >
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {copy.scenarioDetail.availabilityDescription}
        </p>
        {availabilityGrid}
      </CardContent>
    </Card>
  );
  const inactiveNotice = (activityType: keyof typeof configsByType) => {
    const config = configsByType[activityType].config;
    if (!config?.published || config.enabled) return null;
    return (
      <Alert variant="warning" title={copy.common.publishedInactive}>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {copy.common.publishedInactiveNote}
        </p>
      </Alert>
    );
  };

  const tabItems: TabItem[] = [
    {
      id: 'overview',
      label: copy.scenarioDetail.tabs.overview,
      tone: 'secondary',
      content: (
        <div className="space-y-6">
          <SectionCard
            title={copy.scenarioDetail.availabilityTitle}
            description={copy.scenarioDetail.availabilityDescription}
          >
            {availabilityGrid}
          </SectionCard>

          <form onSubmit={handleSaveOverview} className="space-y-6">
            <SectionCard title={copy.scenarioDetail.overview.metadataTitle}>
              <div className="space-y-4">
                <FormField
                  id="sc-overview-title"
                  label={copy.scenarioDetail.overview.titleLabel}
                  required
                  requiredText={locale === 'id' ? 'Wajib diisi' : 'Required'}
                >
                  {(fieldProps) => (
                    <Input
                      {...fieldProps}
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                    />
                  )}
                </FormField>

                <FormField
                  id="sc-overview-summary"
                  label={copy.scenarioDetail.overview.summaryLabel}
                >
                  {(fieldProps) => (
                    <Textarea
                      {...fieldProps}
                      rows={2}
                      value={summary}
                      onChange={(event) => setSummary(event.target.value)}
                    />
                  )}
                </FormField>

                <FormField
                  id="sc-overview-context"
                  label={copy.scenarioDetail.overview.contextLabel}
                >
                  {(fieldProps) => (
                    <Textarea
                      {...fieldProps}
                      rows={4}
                      value={briefContext}
                      onChange={(event) => setBriefContext(event.target.value)}
                    />
                  )}
                </FormField>

                <div className="space-y-3 border-t border-border pt-5">
                  <h3 className="text-sm font-semibold text-foreground">
                    {copy.scenarioDetail.overview.objectivesTitle}
                  </h3>
                  {objectives.map((objective, idx) => (
                    <div key={objective.key} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="w-5 shrink-0 pt-3 text-right text-xs font-medium tabular-nums text-muted-foreground"
                      >
                        {idx + 1}
                      </span>
                      <Textarea
                        rows={2}
                        className="min-h-11 min-w-0 flex-1 resize-y"
                        aria-label={`${copy.scenarioDetail.overview.objectivesTitle} ${idx + 1}`}
                        value={objective.text}
                        onChange={(event) =>
                          setObjectives((prev) =>
                            prev.map((item) =>
                              item.key === objective.key
                                ? { ...item, text: event.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                      <Button
                        type="button"
                        variant="destructive-outline"
                        size="icon"
                        aria-label={`${copy.common.removeItem} ${idx + 1}`}
                        className="shrink-0"
                        onClick={() =>
                          setObjectives((prev) =>
                            prev.filter((item) => item.key !== objective.key),
                          )
                        }
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                  <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
                    <Input
                      className="min-w-0 flex-1"
                      aria-label={copy.scenarioCreate.objectivePlaceholder}
                      value={newObjective}
                      onChange={(event) => setNewObjective(event.target.value)}
                      placeholder={copy.scenarioCreate.objectivePlaceholder}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="shrink-0"
                      onClick={() => {
                        const trimmed = newObjective.trim();
                        if (!trimmed) return;
                        setObjectives((prev) => [
                          ...prev,
                          {
                            key: `sc-obj-${prev.length + 1}-${Date.now().toString(36)}`,
                            text: trimmed,
                          },
                        ]);
                        setNewObjective('');
                      }}
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      <span>{copy.scenarioCreate.addObjective}</span>
                    </Button>
                  </div>
                </div>

                <RichTextEditor
                  id="sc-overview-notes"
                  label={copy.scenarioDetail.overview.notesLabel}
                  value={materials}
                  onChange={setMaterials}
                  resolveAssetUrl={(assetId) =>
                    `/api/v1/assets/${assetId}/mock-content`
                  }
                  locale={locale}
                  surface="inline"
                />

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
            title={copy.scenarioDetail.overview.statsTitle}
            description={copy.scenarioDetail.overview.statsDescription}
          >
            <MetricGrid items={statsItems} columns={6} />
          </SectionCard>
        </div>
      ),
    },
    {
      id: 'conversation',
      label: copy.scenarioDetail.tabs.conversation,
      tone: 'lavender',
      content: (
        <div className="space-y-6">
          {collapsibleAvailability}
          {inactiveNotice('conversation')}
          {guardTabContent(
            'conversation',
            <ScenarioConversationTab
              key={`conv-${configsByType.conversation.etag ?? 'none'}`}
              unitSlug={unitSlug}
              scenarioSlug={scenarioSlug}
              configManagement={configsByType.conversation.config}
              configEtag={configsByType.conversation.etag}
              locale={locale}
              onRefresh={refreshAfterMutation}
              onSuccess={(msg) => toast.success(msg)}
              onError={(msg) => toast.error(msg)}
            />,
          )}
        </div>
      ),
    },
    {
      id: 'activity',
      label: copy.scenarioDetail.tabs.activity,
      tone: 'mint',
      badge: readiness.activities.find(
        (activity) => activity.activityType === 'activity',
      )?.ready ? (
        <Badge variant="ai-activity" size="sm">
          {`${eligibleQuestionCount}/5`}
        </Badge>
      ) : (
        <StatusBadge
          status="ineligible"
          label={`${eligibleQuestionCount}/5`}
          locale={locale}
          showIcon={false}
        />
      ),
      content: (
        <div className="space-y-6">
          {collapsibleAvailability}
          {inactiveNotice('activity')}
          {guardTabContent(
            'activity',
            <ScenarioActivityTab
              key="act"
              unitSlug={unitSlug}
              scenarioSlug={scenarioSlug}
              configManagement={configsByType.activity.config}
              configEtag={configsByType.activity.etag}
              initialQuestions={questions}
              activityReadiness={{
                state: 'ready',
                readiness:
                  readiness.activities.find(
                    (activity) => activity.activityType === 'activity',
                  ) ?? null,
              }}
              locale={locale}
              onRefresh={refreshAfterMutation}
              onSuccess={(msg) => toast.success(msg)}
              onError={(msg) => toast.error(msg)}
              onDirtyChange={setActivityDirty}
            />,
          )}
        </div>
      ),
    },
    {
      id: 'vocab',
      label: copy.scenarioDetail.tabs.vocab,
      tone: 'peach',
      badge:
        eligibleVocabCount >= 1 ? (
          <Badge variant="vocab-focus" size="sm">
            {String(eligibleVocabCount)}
          </Badge>
        ) : (
          <StatusBadge
            status="draft"
            label={String(eligibleVocabCount)}
            locale={locale}
            showIcon={false}
          />
        ),
      content: (
        <div className="space-y-6">
          {collapsibleAvailability}
          {inactiveNotice('vocab_focus')}
          {guardTabContent(
            'vocab',
            <ScenarioVocabTab
              key={`vocab-${configsByType.vocab_focus.etag ?? 'none'}`}
              unitSlug={unitSlug}
              scenarioSlug={scenarioSlug}
              configManagement={configsByType.vocab_focus.config}
              configEtag={configsByType.vocab_focus.etag}
              initialReferences={vocabReferences}
              locale={locale}
              onRefresh={refreshAfterMutation}
              onSuccess={(msg) => toast.success(msg)}
              onError={(msg) => toast.error(msg)}
            />,
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={splitSyntheticTitle(
          activeScenario?.content.title ?? scenario.slug,
        )}
        description={activeScenario?.content.summary ?? undefined}
        backLink={{
          label: unitTitle,
          href: localeHref(`/admin/learning/${unit.slug}`, locale),
        }}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          {
            label: copy.nav.learning,
            href: localeHref('/admin/learning', locale),
          },
          {
            label: unitTitle,
            href: localeHref(`/admin/learning/${unit.slug}`, locale),
          },
          {
            label: splitSyntheticTitle(
              activeScenario?.content.title ?? scenario.slug,
            ),
          },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
      />

      <ReadinessPanel
        report={readiness}
        locale={locale}
        isPublished={isPublished}
        hasDraft={hasDraft}
        actions={
          hasLifecycleActions ? (
            <div
              role="group"
              aria-label={copy.learning.columns.status}
              className="flex w-full flex-wrap items-center gap-2 sm:w-auto"
            >
              {hasDraft ? (
                <Button
                  type="button"
                  size="default"
                  className="flex-1 sm:flex-initial"
                  disabled={busy || !readiness.ready || activityDirty}
                  title={
                    activityDirty
                      ? locale === 'id'
                        ? 'Simpan atau buang perubahan bank soal sebelum menerbitkan.'
                        : 'Save or discard Question Bank edits before publishing.'
                      : undefined
                  }
                  onClick={() => setStatusConfirm('published')}
                >
                  {copy.common.publishSynthetic}
                </Button>
              ) : null}
              {isPublished ? (
                <Button
                  type="button"
                  variant="outline"
                  size="default"
                  className="flex-1 sm:flex-initial"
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
                  size="default"
                  className="flex-1 sm:flex-initial"
                  disabled={busy}
                  onClick={() => setStatusConfirm('discard')}
                >
                  {locale === 'id' ? 'Buang draf' : 'Discard draft'}
                </Button>
              ) : null}
              {canDeleteScenario ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="flex-1 sm:flex-initial"
                  disabled={busy}
                  onClick={() => setStatusConfirm('delete')}
                >
                  <Trash2 aria-hidden="true" />
                  <span>{copy.common.deleteDraft}</span>
                </Button>
              ) : null}
            </div>
          ) : undefined
        }
      />

      <Tabs
        items={tabItems}
        value={activeTab}
        onValueChange={(nextTab) => {
          if (
            activityDirty &&
            activeTab === 'activity' &&
            nextTab !== 'activity'
          ) {
            setPendingTab(nextTab);
            return;
          }
          setActiveTab(nextTab);
        }}
        ariaLabel={copy.scenarioDetail.tabsLabel}
        className="space-y-5 sm:space-y-6"
        panelClassName="min-w-0"
      />

      <ConfirmDialog
        open={pendingTab !== null}
        onOpenChange={(open) => {
          if (!open) setPendingTab(null);
        }}
        title={
          locale === 'id'
            ? 'Perubahan soal belum disimpan'
            : 'Unsaved question edits'
        }
        description={
          locale === 'id'
            ? 'Berpindah tab akan membuang perubahan soal yang belum disimpan.'
            : 'Switching tabs will discard unsaved Question Bank edits.'
        }
        variant="destructive"
        locale={locale}
        onConfirm={() => {
          const nextTab = pendingTab;
          setPendingTab(null);
          setActivityDirty(false);
          if (nextTab) setActiveTab(nextTab);
        }}
      />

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
                  ? 'Buang draf skenario?'
                  : 'Discard scenario draft?'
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
        onConfirm={() => void handleConfirmStatus()}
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
