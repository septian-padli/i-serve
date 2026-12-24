'use client';

import * as React from 'react';
import { Check, Plus, Save, Trash2, Volume2, RotateCcw } from 'lucide-react';
import {
  QUESTION_CATEGORY_QUORUM,
  type ActivityConfig,
  type Asset,
  type ConfigManagement,
  type Question,
  type QuestionAudioBatchResult,
  type QuestionAudioSummary,
  type QuestionBatchWrite,
} from '@/contracts/dto';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import type { UiLocale } from '@/lib/ui/types';
import {
  AudioPlayer,
  ConfirmDialog,
  DataTable,
  EmptyState,
  MetricGrid,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
  type StatCardProps,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { getLecturerCopy } from './copy';
import {
  activitySettingsFromConfig,
  isActivitySettingsDirty,
  validateActivitySettings,
  type ActivitySettingsErrors,
  type ActivitySettingsForm,
  type QuestionTextSetting,
} from './activity-settings';
import {
  QUESTION_CATEGORIES,
  applyQuestionBatchResult,
  categoryMaxPoints,
  computeDirtyQuestionKeys,
  computeEligibleCategoryCounts,
  resolveActivityPublishState,
  toQuestionBatchItem,
  validateNewQuestionDraft,
  type ActivityReadinessView,
  type QuestionCategory,
} from './question-bank-state';

const UNCLASSIFIED_CATEGORY = 'unclassified';

const DEFAULT_ACTIVITY_CONFIG: ActivityConfig = {
  replayLimit: null,
  showQuestionText: null,
  maxAnswerDurationMs: null,
  maxAnswerSubmissions: null,
};

async function loadQuestionAssets(questions: Question[]): Promise<{
  assets: Record<string, Asset>;
  urls: Record<string, string>;
}> {
  const assetIds = [
    ...new Set(
      questions
        .map((question) => question.audioAssetId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const entries = await Promise.all(
    assetIds.map(async (id) => {
      try {
        const res = await m02Client.getAsset(id);
        let url: string | null = null;
        if (res.data.state === 'ready') {
          try {
            url = (await m02Client.accessAsset(id)).url;
          } catch {
            url = null;
          }
        }
        return { id, asset: res.data, url };
      } catch {
        return null;
      }
    }),
  );
  const assets: Record<string, Asset> = {};
  const urls: Record<string, string> = {};
  for (const entry of entries) {
    if (!entry) continue;
    assets[entry.id] = entry.asset;
    if (entry.url) urls[entry.id] = entry.url;
  }
  return { assets, urls };
}

export function ScenarioActivityTab({
  unitSlug,
  scenarioSlug,
  configManagement,
  configEtag,
  initialQuestions,
  activityReadiness,
  locale,
  onRefresh,
  onSuccess,
  onError,
  onDirtyChange,
}: {
  unitSlug: string;
  scenarioSlug: string;
  configManagement: ConfigManagement | null;
  configEtag: string | null;
  initialQuestions: Question[];
  activityReadiness: ActivityReadinessView;
  locale: UiLocale;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const copy = getLecturerCopy(locale);
  const activeConfig: ActivityConfig =
    (configManagement?.draft?.content.activityType === 'activity'
      ? configManagement.draft.content.configuration
      : configManagement?.published?.content.activityType === 'activity'
        ? configManagement.published.content.configuration
        : null) ?? DEFAULT_ACTIVITY_CONFIG;
  const activeConfigKey = JSON.stringify(activeConfig);

  const [settings, setSettings] = React.useState<ActivitySettingsForm>(() =>
    activitySettingsFromConfig(activeConfig),
  );
  const [settingsBaseline, setSettingsBaseline] =
    React.useState<ActivityConfig>(activeConfig);
  const [settingsErrors, setSettingsErrors] =
    React.useState<ActivitySettingsErrors>({});
  const settingsBaselineRef = React.useRef<ActivityConfig>(activeConfig);

  const [questions, setQuestions] =
    React.useState<Question[]>(initialQuestions);
  const [baseline, setBaseline] = React.useState<Question[]>(initialQuestions);
  const [syncedInitial, setSyncedInitial] = React.useState(initialQuestions);
  const [assetMap, setAssetMap] = React.useState<Record<string, Asset>>({});
  const [audioUrls, setAudioUrls] = React.useState<Record<string, string>>({});
  const [summary, setSummary] = React.useState<QuestionAudioSummary | null>(
    null,
  );
  const [newText, setNewText] = React.useState('');
  const [newQuestionType, setNewQuestionType] =
    React.useState<QuestionCategory | null>(null);
  const [newSourceKey, setNewSourceKey] = React.useState('');
  const [newReferenceAnswer, setNewReferenceAnswer] = React.useState('');
  const [newExpectedPoints, setNewExpectedPoints] = React.useState('');
  const [newEligible, setNewEligible] = React.useState(true);
  const [newError, setNewError] = React.useState<string | null>(null);
  const [newCategoryError, setNewCategoryError] = React.useState<string | null>(
    null,
  );
  const [busyAction, setBusyAction] = React.useState<
    | 'add'
    | 'save'
    | 'settings'
    | 'delete'
    | 'generate-all'
    | 'approve-all'
    | 'row'
    | null
  >(null);
  const [approveConfirmOpen, setApproveConfirmOpen] = React.useState(false);
  const [busyQuestionKey, setBusyQuestionKey] = React.useState<string | null>(
    null,
  );
  const [regenerateConfirmQuestionKey, setRegenerateConfirmQuestionKey] =
    React.useState<string | null>(null);
  const busy = busyAction !== null;

  const dirtyKeys = React.useMemo(
    () => computeDirtyQuestionKeys(baseline, questions),
    [baseline, questions],
  );
  const hasDirty = dirtyKeys.size > 0;
  const settingsDirty = isActivitySettingsDirty(settings, settingsBaseline);
  const hasUnsavedChanges = hasDirty || settingsDirty;

  React.useEffect(() => {
    const previous = settingsBaselineRef.current;
    if (JSON.stringify(previous) === activeConfigKey) return;
    setSettings((current) =>
      isActivitySettingsDirty(current, previous)
        ? current
        : activitySettingsFromConfig(activeConfig),
    );
    settingsBaselineRef.current = activeConfig;
    setSettingsBaseline(activeConfig);
    setSettingsErrors({});
  }, [activeConfigKey, activeConfig]);

  if (syncedInitial !== initialQuestions) {
    setSyncedInitial(initialQuestions);
    if (dirtyKeys.size === 0) {
      setBaseline(initialQuestions);
      setQuestions(initialQuestions);
    }
  }

  React.useEffect(() => {
    onDirtyChange?.(hasUnsavedChanges);
  }, [hasUnsavedChanges, onDirtyChange]);

  React.useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [hasUnsavedChanges]);

  const unsavedNotifiedRef = React.useRef(false);

  React.useEffect(() => {
    if (hasUnsavedChanges && !unsavedNotifiedRef.current) {
      toast.warning(
        hasDirty
          ? copy.scenarioDetail.activity.unsavedNotice
          : copy.scenarioDetail.activity.settingsUnsavedNotice,
      );
    }
    unsavedNotifiedRef.current = hasUnsavedChanges;
  }, [
    hasUnsavedChanges,
    hasDirty,
    copy.scenarioDetail.activity.unsavedNotice,
    copy.scenarioDetail.activity.settingsUnsavedNotice,
  ]);

  React.useEffect(() => {
    let cancelled = false;
    void loadQuestionAssets(initialQuestions).then((result) => {
      if (cancelled) return;
      setAssetMap(result.assets);
      setAudioUrls(result.urls);
    });
    return () => {
      cancelled = true;
    };
  }, [initialQuestions]);

  React.useEffect(() => {
    let cancelled = false;
    void m02Client
      .getQuestionAudioSummary(unitSlug, scenarioSlug)
      .then((res) => {
        if (!cancelled) setSummary(res.data);
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, [configEtag, scenarioSlug, unitSlug]);

  const eligibleByCategory = React.useMemo(
    () => computeEligibleCategoryCounts(questions),
    [questions],
  );
  const hasCategorizedQuestions =
    activityReadiness.readiness?.questionBankMode === 'categorized' ||
    questions.some(
      (question) => question.eligible && question.questionType !== null,
    );
  const categoryCompositionReady =
    eligibleByCategory.unclassified === 0 &&
    QUESTION_CATEGORIES.every(
      (category) =>
        eligibleByCategory.counts[category] >=
        QUESTION_CATEGORY_QUORUM[category],
    );
  const canOperate = Boolean(configManagement && configEtag);
  const audioOpsLocked = hasUnsavedChanges || busy || !canOperate;
  const publishState = resolveActivityPublishState({
    view: activityReadiness,
    hasDirty: hasUnsavedChanges,
    busy,
    hasDraft: Boolean(configManagement?.draft && configEtag),
  });
  const publishBlockedMessage =
    publishState.reason === 'loading'
      ? copy.scenarioDetail.activity.activityReadinessLoading
      : publishState.reason === 'unverified'
        ? copy.scenarioDetail.activity.activityReadinessError
        : publishState.reason === 'unsaved'
          ? copy.scenarioDetail.activity.unsavedNotice
          : publishState.reason === 'not_ready'
            ? copy.scenarioDetail.activity.activityReadinessBlocked
            : undefined;
  const activityIssues = activityReadiness.readiness?.issues ?? [];
  const issueLabel = (issueCode: string, fallback: string) =>
    copy.scenarioDetail.activity.activityIssueLabels[issueCode] ?? fallback;

  const ensureConfigEtag = async (): Promise<string> => {
    if (configManagement && configEtag) return configEtag;
    const created = await m02Client.putActivityConfig(
      unitSlug,
      scenarioSlug,
      'activity',
      { kind: 'create' },
      {
        activityType: 'activity',
        configuration: DEFAULT_ACTIVITY_CONFIG,
      },
    );
    return created.etag ?? '';
  };

  const reportError = (err: unknown) => {
    onError(
      err instanceof Error
        ? `${copy.common.errorPrefix}: ${err.message}`
        : copy.common.errorPrefix,
    );
  };

  const describeBatch = (result: QuestionAudioBatchResult) => {
    const generated = result.results.filter(
      (item) => item.status === 'generated',
    ).length;
    const approved = result.results.filter(
      (item) => item.status === 'approved',
    ).length;
    const skipped = result.results.filter(
      (item) => item.status === 'skipped',
    ).length;
    const failed = result.results.filter(
      (item) => item.status === 'failed',
    ).length;
    return locale === 'id'
      ? `Dibuat: ${generated}. Disetujui: ${approved}. Dilewati: ${skipped}. Gagal: ${failed}.`
      : `Generated: ${generated}. Approved: ${approved}. Skipped: ${skipped}. Failed: ${failed}.`;
  };

  const blockQuestionBankMutation = (): boolean => {
    if (!settingsDirty) return false;
    onError(copy.scenarioDetail.activity.settingsUnsavedNotice);
    return true;
  };

  const handleAddQuestion = async () => {
    if (blockQuestionBankMutation()) return;
    const trimmed = newText.trim();
    const draftError = validateNewQuestionDraft({
      questionText: trimmed,
      questionType: newQuestionType,
    });
    if (draftError) {
      if (draftError === 'missing_category') {
        setNewCategoryError(
          copy.scenarioDetail.activity.categoryRequiredForNew,
        );
        setNewError(null);
      } else {
        setNewError(copy.scenarioDetail.activity.questionTextRequired);
      }
      return;
    }
    if (!newQuestionType) return;
    setNewError(null);
    setNewCategoryError(null);
    setBusyAction('add');
    try {
      const etag = await ensureConfigEtag();
      const nextPosition =
        questions.reduce((max, q) => Math.max(max, q.position), 0) + 1;
      const points = newExpectedPoints
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

      await m02Client.createQuestion(unitSlug, scenarioSlug, etag, {
        questionText: trimmed,
        questionType: newQuestionType,
        sourceKey: newSourceKey.trim() || null,
        referenceAnswer: newReferenceAnswer.trim() || null,
        expectedPoints: points,
        eligible: newEligible,
        position: nextPosition,
        audioAssetId: null,
      });

      setNewText('');
      setNewQuestionType(null);
      setNewCategoryError(null);
      setNewSourceKey('');
      setNewReferenceAnswer('');
      setNewExpectedPoints('');
      setNewEligible(true);
      await onRefresh();
      onSuccess(copy.common.savedFeedback);
    } catch (err) {
      reportError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const questionsDirtyGuard = (): boolean => {
    if (!hasDirty) return false;
    onError(copy.scenarioDetail.activity.questionsUnsavedNotice);
    return true;
  };

  const handleSaveSettings = async () => {
    if (questionsDirtyGuard()) return;
    const validated = validateActivitySettings(settings);
    if (!validated.ok) {
      setSettingsErrors(validated.errors);
      return;
    }
    setSettingsErrors({});
    setBusyAction('settings');
    try {
      const precondition =
        configManagement && configEtag
          ? ({ kind: 'update', etag: configEtag } as const)
          : ({ kind: 'create' } as const);
      await m02Client.putActivityConfig(
        unitSlug,
        scenarioSlug,
        'activity',
        precondition,
        { activityType: 'activity', configuration: validated.config },
      );
      await onRefresh();
      onSuccess(copy.common.savedFeedback);
    } catch (err) {
      if (err instanceof ApiProblemError && err.code === 'STALE_VERSION') {
        await onRefresh();
        onError(copy.scenarioDetail.activity.settingsStaleConflict);
      } else {
        reportError(err);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveDraft = async () => {
    if (!configEtag || !hasDirty || blockQuestionBankMutation()) return;
    const changed = questions.filter((question) =>
      dirtyKeys.has(question.questionKey),
    );
    const body: QuestionBatchWrite = {
      updates: changed.map(toQuestionBatchItem),
    };
    setBusyAction('save');
    try {
      const res = await m02Client.saveQuestionBatch(
        unitSlug,
        scenarioSlug,
        configEtag,
        body,
      );
      const applied = applyQuestionBatchResult(
        baseline,
        questions,
        res.data.items,
      );
      setBaseline(applied.baseline);
      setQuestions(applied.questions);
      await onRefresh();
      onSuccess(copy.common.savedFeedback);
    } catch (err) {
      reportError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDiscardChanges = async () => {
    setBaseline(initialQuestions);
    setQuestions(initialQuestions);
    const nextSettings = activitySettingsFromConfig(activeConfig);
    settingsBaselineRef.current = activeConfig;
    setSettingsBaseline(activeConfig);
    setSettings(nextSettings);
    setSettingsErrors({});
    await onRefresh();
  };

  const handleDeleteQuestion = async (questionKey: string) => {
    if (!configEtag || blockQuestionBankMutation()) return;
    setBusyAction('delete');
    try {
      await m02Client.deleteQuestion(
        unitSlug,
        scenarioSlug,
        questionKey,
        configEtag,
      );
      await onRefresh();
      onSuccess(copy.common.deletedFeedback);
    } catch (err) {
      reportError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateQuestionAudio = async (questionKey: string) => {
    if (!configEtag || blockQuestionBankMutation()) return;
    setBusyAction('row');
    setBusyQuestionKey(questionKey);
    try {
      await m02Client.generateQuestionAudio(
        unitSlug,
        scenarioSlug,
        questionKey,
        configEtag,
      );
      await onRefresh();
      onSuccess(
        locale === 'id'
          ? 'Audio TTS baru dibuat. Tinjau sebelum menerbitkan.'
          : 'New TTS audio generated. Review to approve before publishing.',
      );
    } catch (err) {
      reportError(err);
    } finally {
      setBusyQuestionKey(null);
      setBusyAction(null);
    }
  };

  const handleReviewAudio = async (assetId: string) => {
    if (blockQuestionBankMutation()) return;
    setBusyAction('row');
    try {
      const latest = await m02Client.getAsset(assetId);
      if (latest.etag) {
        await m02Client.reviewAsset(assetId, latest.etag);
      }
      await onRefresh();
      onSuccess(
        locale === 'id'
          ? 'Audio disetujui untuk publikasi.'
          : 'Audio approved for publication.',
      );
    } catch (err) {
      reportError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGenerateAll = async () => {
    if (process.env.NODE_ENV !== 'development' || !configEtag || audioOpsLocked)
      return;
    setBusyAction('generate-all');
    const loadingToastId = toast.loading(
      locale === 'id'
        ? 'Membuat audio sementara yang belum tersedia...'
        : 'Generating missing placeholder audio...',
    );
    try {
      const res = await m02Client.generateMissingQuestionAudio(
        unitSlug,
        scenarioSlug,
        configEtag,
      );
      setSummary(res.data.summary);
      const message = describeBatch(res.data);
      await onRefresh();
      toast.dismiss(loadingToastId);
      onSuccess(message);
    } catch (err) {
      toast.dismiss(loadingToastId);
      reportError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleApproveAll = async () => {
    setApproveConfirmOpen(false);
    if (!configEtag || blockQuestionBankMutation()) return;
    const candidates = summary?.awaitingApproval ?? 0;
    setBusyAction('approve-all');
    const loadingToastId = toast.loading(
      locale === 'id'
        ? `Menyetujui ${candidates} audio...`
        : `Approving ${candidates} audio asset(s)...`,
    );
    try {
      const res = await m02Client.approveQuestionBankAudio(
        unitSlug,
        scenarioSlug,
        configEtag,
      );
      setSummary(res.data.summary);
      const message = describeBatch(res.data);
      await onRefresh();
      toast.dismiss(loadingToastId);
      onSuccess(message);
    } catch (err) {
      toast.dismiss(loadingToastId);
      reportError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handlePublishActivity = async () => {
    if (!configEtag || hasUnsavedChanges) return;
    setBusyAction('row');
    try {
      await m02Client.publishActivityConfig(
        unitSlug,
        scenarioSlug,
        'activity',
        configEtag,
      );
      await onRefresh();
      onSuccess(copy.common.statusUpdatedFeedback);
    } catch (err) {
      reportError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const summaryValue = (value: number | undefined) =>
    summary ? String(value ?? 0) : '—';
  const [questionSearch, setQuestionSearch] = React.useState('');
  const [questionCategoryFilter, setQuestionCategoryFilter] =
    React.useState<string>('all');

  const questionAudioInfo = (item: Question) => {
    const asset = item.audioAssetId ? assetMap[item.audioAssetId] : undefined;
    const hasAudio = Boolean(item.audioAssetId);
    const awaitingApproval = Boolean(
      hasAudio && asset?.state === 'ready' && !asset.reviewedAt,
    );
    const approved = Boolean(asset?.reviewedAt);
    const audioLabel = !hasAudio
      ? copy.scenarioDetail.activity.audioStatuses.not_generated
      : approved
        ? copy.scenarioDetail.activity.approvedCountLabel
        : asset?.state === 'ready'
          ? copy.scenarioDetail.activity.awaitingApprovalCountLabel
          : asset
            ? copy.scenarioDetail.activity.audioStatuses[
                asset.state === 'failed' ? 'failed' : 'pending'
              ]
            : copy.scenarioDetail.activity.loadingAudioStatus;
    const audioStatus: 'ready' | 'pending' | 'unavailable' = approved
      ? 'ready'
      : hasAudio
        ? awaitingApproval
          ? 'pending'
          : 'unavailable'
        : 'unavailable';
    const audioUrl = item.audioAssetId
      ? audioUrls[item.audioAssetId]
      : undefined;
    return {
      asset,
      hasAudio,
      awaitingApproval,
      approved,
      audioLabel,
      audioStatus,
      audioUrl,
    };
  };

  const renderQuestionEditor = (item: Question) => {
    const audio = questionAudioInfo(item);
    return (
      <div className="space-y-3">
        {audio.audioUrl ? (
          <AudioPlayer
            src={audio.audioUrl}
            type="compact"
            preload="none"
            locale={locale}
            label={item.questionText}
            playbackScope="lecturer-question-bank"
            className="max-w-sm"
          />
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            id={`q-category-${item.questionKey}`}
            label={copy.scenarioDetail.activity.categoryLabel}
          >
            {(fieldProps) => (
              <Select
                value={item.questionType ?? UNCLASSIFIED_CATEGORY}
                onValueChange={(value: string) => {
                  const nextType =
                    value === UNCLASSIFIED_CATEGORY
                      ? null
                      : (value as QuestionCategory);
                  setQuestions((prev) =>
                    prev.map((q) =>
                      q.questionKey === item.questionKey
                        ? {
                            ...q,
                            questionType: nextType,
                            maxPoints: categoryMaxPoints(nextType),
                          }
                        : q,
                    ),
                  );
                }}
              >
                <SelectTrigger
                  id={fieldProps.id}
                  aria-describedby={fieldProps['aria-describedby']}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value={UNCLASSIFIED_CATEGORY}>
                      {copy.scenarioDetail.activity.unclassifiedCategoryLabel}
                    </SelectItem>
                    {QUESTION_CATEGORIES.map((category) => (
                      <SelectItem key={category} value={category}>
                        {copy.scenarioDetail.activity.categoryLabels[category]}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </FormField>
          <FormField
            id={`q-source-key-${item.questionKey}`}
            label={copy.scenarioDetail.activity.sourceKeyLabel}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                value={item.sourceKey ?? ''}
                onChange={(event) =>
                  setQuestions((prev) =>
                    prev.map((q) =>
                      q.questionKey === item.questionKey
                        ? {
                            ...q,
                            sourceKey: event.target.value || null,
                          }
                        : q,
                    ),
                  )
                }
                placeholder={copy.scenarioDetail.activity.sourceKeyPlaceholder}
              />
            )}
          </FormField>
        </div>
        <FormField
          id={`q-text-${item.questionKey}`}
          label={copy.scenarioDetail.activity.questionTextLabel}
        >
          {(fieldProps) => (
            <Input
              {...fieldProps}
              value={item.questionText}
              onChange={(event) =>
                setQuestions((prev) =>
                  prev.map((q) =>
                    q.questionKey === item.questionKey
                      ? { ...q, questionText: event.target.value }
                      : q,
                  ),
                )
              }
            />
          )}
        </FormField>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            id={`q-ref-${item.questionKey}`}
            label={copy.scenarioDetail.activity.referenceAnswerLabel}
          >
            {(fieldProps) => (
              <Textarea
                {...fieldProps}
                rows={2}
                value={item.referenceAnswer ?? ''}
                onChange={(event) =>
                  setQuestions((prev) =>
                    prev.map((q) =>
                      q.questionKey === item.questionKey
                        ? {
                            ...q,
                            referenceAnswer: event.target.value || null,
                          }
                        : q,
                    ),
                  )
                }
              />
            )}
          </FormField>
          <FormField
            id={`q-pts-${item.questionKey}`}
            label={copy.scenarioDetail.activity.expectedPointsLabel}
          >
            {(fieldProps) => (
              <Textarea
                {...fieldProps}
                rows={2}
                value={item.expectedPoints.join('\n')}
                onChange={(event) =>
                  setQuestions((prev) =>
                    prev.map((q) =>
                      q.questionKey === item.questionKey
                        ? {
                            ...q,
                            expectedPoints: event.target.value
                              .split('\n')
                              .map((line) => line.trim())
                              .filter((line) => line.length > 0),
                          }
                        : q,
                    ),
                  )
                }
              />
            )}
          </FormField>
        </div>
        <div className="border-t border-border pt-3">
          <Checkbox
            label={copy.scenarioDetail.activity.eligibleCheckboxLabel}
            checked={item.eligible}
            onChange={(event) =>
              setQuestions((prev) =>
                prev.map((q) =>
                  q.questionKey === item.questionKey
                    ? { ...q, eligible: event.target.checked }
                    : q,
                ),
              )
            }
          />
        </div>
      </div>
    );
  };

  const questionColumns: DataTableColumn<Question>[] = [
    {
      id: 'position',
      header: locale === 'id' ? 'Posisi' : 'Position',
      enableSorting: true,
      sortValue: (item) => item.position,
      cell: (item) => (
        <span className="text-xs font-medium tabular-nums text-muted-foreground">
          #{questions.findIndex((q) => q.questionKey === item.questionKey) + 1}{' '}
          (pos {item.position})
        </span>
      ),
    },
    {
      id: 'question',
      header: copy.scenarioDetail.activity.questionTextLabel,
      isRowHeader: true,
      enableSorting: true,
      sortValue: (item) => item.questionText,
      filterValue: (item) =>
        `${item.questionText} ${item.sourceKey ?? ''} ${item.referenceAnswer ?? ''}`,
      cell: (item) => (
        <div className="min-w-0 space-y-1">
          <p className="line-clamp-2 font-medium text-foreground">
            {item.questionText}
          </p>
          <StatusBadge
            status={item.eligible ? 'eligible' : 'ineligible'}
            locale={locale}
          />
        </div>
      ),
    },
    {
      id: 'category',
      header: copy.scenarioDetail.activity.categoryLabel,
      enableSorting: true,
      sortValue: (item) =>
        item.questionType
          ? copy.scenarioDetail.activity.categoryLabels[item.questionType]
          : copy.scenarioDetail.activity.unclassifiedCategoryLabel,
      filterValue: (item) =>
        item.questionType
          ? copy.scenarioDetail.activity.categoryLabels[item.questionType]
          : copy.scenarioDetail.activity.unclassifiedCategoryLabel,
      cell: (item) => (
        <span className="text-xs text-muted-foreground">
          {item.questionType
            ? copy.scenarioDetail.activity.categoryLabels[item.questionType]
            : copy.scenarioDetail.activity.unclassifiedCategoryLabel}
          {item.maxPoints
            ? ` · ${item.maxPoints} ${copy.scenarioDetail.activity.maxPointsUnit}`
            : ''}
        </span>
      ),
    },
    {
      id: 'audio',
      header: locale === 'id' ? 'Status audio' : 'Audio state',
      cell: (item) => {
        const audio = questionAudioInfo(item);
        return (
          <StatusBadge
            status={audio.audioStatus}
            label={audio.audioLabel}
            locale={locale}
          />
        );
      },
    },
    {
      id: 'review',
      header: locale === 'id' ? 'Status tinjauan' : 'Review state',
      cell: (item) => {
        const audio = questionAudioInfo(item);
        if (audio.approved) {
          return (
            <StatusBadge
              status="ready"
              label={copy.scenarioDetail.activity.approvedCountLabel}
              locale={locale}
            />
          );
        }
        if (audio.awaitingApproval) {
          return (
            <StatusBadge
              status="pending"
              label={copy.scenarioDetail.activity.awaitingApprovalCountLabel}
              locale={locale}
            />
          );
        }
        return <span className="text-xs text-muted-foreground">—</span>;
      },
    },
    {
      id: 'draft',
      header: copy.scenarioDetail.activity.unsavedLabel,
      cell: (item) =>
        dirtyKeys.has(item.questionKey) ? (
          <StatusBadge
            status="draft"
            label={copy.scenarioDetail.activity.unsavedLabel}
            locale={locale}
          />
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      id: 'action',
      header: copy.scenarioDetail.activity.generateAudio,
      align: 'right',
      hideable: false,
      cell: (item) => {
        const audio = questionAudioInfo(item);
        return (
          <div className="flex flex-wrap justify-end gap-2">
            {audio.hasAudio ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={audioOpsLocked}
                loading={busyQuestionKey === item.questionKey}
                loadingLabel={copy.scenarioDetail.activity.regenerateAudio}
                onClick={() => {
                  if (audio.approved) {
                    setRegenerateConfirmQuestionKey(item.questionKey);
                    return;
                  }
                  void handleGenerateQuestionAudio(item.questionKey);
                }}
              >
                <Volume2 className="size-4" aria-hidden="true" />
                <span>{copy.scenarioDetail.activity.regenerateAudio}</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={audioOpsLocked}
                loading={busyQuestionKey === item.questionKey}
                loadingLabel={copy.scenarioDetail.activity.generateAudio}
                onClick={() =>
                  void handleGenerateQuestionAudio(item.questionKey)
                }
              >
                <Volume2 className="size-4" aria-hidden="true" />
                <span>{copy.scenarioDetail.activity.generateAudio}</span>
              </Button>
            )}
            {audio.awaitingApproval ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={audioOpsLocked}
                onClick={() => void handleReviewAudio(item.audioAssetId!)}
              >
                <Check className="size-4" aria-hidden="true" />
                <span>{copy.scenarioDetail.activity.approveAudio}</span>
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || hasDirty}
              title={
                hasDirty
                  ? copy.scenarioDetail.activity.unsavedNotice
                  : undefined
              }
              onClick={() => void handleDeleteQuestion(item.questionKey)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              <span>{copy.common.removeItem}</span>
            </Button>
          </div>
        );
      },
    },
  ];

  const filteredQuestionRows =
    questionCategoryFilter === 'all'
      ? questions
      : questions.filter(
          (item) =>
            (item.questionType ?? UNCLASSIFIED_CATEGORY) ===
            questionCategoryFilter,
        );

  const audioStatsItems: StatCardProps[] = [
    {
      label: copy.scenarioDetail.activity.totalQuestionsLabel,
      value: summaryValue(summary?.total),
      tone: 'conversation',
      className: 'col-span-2 sm:col-span-4 lg:col-span-1',
    },
    {
      label: copy.scenarioDetail.activity.notGeneratedCountLabel,
      value: summaryValue(summary?.notGenerated),
      tone: (summary?.notGenerated ?? 0) > 0 ? 'warning' : 'default',
    },
    {
      label: copy.scenarioDetail.activity.awaitingApprovalCountLabel,
      value: summaryValue(summary?.awaitingApproval),
      tone: (summary?.awaitingApproval ?? 0) > 0 ? 'vocab-focus' : 'default',
    },
    {
      label: copy.scenarioDetail.activity.approvedCountLabel,
      value: summaryValue(summary?.approved),
      tone: (summary?.approved ?? 0) > 0 ? 'ai-activity' : 'default',
    },
    {
      label: copy.scenarioDetail.activity.unprocessedCountLabel,
      value: summaryValue(summary?.unprocessed),
      tone: (summary?.unprocessed ?? 0) > 0 ? 'warning' : 'default',
    },
  ];

  const categoryQuorumItems: StatCardProps[] = (
    [
      {
        key: 'case_study',
        label: copy.scenarioDetail.activity.categoryLabels.case_study,
      },
      {
        key: 'true_false',
        label: copy.scenarioDetail.activity.categoryLabels.true_false,
      },
      {
        key: 'sentence_completion',
        label: copy.scenarioDetail.activity.categoryLabels.sentence_completion,
      },
      {
        key: 'short_answer',
        label: copy.scenarioDetail.activity.categoryLabels.short_answer,
      },
    ] as const
  ).map(({ key, label }) => {
    const count = eligibleByCategory.counts[key];
    const required = QUESTION_CATEGORY_QUORUM[key];
    const met = count >= required;
    return {
      label,
      value: count,
      tone: met ? 'ai-activity' : 'vocab-focus',
      icon: met ? (
        <Check className="size-4 text-success" aria-hidden="true" />
      ) : undefined,
      helperText:
        locale === 'id' ? `Min. ${required} soal` : `Min. ${required} required`,
    };
  });

  return (
    <div className="space-y-6">
      <SectionCard
        title={copy.scenarioDetail.activity.readinessSummary}
        description={copy.scenarioDetail.activity.minimumRequiredNote}
        badge={
          <StatusBadge
            status={
              activityReadiness.state === 'loading'
                ? 'pending'
                : activityReadiness.readiness?.ready
                  ? 'ready'
                  : 'ineligible'
            }
            label={
              activityReadiness.state === 'loading'
                ? copy.scenarioDetail.activity.activityReadinessLoadingLabel
                : activityReadiness.readiness?.ready
                  ? copy.scenarioDetail.activity.activityReadinessReadyLabel
                  : copy.scenarioDetail.activity.activityReadinessBlockedLabel
            }
            locale={locale}
          />
        }
        actions={
          configManagement?.draft && configEtag ? (
            <Button
              type="button"
              size="sm"
              disabled={!publishState.canPublish}
              title={publishBlockedMessage}
              onClick={() => void handlePublishActivity()}
            >
              {copy.common.publishSynthetic}
            </Button>
          ) : null
        }
      >
        <div className="space-y-5">
          {activityReadiness.state === 'loading' ? (
            <Alert variant="info">
              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.scenarioDetail.activity.activityReadinessLoading}
              </p>
            </Alert>
          ) : activityReadiness.state === 'error' ||
            !activityReadiness.readiness ? (
            <Alert variant="destructive">
              <p className="text-xs leading-relaxed">
                {copy.scenarioDetail.activity.activityReadinessError}
              </p>
            </Alert>
          ) : activityIssues.length > 0 ? (
            <Alert
              variant="warning"
              title={copy.scenarioDetail.activity.activityReadinessBlocked}
            >
              <ul
                className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground"
                aria-label={copy.common.readinessTitle}
              >
                {activityIssues.map((issue) => (
                  <li key={`${issue.code}:${issue.path}`}>
                    {issueLabel(issue.code, issue.message)}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : (
            <Alert variant="success" title={copy.common.readinessReady}>
              {activityReadiness.readiness.questionBankMode === 'categorized' &&
              categoryCompositionReady ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.scenarioDetail.activity.categoryInventoryCompleteNotice}
                </p>
              ) : null}
            </Alert>
          )}

          <div className="space-y-3 border-t border-border pt-5">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground">
                {copy.scenarioDetail.activity.audioCountsLabel}
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.scenarioDetail.activity.audioPreviewNotice}
              </p>
            </div>
            <MetricGrid
              columns={5}
              ariaLabel={copy.scenarioDetail.activity.audioCountsLabel}
              items={audioStatsItems}
            />
            {!summary ? (
              <p className="text-xs text-muted-foreground" role="status">
                {copy.scenarioDetail.activity.loadingAudioStatus}
              </p>
            ) : null}
          </div>

          <div className="space-y-3 border-t border-border pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                {copy.scenarioDetail.activity.categoryCountsLabel}
              </h3>
              {hasCategorizedQuestions ? (
                <StatusBadge
                  status={categoryCompositionReady ? 'ready' : 'pending'}
                  label={
                    categoryCompositionReady
                      ? copy.scenarioDetail.activity.categoryReadyLabel
                      : copy.scenarioDetail.activity.categoryIncompleteLabel
                  }
                  locale={locale}
                />
              ) : null}
            </div>

            <MetricGrid
              columns={4}
              className="grid-cols-2 lg:grid-cols-4"
              ariaLabel={copy.scenarioDetail.activity.categoryCountsLabel}
              items={categoryQuorumItems}
            />

            {eligibleByCategory.unclassified > 0 ? (
              <Alert
                variant="warning"
                title={`${copy.scenarioDetail.activity.unclassifiedCategoryLabel}: ${eligibleByCategory.unclassified}`}
              >
                {!hasCategorizedQuestions ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {copy.scenarioDetail.activity.legacyCategoryHint}
                  </p>
                ) : null}
              </Alert>
            ) : !hasCategorizedQuestions ? (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.scenarioDetail.activity.legacyCategoryHint}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
                {copy.scenarioDetail.activity.categoryRequiredNote}
              </p>
              {eligibleByCategory.unclassified === 0 ? (
                <Badge variant="neutral" size="sm" className="shrink-0">
                  {`${copy.scenarioDetail.activity.unclassifiedCategoryLabel}: 0`}
                </Badge>
              ) : null}
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title={copy.scenarioDetail.activity.addQuestionTitle}>
        <div className="space-y-4">
          <FormField
            id="act-new-question"
            label={copy.scenarioDetail.activity.questionTextLabel}
            required
            requiredText={locale === 'id' ? 'Wajib diisi' : 'Required'}
            error={newError}
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                value={newText}
                onChange={(event) => {
                  setNewText(event.target.value);
                  setNewError(null);
                }}
                placeholder={
                  copy.scenarioDetail.activity.questionTextPlaceholder
                }
              />
            )}
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="act-new-category"
              label={copy.scenarioDetail.activity.categoryLabel}
              required
              requiredText={locale === 'id' ? 'Wajib diisi' : 'Required'}
              error={newCategoryError}
            >
              {(fieldProps) => (
                <Select
                  value={newQuestionType ?? ''}
                  onValueChange={(value: string) => {
                    setNewQuestionType(value as QuestionCategory);
                    setNewCategoryError(null);
                  }}
                >
                  <SelectTrigger
                    id={fieldProps.id}
                    aria-describedby={fieldProps['aria-describedby']}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {QUESTION_CATEGORIES.map((category) => (
                        <SelectItem key={category} value={category}>
                          {
                            copy.scenarioDetail.activity.categoryLabels[
                              category
                            ]
                          }
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            </FormField>

            <FormField
              id="act-new-source-key"
              label={copy.scenarioDetail.activity.sourceKeyLabel}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  value={newSourceKey}
                  onChange={(event) => setNewSourceKey(event.target.value)}
                  placeholder={
                    copy.scenarioDetail.activity.sourceKeyPlaceholder
                  }
                />
              )}
            </FormField>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            {copy.scenarioDetail.activity.sourceKeyHint}
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="act-new-ref-answer"
              label={copy.scenarioDetail.activity.referenceAnswerLabel}
            >
              {(fieldProps) => (
                <Textarea
                  {...fieldProps}
                  rows={3}
                  value={newReferenceAnswer}
                  onChange={(event) =>
                    setNewReferenceAnswer(event.target.value)
                  }
                  placeholder={
                    copy.scenarioDetail.activity.referenceAnswerPlaceholder
                  }
                />
              )}
            </FormField>

            <FormField
              id="act-new-points"
              label={copy.scenarioDetail.activity.expectedPointsLabel}
            >
              {(fieldProps) => (
                <Textarea
                  {...fieldProps}
                  rows={3}
                  value={newExpectedPoints}
                  onChange={(event) => setNewExpectedPoints(event.target.value)}
                  placeholder={
                    copy.scenarioDetail.activity.expectedPointsPlaceholder
                  }
                />
              )}
            </FormField>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Checkbox
              label={copy.scenarioDetail.activity.eligibleCheckboxLabel}
              checked={newEligible}
              disabled={busy || hasDirty || settingsDirty}
              onChange={(event) => setNewEligible(event.target.checked)}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={busy || hasDirty || settingsDirty}
              className="w-full sm:w-auto"
              title={
                hasDirty
                  ? copy.scenarioDetail.activity.unsavedNotice
                  : settingsDirty
                    ? copy.scenarioDetail.activity.settingsUnsavedNotice
                    : undefined
              }
              onClick={() => void handleAddQuestion()}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>{copy.scenarioDetail.activity.addQuestionAction}</span>
            </Button>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title={copy.scenarioDetail.activity.title}
        description={copy.scenarioDetail.activity.description}
        actions={
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              type="button"
              size="sm"
              disabled={!hasDirty || busy || !canOperate || settingsDirty}
              title={
                settingsDirty
                  ? copy.scenarioDetail.activity.settingsUnsavedNotice
                  : undefined
              }
              onClick={() => void handleSaveDraft()}
            >
              <Save className="size-4" aria-hidden="true" />
              <span>
                {copy.common.saveDraft}
                {hasDirty ? ` (${dirtyKeys.size})` : ''}
              </span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                process.env.NODE_ENV !== 'development' ||
                audioOpsLocked ||
                !summary ||
                summary.notGenerated === 0
              }
              title={
                process.env.NODE_ENV !== 'development'
                  ? copy.scenarioDetail.activity.generateAllDisabledNotice
                  : hasUnsavedChanges
                    ? copy.scenarioDetail.activity.unsavedNotice
                    : copy.scenarioDetail.activity.generateAllMockNotice
              }
              loading={busyAction === 'generate-all'}
              loadingLabel={copy.scenarioDetail.activity.generateAllTts}
              onClick={() => void handleGenerateAll()}
            >
              <Volume2 className="size-4" aria-hidden="true" />
              <span>{copy.scenarioDetail.activity.generateAllTts}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                audioOpsLocked ||
                !summary ||
                summary.awaitingApproval === 0 ||
                busyAction === 'approve-all'
              }
              loading={busyAction === 'approve-all'}
              loadingLabel={copy.scenarioDetail.activity.approveAllAudio}
              onClick={() => setApproveConfirmOpen(true)}
            >
              <Check className="size-4" aria-hidden="true" />
              <span>{copy.scenarioDetail.activity.approveAllAudio}</span>
            </Button>
          </div>
        }
      >
        {hasUnsavedChanges ? (
          <div className="mb-4 flex flex-col gap-2 rounded-[var(--radius-control-soft)] border border-border bg-muted px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {hasDirty
                ? copy.scenarioDetail.activity.unsavedNotice
                : copy.scenarioDetail.activity.settingsUnsavedNotice}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={handleDiscardChanges}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>{copy.scenarioDetail.activity.discardChangesAction}</span>
            </Button>
          </div>
        ) : null}

        <DataTable
          columns={questionColumns}
          rows={filteredQuestionRows}
          getRowKey={(item) => item.questionKey}
          caption={copy.scenarioDetail.activity.title}
          variant="editable"
          locale={locale}
          preferences={{ tableId: 'lecturer-question-bank' }}
          pagination={{ mode: 'client', initialPageSize: 10 }}
          expansion={{ renderExpandedRow: renderQuestionEditor }}
          toolbar={{
            variant: 'embedded',
            search: {
              value: questionSearch,
              onChange: setQuestionSearch,
              placeholder:
                locale === 'id' ? 'Cari pertanyaan...' : 'Search questions...',
            },
            filters: [
              {
                id: 'question-category-filter',
                label: copy.scenarioDetail.activity.categoryLabel,
                value: questionCategoryFilter,
                options: [
                  { value: 'all', label: locale === 'id' ? 'Semua' : 'All' },
                  {
                    value: UNCLASSIFIED_CATEGORY,
                    label:
                      copy.scenarioDetail.activity.unclassifiedCategoryLabel,
                  },
                  ...QUESTION_CATEGORIES.map((category) => ({
                    value: category,
                    label:
                      copy.scenarioDetail.activity.categoryLabels[category],
                  })),
                ],
                onChange: setQuestionCategoryFilter,
              },
            ],
            hasActiveFilters:
              questionSearch.trim().length > 0 ||
              questionCategoryFilter !== 'all',
            onReset: () => {
              setQuestionSearch('');
              setQuestionCategoryFilter('all');
            },
          }}
          emptyState={
            <EmptyState
              title={copy.scenarioDetail.activity.bankEmptyTitle}
              description={copy.scenarioDetail.activity.bankEmptyDescription}
            />
          }
          noResultsState={
            <EmptyState
              title={copy.scenarioDetail.activity.bankEmptyTitle}
              description={copy.scenarioDetail.activity.bankEmptyDescription}
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setQuestionSearch('');
                    setQuestionCategoryFilter('all');
                  }}
                >
                  {locale === 'id' ? 'Atur ulang filter' : 'Reset filters'}
                </Button>
              }
            />
          }
        />
      </SectionCard>

      <SectionCard
        title={copy.scenarioDetail.activity.settingsTitle}
        description={copy.scenarioDetail.activity.settingsDescription}
        actions={
          <Button
            type="button"
            size="sm"
            disabled={
              busy || hasDirty || (Boolean(configManagement) && !settingsDirty)
            }
            title={
              hasDirty
                ? copy.scenarioDetail.activity.questionsUnsavedNotice
                : undefined
            }
            loading={busyAction === 'settings'}
            loadingLabel={copy.scenarioDetail.activity.saveSettingsAction}
            onClick={() => void handleSaveSettings()}
          >
            <Save className="size-4" aria-hidden="true" />
            <span>{copy.scenarioDetail.activity.saveSettingsAction}</span>
          </Button>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            id="act-settings-replay"
            label={copy.scenarioDetail.activity.replayLimitFieldLabel}
            error={
              settingsErrors.replayLimit
                ? copy.scenarioDetail.activity.replayLimitInvalid
                : undefined
            }
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={settings.replayLimit}
                onChange={(event) => {
                  setSettings((prev) => ({
                    ...prev,
                    replayLimit: event.target.value,
                  }));
                  setSettingsErrors({});
                }}
              />
            )}
          </FormField>
          <FormField
            id="act-settings-submissions"
            label={copy.scenarioDetail.activity.maxAnswerSubmissionsFieldLabel}
            error={
              settingsErrors.maxAnswerSubmissions
                ? copy.scenarioDetail.activity.submissionsInvalid
                : undefined
            }
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={settings.maxAnswerSubmissions}
                onChange={(event) => {
                  setSettings((prev) => ({
                    ...prev,
                    maxAnswerSubmissions: event.target.value,
                  }));
                  setSettingsErrors({});
                }}
              />
            )}
          </FormField>
          <FormField
            id="act-settings-duration"
            label={copy.scenarioDetail.activity.maxAnswerDurationSecondsLabel}
            error={
              settingsErrors.maxAnswerDurationSeconds
                ? copy.scenarioDetail.activity.durationInvalid
                : undefined
            }
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                type="number"
                min={0.001}
                step={0.1}
                inputMode="decimal"
                value={settings.maxAnswerDurationSeconds}
                onChange={(event) => {
                  setSettings((prev) => ({
                    ...prev,
                    maxAnswerDurationSeconds: event.target.value,
                  }));
                  setSettingsErrors({});
                }}
              />
            )}
          </FormField>
          <FormField
            id="act-settings-show-text"
            label={copy.scenarioDetail.activity.showQuestionTextFieldLabel}
          >
            {(fieldProps) => (
              <Select
                value={settings.showQuestionText}
                onValueChange={(value: string) => {
                  setSettings((prev) => ({
                    ...prev,
                    showQuestionText: value as QuestionTextSetting,
                  }));
                  setSettingsErrors({});
                }}
              >
                <SelectTrigger
                  id={fieldProps.id}
                  aria-describedby={fieldProps['aria-describedby']}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="unconfigured">
                      {
                        copy.scenarioDetail.activity
                          .showQuestionTextUnconfiguredOption
                      }
                    </SelectItem>
                    <SelectItem value="true">
                      {copy.scenarioDetail.activity.showQuestionTextTrueOption}
                    </SelectItem>
                    <SelectItem value="false">
                      {copy.scenarioDetail.activity.showQuestionTextFalseOption}
                    </SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </FormField>
        </div>
      </SectionCard>

      <ConfirmDialog
        open={regenerateConfirmQuestionKey !== null}
        onOpenChange={(open) => {
          if (!open) setRegenerateConfirmQuestionKey(null);
        }}
        title={copy.scenarioDetail.activity.regenerateApprovedConfirmTitle}
        description={
          copy.scenarioDetail.activity.regenerateApprovedConfirmDescription
        }
        confirmLabel={copy.scenarioDetail.activity.regenerateAudio}
        locale={locale}
        variant="destructive"
        onConfirm={() => {
          const questionKey = regenerateConfirmQuestionKey;
          setRegenerateConfirmQuestionKey(null);
          if (questionKey) void handleGenerateQuestionAudio(questionKey);
        }}
      />
      <ConfirmDialog
        open={approveConfirmOpen}
        onOpenChange={setApproveConfirmOpen}
        title={copy.scenarioDetail.activity.approveAllConfirmTitle}
        description={copy.scenarioDetail.activity.approveAllConfirmDescription}
        locale={locale}
        loading={busyAction === 'approve-all'}
        onConfirm={() => void handleApproveAll()}
      >
        <p className="text-sm font-medium tabular-nums text-foreground">
          {locale === 'id'
            ? `${summary?.awaitingApproval ?? 0} audio menunggu persetujuan.`
            : `${summary?.awaitingApproval ?? 0} audio asset(s) awaiting approval.`}
        </p>
      </ConfirmDialog>
    </div>
  );
}
