'use client';

import * as React from 'react';
import { Plus, Trash2, Volume2 } from 'lucide-react';
import type { UiLocale } from '@/lib/ui/types';
import {
  countDistinctEligibleQuestions,
  usePrototypeActions,
  type PrototypeActivityQuestion,
  type PrototypeAudioPreviewStatus,
  type PrototypeLecturerQuestionDetail,
  type PrototypeLecturerScenarioConfig,
  type PrototypeScenario,
} from '@/features/prototype';
import {
  DemoNotice,
  EmptyState,
  SectionCard,
  StatusBadge,
} from '@/components/patterns';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { getLecturerCopy } from './copy';

const AUDIO_CYCLE: readonly PrototypeAudioPreviewStatus[] = [
  'not_generated',
  'pending',
  'ready',
  'failed',
];

function nextAudioStatus(
  current: PrototypeAudioPreviewStatus,
): PrototypeAudioPreviewStatus {
  const idx = AUDIO_CYCLE.indexOf(current);
  return AUDIO_CYCLE[(idx + 1) % AUDIO_CYCLE.length] ?? 'not_generated';
}

export function ScenarioActivityTab({
  scenario,
  config,
  isDraft,
  locale,
  onSuccess,
  onError,
}: {
  scenario: PrototypeScenario;
  config: PrototypeLecturerScenarioConfig;
  isDraft: boolean;
  locale: UiLocale;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}) {
  const copy = getLecturerCopy(locale);
  const actions = usePrototypeActions();

  const [questions, setQuestions] = React.useState<PrototypeActivityQuestion[]>(
    [...scenario.questions],
  );
  const [details, setDetails] = React.useState<
    Record<string, PrototypeLecturerQuestionDetail>
  >({ ...config.questionDetails });

  const [newText, setNewText] = React.useState('');
  const [newReferenceAnswer, setNewReferenceAnswer] = React.useState('');
  const [newExpectedPoints, setNewExpectedPoints] = React.useState('');
  const [newEligible, setNewEligible] = React.useState(true);
  const [newError, setNewError] = React.useState<string | null>(null);

  const eligibleCount = countDistinctEligibleQuestions(questions);
  const hasFiveEligible = eligibleCount >= 5;

  const persistBank = (
    nextQuestions: PrototypeActivityQuestion[],
    nextDetails: Record<string, PrototypeLecturerQuestionDetail>,
  ) => {
    const qOutcome = actions.updateScenarioDraft(scenario.slug, {
      questions: nextQuestions,
    });
    if (!qOutcome.ok) {
      onError(`${copy.common.errorPrefix}: ${qOutcome.reason ?? 'error'}`);
      return;
    }
    const cOutcome = actions.updateLecturerScenarioConfig(scenario.slug, {
      questionDetails: nextDetails,
    });
    if (!cOutcome.ok) {
      onError(`${copy.common.errorPrefix}: ${cOutcome.reason ?? 'error'}`);
      return;
    }
    onSuccess(copy.common.savedFeedback);
  };

  const handleAddQuestion = () => {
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
    const key = `q-${questions.length + 1}-${Date.now().toString(36)}`;
    const nextQuestions = [
      ...questions,
      { key, text: trimmed, eligible: newEligible },
    ];
    const points = newExpectedPoints
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    const nextDetails: Record<string, PrototypeLecturerQuestionDetail> = {
      ...details,
      [key]: {
        referenceAnswer: newReferenceAnswer.trim() || null,
        expectedPoints: points,
        audioStatus: 'not_generated',
      },
    };
    setQuestions(nextQuestions);
    setDetails(nextDetails);
    setNewText('');
    setNewReferenceAnswer('');
    setNewExpectedPoints('');
    setNewEligible(true);
    persistBank(nextQuestions, nextDetails);
  };

  const handleDeleteQuestion = (key: string) => {
    const nextQuestions = questions.filter((item) => item.key !== key);
    const nextDetails = { ...details };
    delete nextDetails[key];
    setQuestions(nextQuestions);
    setDetails(nextDetails);
    persistBank(nextQuestions, nextDetails);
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
      >
        <p className="text-xs leading-relaxed text-muted-foreground">
          {copy.scenarioDetail.activity.audioPreviewNotice}
        </p>
      </SectionCard>

      {isDraft ? (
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
                    onChange={(event) =>
                      setNewExpectedPoints(event.target.value)
                    }
                    placeholder={
                      copy.scenarioDetail.activity.expectedPointsPlaceholder
                    }
                  />
                )}
              </FormField>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Checkbox
                label={copy.scenarioDetail.activity.eligibleCheckboxLabel}
                checked={newEligible}
                onChange={(event) => setNewEligible(event.target.checked)}
              />
              <Button type="button" onClick={handleAddQuestion}>
                <Plus className="size-4" aria-hidden="true" />
                <span>{copy.scenarioDetail.activity.addQuestionAction}</span>
              </Button>
            </div>
          </div>
        </SectionCard>
      ) : null}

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
          <div className="space-y-4">
            {questions.map((item, idx) => {
              const detail = details[item.key] ?? {
                referenceAnswer: null,
                expectedPoints: [],
                audioStatus: 'not_generated' as const,
              };
              const audioBadgeStatus =
                detail.audioStatus === 'ready'
                  ? 'ready'
                  : detail.audioStatus === 'pending'
                    ? 'pending'
                    : detail.audioStatus === 'failed'
                      ? 'failed'
                      : 'unavailable';

              return (
                <div
                  key={item.key}
                  className="space-y-3 rounded-lg border border-border bg-background p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-muted-foreground">
                        #{idx + 1} ({item.key})
                      </span>
                      <StatusBadge
                        status={item.eligible ? 'eligible' : 'ineligible'}
                        locale={locale}
                      />
                      <StatusBadge
                        status={audioBadgeStatus}
                        label={
                          copy.scenarioDetail.activity.audioStatuses[
                            detail.audioStatus
                          ]
                        }
                        locale={locale}
                      />
                    </div>
                    {isDraft ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            const updatedDetails = {
                              ...details,
                              [item.key]: {
                                ...detail,
                                audioStatus: nextAudioStatus(
                                  detail.audioStatus,
                                ),
                              },
                            };
                            setDetails(updatedDetails);
                            persistBank(questions, updatedDetails);
                          }}
                        >
                          <Volume2 className="size-4" aria-hidden="true" />
                          <span>
                            {copy.scenarioDetail.activity.cycleAudioPreview}
                          </span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleDeleteQuestion(item.key)}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                          <span>{copy.common.removeItem}</span>
                        </Button>
                      </div>
                    ) : null}
                  </div>

                  <FormField
                    id={`q-text-${item.key}`}
                    label={copy.scenarioDetail.activity.questionTextLabel}
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        disabled={!isDraft}
                        value={item.text}
                        onChange={(event) =>
                          setQuestions((prev) =>
                            prev.map((q) =>
                              q.key === item.key
                                ? { ...q, text: event.target.value }
                                : q,
                            ),
                          )
                        }
                      />
                    )}
                  </FormField>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField
                      id={`q-ref-${item.key}`}
                      label={copy.scenarioDetail.activity.referenceAnswerLabel}
                    >
                      {(fieldProps) => (
                        <Textarea
                          {...fieldProps}
                          rows={2}
                          disabled={!isDraft}
                          value={detail.referenceAnswer ?? ''}
                          onChange={(event) =>
                            setDetails((prev) => ({
                              ...prev,
                              [item.key]: {
                                ...detail,
                                referenceAnswer: event.target.value || null,
                              },
                            }))
                          }
                        />
                      )}
                    </FormField>

                    <FormField
                      id={`q-pts-${item.key}`}
                      label={copy.scenarioDetail.activity.expectedPointsLabel}
                    >
                      {(fieldProps) => (
                        <Textarea
                          {...fieldProps}
                          rows={2}
                          disabled={!isDraft}
                          value={detail.expectedPoints.join('\n')}
                          onChange={(event) =>
                            setDetails((prev) => ({
                              ...prev,
                              [item.key]: {
                                ...detail,
                                expectedPoints: event.target.value
                                  .split('\n')
                                  .map((line) => line.trim())
                                  .filter((line) => line.length > 0),
                              },
                            }))
                          }
                        />
                      )}
                    </FormField>
                  </div>

                  <Checkbox
                    label={copy.scenarioDetail.activity.eligibleCheckboxLabel}
                    disabled={!isDraft}
                    checked={item.eligible}
                    onChange={(event) =>
                      setQuestions((prev) =>
                        prev.map((q) =>
                          q.key === item.key
                            ? { ...q, eligible: event.target.checked }
                            : q,
                        ),
                      )
                    }
                  />
                </div>
              );
            })}

            {isDraft ? (
              <div className="flex justify-end">
                <Button
                  type="button"
                  onClick={() => persistBank(questions, details)}
                >
                  {copy.common.saveDraft}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </SectionCard>

      <SectionCard title={copy.scenarioDetail.activity.unresolvedPolicyTitle}>
        <div className="space-y-4">
          <DemoNotice
            variant="academic-open"
            title={copy.common.academicOpenTitle}
            description={copy.common.academicOpenBody}
            locale={locale}
          />
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.scenarioDetail.activity.replayLimitLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {config.activityConfig.replayLimit ??
                  copy.scenarioDetail.activity.policyUnresolvedValue}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.scenarioDetail.activity.showQuestionTextLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {config.activityConfig.showQuestionText ??
                  copy.scenarioDetail.activity.policyUnresolvedValue}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.scenarioDetail.activity.maxAnswerDurationLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {config.activityConfig.maxAnswerDurationMs ??
                  copy.scenarioDetail.activity.policyUnresolvedValue}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.scenarioDetail.activity.maxSubmissionsLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {config.activityConfig.maxAnswerSubmissions ??
                  copy.scenarioDetail.activity.policyUnresolvedValue}
              </dd>
            </div>
          </dl>
        </div>
      </SectionCard>
    </div>
  );
}
