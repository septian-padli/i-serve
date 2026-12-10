'use client';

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
import { EmptyState, SectionCard, StatusBadge } from '@/components/patterns';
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

            <div className="flex flex-wrap items-center justify-between gap-3">
              <Checkbox
                label={copy.scenarioDetail.vocab.eligibleCheckboxLabel}
                checked={newEligible}
                onChange={(event) => setNewEligible(event.target.checked)}
              />
              <Button type="button" onClick={handleAddItem}>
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
                <div
                  key={item.key}
                  className="space-y-3 rounded-lg border border-border bg-background p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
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
                                      textKind: value as PrototypeVocabTextKind,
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
              );
            })}

            {isDraft ? (
              <div className="flex justify-end">
                <Button
                  type="button"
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
        <div className="space-y-4">
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.scenarioDetail.vocab.itemCountLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {config.vocabConfig.itemCount ?? copy.common.unresolvedValue}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.scenarioDetail.vocab.minimumScoreLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {config.vocabConfig.minimumScore ?? copy.common.unresolvedValue}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.scenarioDetail.vocab.maxAttemptsLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {config.vocabConfig.maxAcademicAttempts ??
                  copy.common.unresolvedValue}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.scenarioDetail.vocab.audioEnabledLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {config.vocabConfig.referenceAudioEnabled ??
                  copy.common.unresolvedValue}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.scenarioDetail.vocab.audioReplayLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {config.vocabConfig.referenceAudioReplayLimit ??
                  copy.common.unresolvedValue}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.scenarioDetail.vocab.scoringFormulaLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {copy.scenarioDetail.vocab.scoringFormulaValue}
              </dd>
            </div>
          </dl>
        </div>
      </SectionCard>
    </div>
  );
}
