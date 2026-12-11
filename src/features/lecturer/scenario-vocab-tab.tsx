'use client';

import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import * as React from 'react';
import { Plus, Trash2, Volume2 } from 'lucide-react';
import type { UiLocale } from '@/lib/ui/types';
import {
  usePrototypeActions,
  type PrototypeLecturerScenarioConfig,
  type PrototypeLecturerVocabDetail,
  type PrototypeScenario,
  type PrototypeVocabReference,
  type PrototypeVocabTextKind,
} from '@/features/prototype';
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { getLecturerCopy } from './copy';
import { nextAudioStatus } from './shared';

export function ScenarioVocabTab({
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

  const [items, setItems] = React.useState<PrototypeVocabReference[]>([
    ...scenario.vocabReferences,
  ]);
  const [details, setDetails] = React.useState<
    Record<string, PrototypeLecturerVocabDetail>
  >({ ...config.vocabDetails });

  const [newText, setNewText] = React.useState('');
  const [newKind, setNewKind] =
    React.useState<PrototypeVocabTextKind>('phrase');
  const [newEligible, setNewEligible] = React.useState(true);
  const [newError, setNewError] = React.useState<string | null>(null);

  const persistPool = (
    nextItems: PrototypeVocabReference[],
    nextDetails: Record<string, PrototypeLecturerVocabDetail>,
  ) => {
    const vOutcome = actions.updateScenarioDraft(scenario.slug, {
      vocabReferences: nextItems,
    });
    if (!vOutcome.ok) {
      onError(`${copy.common.errorPrefix}: ${vOutcome.reason ?? 'error'}`);
      return;
    }
    const cOutcome = actions.updateLecturerScenarioConfig(scenario.slug, {
      vocabDetails: nextDetails,
    });
    if (!cOutcome.ok) {
      onError(`${copy.common.errorPrefix}: ${cOutcome.reason ?? 'error'}`);
      return;
    }
    onSuccess(copy.common.savedFeedback);
  };

  const handleAddItem = () => {
    const trimmed = newText.trim();
    if (!trimmed) {
      setNewError(
        locale === 'id'
          ? 'Teks referensi wajib diisi.'
          : 'Reference text is required.',
      );
      return;
    }
    setNewError(null);
    const key = `voc-${items.length + 1}-${Date.now().toString(36)}`;
    const nextItems = [...items, { key, text: trimmed, textKind: newKind }];
    const nextDetails: Record<string, PrototypeLecturerVocabDetail> = {
      ...details,
      [key]: { eligible: newEligible, audioStatus: 'not_generated' },
    };
    setItems(nextItems);
    setDetails(nextDetails);
    setNewText('');
    setNewKind('phrase');
    setNewEligible(true);
    persistPool(nextItems, nextDetails);
  };

  const handleDeleteItem = (key: string) => {
    const nextItems = items.filter((item) => item.key !== key);
    const nextDetails = { ...details };
    delete nextDetails[key];
    setItems(nextItems);
    setDetails(nextDetails);
    persistPool(nextItems, nextDetails);
  };

  return (
    <div className="space-y-6">
      {isDraft ? (
        <SectionCard title={copy.scenarioDetail.vocab.addItemTitle}>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField
                id="vocab-new-text"
                label={copy.scenarioDetail.vocab.referenceTextLabel}
                required
                requiredText={locale === 'id' ? 'Wajib diisi' : 'Required'}
                error={newError}
                className="sm:col-span-2"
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
                      copy.scenarioDetail.vocab.referenceTextPlaceholder
                    }
                  />
                )}
              </FormField>

              <FormField
                id="vocab-new-kind"
                label={copy.scenarioDetail.vocab.textKindLabel}
              >
                {(fieldProps) => (
                  <Select
                    required={fieldProps.required}
                    value={newKind}
                    onValueChange={(value) =>
                      setNewKind(value as PrototypeVocabTextKind)
                    }
                  >
                    <SelectTrigger
                      id={fieldProps.id}
                      aria-describedby={fieldProps['aria-describedby']}
                      aria-invalid={fieldProps['aria-invalid']}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="word">
                          {copy.scenarioDetail.vocab.kinds.word}
                        </SelectItem>
                        <SelectItem value="phrase">
                          {copy.scenarioDetail.vocab.kinds.phrase}
                        </SelectItem>
                        <SelectItem value="sentence">
                          {copy.scenarioDetail.vocab.kinds.sentence}
                        </SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <Checkbox
                label={copy.scenarioDetail.vocab.eligibleCheckboxLabel}
                checked={newEligible}
                onChange={(event) => setNewEligible(event.target.checked)}
              />
              <Button
                type="button"
                className="w-full sm:w-auto"
                onClick={handleAddItem}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{copy.scenarioDetail.vocab.addItemAction}</span>
              </Button>
            </div>
          </div>
        </SectionCard>
      ) : null}

      <SectionCard
        title={copy.scenarioDetail.vocab.title}
        description={copy.scenarioDetail.vocab.description}
      >
        {items.length === 0 ? (
          <EmptyState
            title={copy.scenarioDetail.vocab.poolEmptyTitle}
            description={copy.scenarioDetail.vocab.poolEmptyDescription}
          />
        ) : (
          <div className="space-y-4">
            <div className={cn(cardVariants(), 'divide-y divide-border overflow-hidden')}>
              {items.map((item) => {
                const detail = details[item.key] ?? {
                  eligible: true,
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
                  <div key={item.key} className="space-y-3 p-3.5 sm:p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <StatusBadge
                          status={detail.eligible ? 'eligible' : 'ineligible'}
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
                        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-full sm:w-auto"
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
                              persistPool(items, updatedDetails);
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
                            className="w-full sm:w-auto"
                            onClick={() => handleDeleteItem(item.key)}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                            <span>{copy.common.removeItem}</span>
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <FormField
                        id={`vocab-text-${item.key}`}
                        label={copy.scenarioDetail.vocab.referenceTextLabel}
                        className="sm:col-span-2"
                      >
                        {(fieldProps) => (
                          <Input
                            {...fieldProps}
                            disabled={!isDraft}
                            value={item.text}
                            onChange={(event) =>
                              setItems((prev) =>
                                prev.map((v) =>
                                  v.key === item.key
                                    ? { ...v, text: event.target.value }
                                    : v,
                                ),
                              )
                            }
                          />
                        )}
                      </FormField>

                      <FormField
                        id={`vocab-kind-${item.key}`}
                        label={copy.scenarioDetail.vocab.textKindLabel}
                      >
                        {(fieldProps) => (
                          <Select
                            disabled={!isDraft}
                            required={fieldProps.required}
                            value={item.textKind}
                            onValueChange={(value) =>
                              setItems((prev) =>
                                prev.map((v) =>
                                  v.key === item.key
                                    ? {
                                        ...v,
                                        textKind:
                                          value as PrototypeVocabTextKind,
                                      }
                                    : v,
                                ),
                              )
                            }
                          >
                            <SelectTrigger
                              id={fieldProps.id}
                              aria-describedby={fieldProps['aria-describedby']}
                              aria-invalid={fieldProps['aria-invalid']}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectGroup>
                                <SelectItem value="word">
                                  {copy.scenarioDetail.vocab.kinds.word}
                                </SelectItem>
                                <SelectItem value="phrase">
                                  {copy.scenarioDetail.vocab.kinds.phrase}
                                </SelectItem>
                                <SelectItem value="sentence">
                                  {copy.scenarioDetail.vocab.kinds.sentence}
                                </SelectItem>
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                        )}
                      </FormField>
                    </div>

                    <div className="border-t border-border pt-3">
                      <Checkbox
                        label={copy.scenarioDetail.vocab.eligibleCheckboxLabel}
                        disabled={!isDraft}
                        checked={detail.eligible}
                        onChange={(event) =>
                          setDetails((prev) => ({
                            ...prev,
                            [item.key]: {
                              ...detail,
                              eligible: event.target.checked,
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {isDraft ? (
              <div className="flex justify-end">
                <Button
                  type="button"
                  className="w-full sm:w-auto"
                  onClick={() => persistPool(items, details)}
                >
                  {copy.common.saveDraft}
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title={copy.scenarioDetail.vocab.trainingConfigTitle}
        description={copy.scenarioDetail.vocab.trainingConfigDescription}
      >
        <MetricGrid
          columns={3}
          items={[
            {
              label: copy.scenarioDetail.vocab.itemCountLabel,
              value: config.vocabConfig.itemCount,
              emptyValueLabel: copy.common.unresolvedValue,
            },
            {
              label: copy.scenarioDetail.vocab.minimumScoreLabel,
              value: config.vocabConfig.minimumScore,
              emptyValueLabel: copy.common.unresolvedValue,
            },
            {
              label: copy.scenarioDetail.vocab.maxAttemptsLabel,
              value: config.vocabConfig.maxAcademicAttempts,
              emptyValueLabel: copy.common.unresolvedValue,
            },
            {
              label: copy.scenarioDetail.vocab.audioEnabledLabel,
              value:
                config.vocabConfig.referenceAudioEnabled === null
                  ? copy.common.unresolvedValue
                  : '',
              emptyValueLabel: '',
            },
            {
              label: copy.scenarioDetail.vocab.audioReplayLabel,
              value: config.vocabConfig.referenceAudioReplayLimit,
              emptyValueLabel: copy.common.unresolvedValue,
            },
            {
              label: copy.scenarioDetail.vocab.scoringFormulaLabel,
              value: copy.scenarioDetail.vocab.scoringFormulaValue,
            },
          ]}
        />
      </SectionCard>
    </div>
  );
}
