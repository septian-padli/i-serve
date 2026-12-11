'use client';

import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import * as React from 'react';
import { Check, Plus, Save, Trash2, Volume2 } from 'lucide-react';
import type {
  ActivityConfig,
  Asset,
  ConfigManagement,
  Question,
} from '@/contracts/dto';
import { m02Client } from '@/features/learning-content/api-client';
import type { UiLocale } from '@/lib/ui/types';
import {
  EmptyState,
  MetricGrid,
  SectionCard,
  StatusBadge,
} from '@/components/patterns';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { getLecturerCopy } from './copy';

const DEFAULT_ACTIVITY_CONFIG: ActivityConfig = {
  replayLimit: null,
  showQuestionText: null,
  maxAnswerDurationMs: null,
  maxAnswerSubmissions: null,
};

export function ScenarioActivityTab({
  unitSlug,
  scenarioSlug,
  configManagement,
  configEtag,
  initialQuestions,
  locale,
  onRefresh,
  onSuccess,
  onError,
}: {
  unitSlug: string;
  scenarioSlug: string;
  configManagement: ConfigManagement | null;
  configEtag: string | null;
  initialQuestions: Question[];
  locale: UiLocale;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}) {
  const copy = getLecturerCopy(locale);

  const [questions, setQuestions] =
    React.useState<Question[]>(initialQuestions);
  const [assetMap, setAssetMap] = React.useState<Record<string, Asset>>({});
  const [newText, setNewText] = React.useState('');
  const [newReferenceAnswer, setNewReferenceAnswer] = React.useState('');
  const [newExpectedPoints, setNewExpectedPoints] = React.useState('');
  const [newEligible, setNewEligible] = React.useState(true);
  const [newError, setNewError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    const assetIds = initialQuestions
      .map((q) => q.audioAssetId)
      .filter((id): id is string => Boolean(id));
    if (assetIds.length === 0) return;

    let cancelled = false;
    void Promise.all(
      [...new Set(assetIds)].map(async (id) => {
        try {
          const res = await m02Client.getAsset(id);
          return [id, res.data] as const;
        } catch {
          return null;
        }
      }),
    ).then((entries) => {
      if (cancelled) return;
      const next: Record<string, Asset> = {};
      for (const e of entries) {
        if (e) next[e[0]] = e[1];
      }
      setAssetMap(next);
    });
    return () => {
      cancelled = true;
    };
  }, [initialQuestions]);

  const activeConfig: ActivityConfig =
    (configManagement?.draft?.content.activityType === 'activity'
      ? configManagement.draft.content.configuration
      : configManagement?.published?.content.activityType === 'activity'
        ? configManagement.published.content.configuration
        : null) ?? DEFAULT_ACTIVITY_CONFIG;

  const eligibleCount = questions.filter((q) => q.eligible).length;
  const hasFiveEligible = eligibleCount >= 5;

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

  const handleAddQuestion = async () => {
    const trimmed = newText.trim();
    if (!trimmed) {
      setNewError(
        locale === 'id'
          ? 'Teks soal wajib diisi.'
          : 'Question text is required.',
      );
      return;
    }
    setNewError(null);
    setBusy(true);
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
        referenceAnswer: newReferenceAnswer.trim() || null,
        expectedPoints: points,
        eligible: newEligible,
        position: nextPosition,
        audioAssetId: null,
      });

      setNewText('');
      setNewReferenceAnswer('');
      setNewExpectedPoints('');
      setNewEligible(true);
      await onRefresh();
      onSuccess(copy.common.savedFeedback);
    } catch (err) {
      onError(
        err instanceof Error
          ? `${copy.common.errorPrefix}: ${err.message}`
          : copy.common.errorPrefix,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveQuestion = async (item: Question) => {
    if (!configEtag) return;
    setBusy(true);
    try {
      await m02Client.updateQuestion(
        unitSlug,
        scenarioSlug,
        item.questionKey,
        configEtag,
        {
          questionText: item.questionText,
          referenceAnswer: item.referenceAnswer,
          expectedPoints: item.expectedPoints,
          eligible: item.eligible,
          position: item.position,
          audioAssetId: item.audioAssetId,
        },
      );
      await onRefresh();
      onSuccess(copy.common.savedFeedback);
    } catch (err) {
      onError(
        err instanceof Error
          ? `${copy.common.errorPrefix}: ${err.message}`
          : copy.common.errorPrefix,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteQuestion = async (questionKey: string) => {
    if (!configEtag) return;
    setBusy(true);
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
      onError(
        err instanceof Error
          ? `${copy.common.errorPrefix}: ${err.message}`
          : copy.common.errorPrefix,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateAudio = async (questionKey: string) => {
    if (!configEtag) return;
    setBusy(true);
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
          ? 'Audio TTS berhasil dibuat. Tinjau sebelum menerbitkan.'
          : 'TTS audio generated. Review to approve before publishing.',
      );
    } catch (err) {
      onError(
        err instanceof Error
          ? `${copy.common.errorPrefix}: ${err.message}`
          : copy.common.errorPrefix,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReviewAudio = async (assetId: string) => {
    setBusy(true);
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
      onError(
        err instanceof Error
          ? `${copy.common.errorPrefix}: ${err.message}`
          : copy.common.errorPrefix,
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePublishActivity = async () => {
    if (!configEtag) return;
    setBusy(true);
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
      onError(
        err instanceof Error
          ? `${copy.common.errorPrefix}: ${err.message}`
          : copy.common.errorPrefix,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionCard
        title={copy.scenarioDetail.activity.readinessSummary}
        description={copy.scenarioDetail.activity.minimumRequiredNote}
        badge={
          <StatusBadge
            status={hasFiveEligible ? 'ready' : 'ineligible'}
            label={`${eligibleCount} / 5`}
            locale={locale}
          />
        }
        actions={
          configManagement?.draft && configEtag ? (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void handlePublishActivity()}
            >
              {copy.common.publishSynthetic}
            </Button>
          ) : null
        }
      >
        <p className="text-sm leading-relaxed text-muted-foreground">
          {copy.scenarioDetail.activity.audioPreviewNotice}
        </p>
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
              onChange={(event) => setNewEligible(event.target.checked)}
            />
            <Button
              type="button"
              disabled={busy}
              className="w-full sm:w-auto"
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
      >
        {questions.length === 0 ? (
          <EmptyState
            title={copy.scenarioDetail.activity.bankEmptyTitle}
            description={copy.scenarioDetail.activity.bankEmptyDescription}
          />
        ) : (
          <div
            className={cn(
              cardVariants(),
              'divide-y divide-border overflow-hidden',
            )}
          >
            {questions.map((item, idx) => {
              const asset = item.audioAssetId
                ? assetMap[item.audioAssetId]
                : undefined;
              const audioLabel = !item.audioAssetId
                ? copy.scenarioDetail.activity.audioStatuses.not_generated
                : asset?.reviewedAt
                  ? locale === 'id'
                    ? 'Disetujui'
                    : 'Reviewed'
                  : copy.scenarioDetail.activity.audioStatuses[
                      asset?.state === 'ready' ? 'ready' : 'pending'
                    ];

              return (
                <div key={item.questionKey} className="space-y-3 p-3.5 sm:p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        #{idx + 1} (pos {item.position})
                      </span>
                      <StatusBadge
                        status={item.eligible ? 'eligible' : 'ineligible'}
                        locale={locale}
                      />
                      <StatusBadge
                        status={
                          item.audioAssetId
                            ? asset?.state === 'ready'
                              ? 'ready'
                              : 'pending'
                            : 'unavailable'
                        }
                        label={audioLabel}
                        locale={locale}
                      />
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void handleGenerateAudio(item.questionKey)
                        }
                      >
                        <Volume2 className="size-4" aria-hidden="true" />
                        <span>
                          {locale === 'id' ? 'Buat Audio TTS' : 'Generate TTS'}
                        </span>
                      </Button>
                      {item.audioAssetId &&
                      asset?.state === 'ready' &&
                      !asset.reviewedAt ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            void handleReviewAudio(item.audioAssetId!)
                          }
                        >
                          <Check className="size-4" aria-hidden="true" />
                          <span>
                            {locale === 'id'
                              ? 'Setujui Audio'
                              : 'Approve Audio'}
                          </span>
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => void handleSaveQuestion(item)}
                      >
                        <Save className="size-4" aria-hidden="true" />
                        <span>{copy.common.saveDraft}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void handleDeleteQuestion(item.questionKey)
                        }
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        <span>{copy.common.removeItem}</span>
                      </Button>
                    </div>
                  </div>

                  {item.audioAssetId ? (
                    <audio
                      controls
                      preload="none"
                      className="h-8 w-full max-w-sm"
                      src={`/api/v1/assets/${item.audioAssetId}/mock-content`}
                    />
                  ) : null}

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
                                      referenceAnswer:
                                        event.target.value || null,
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
                                        .map((l) => l.trim())
                                        .filter((l) => l.length > 0),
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
            })}
          </div>
        )}
      </SectionCard>

      <SectionCard title={copy.scenarioDetail.activity.unresolvedPolicyTitle}>
        <MetricGrid
          columns={4}
          items={[
            {
              label: copy.scenarioDetail.activity.replayLimitLabel,
              value: activeConfig.replayLimit,
              emptyValueLabel:
                copy.scenarioDetail.activity.policyUnresolvedValue,
            },
            {
              label: copy.scenarioDetail.activity.showQuestionTextLabel,
              value:
                activeConfig.showQuestionText === null
                  ? copy.scenarioDetail.activity.policyUnresolvedValue
                  : String(activeConfig.showQuestionText),
              emptyValueLabel: '',
            },
            {
              label: copy.scenarioDetail.activity.maxAnswerDurationLabel,
              value: activeConfig.maxAnswerDurationMs,
              emptyValueLabel:
                copy.scenarioDetail.activity.policyUnresolvedValue,
            },
            {
              label: copy.scenarioDetail.activity.maxSubmissionsLabel,
              value: activeConfig.maxAnswerSubmissions,
              emptyValueLabel:
                copy.scenarioDetail.activity.policyUnresolvedValue,
            },
          ]}
        />
      </SectionCard>
    </div>
  );
}
