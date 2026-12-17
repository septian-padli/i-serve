'use client';

import * as React from 'react';
import { Check, Play, Plus, Save, Trash2, Volume2 } from 'lucide-react';
import type {
  Asset,
  ConfigManagement,
  VocabConfig,
  VocabReference,
} from '@/contracts/dto';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import type { UiLocale } from '@/lib/ui/types';
import {
  DataTable,
  EmptyState,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
} from '@/components/patterns';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { getLecturerCopy } from './copy';
import {
  isVocabSettingsDirty,
  toVocabSettingsDraft,
  validateVocabSettings,
  type VocabSettingsDraft,
} from './vocab-settings';

const DEFAULT_VOCAB_CONFIG: VocabConfig = {
  itemCount: null,
  minimumScore: null,
  maxAcademicAttempts: null,
  selectionPolicy: null,
  progressionPolicy: null,
  referenceAudioEnabled: null,
  referenceAudioReplayLimit: null,
};

export function ScenarioVocabTab({
  unitSlug,
  scenarioSlug,
  configManagement,
  configEtag,
  initialReferences,
  locale,
  onRefresh,
  onSuccess,
  onError,
}: {
  unitSlug: string;
  scenarioSlug: string;
  configManagement: ConfigManagement | null;
  configEtag: string | null;
  initialReferences: VocabReference[];
  locale: UiLocale;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}) {
  const copy = getLecturerCopy(locale);
  const activeConfig: VocabConfig =
    (configManagement?.draft?.content.activityType === 'vocab_focus'
      ? configManagement.draft.content.configuration
      : configManagement?.published?.content.activityType === 'vocab_focus'
        ? configManagement.published.content.configuration
        : null) ?? DEFAULT_VOCAB_CONFIG;

  const [items, setItems] = React.useState<VocabReference[]>(initialReferences);
  const [assetMap, setAssetMap] = React.useState<Record<string, Asset>>({});
  const [assetAccessMap, setAssetAccessMap] = React.useState<
    Record<string, string>
  >({});
  const [newText, setNewText] = React.useState('');
  const [newKind, setNewKind] =
    React.useState<VocabReference['textKind']>('phrase');
  const [newEligible, setNewEligible] = React.useState(true);
  const [newError, setNewError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [initialSettings] = React.useState(() =>
    toVocabSettingsDraft(activeConfig),
  );
  const [settings, setSettings] =
    React.useState<VocabSettingsDraft>(initialSettings);
  const [settingsErrors, setSettingsErrors] = React.useState<
    Partial<Record<keyof VocabSettingsDraft, string>>
  >({});
  const [settingsError, setSettingsError] = React.useState<string | null>(null);
  const settingsDirty = isVocabSettingsDirty(settings, initialSettings);

  React.useEffect(() => {
    const assetIds = initialReferences
      .map((r) => r.audioAssetId)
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
  }, [initialReferences]);

  const ensureConfigEtag = async (): Promise<string> => {
    if (configManagement && configEtag) return configEtag;
    const created = await m02Client.putActivityConfig(
      unitSlug,
      scenarioSlug,
      'vocab_focus',
      { kind: 'create' },
      {
        activityType: 'vocab_focus',
        configuration: DEFAULT_VOCAB_CONFIG,
      },
    );
    return created.etag ?? '';
  };

  const handleAddItem = async () => {
    if (settingsDirty) {
      setSettingsError(copy.scenarioDetail.vocab.settingsUnsavedNotice);
      return;
    }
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
    setBusy(true);
    try {
      const etag = await ensureConfigEtag();
      const nextPosition =
        items.reduce((max, item) => Math.max(max, item.position), 0) + 1;

      await m02Client.createVocabReference(unitSlug, scenarioSlug, etag, {
        referenceText: trimmed,
        textKind: newKind,
        eligible: newEligible,
        position: nextPosition,
        audioAssetId: null,
      });

      setNewText('');
      setNewKind('phrase');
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

  const handleSaveItem = async (item: VocabReference) => {
    if (!configEtag) return;
    setBusy(true);
    try {
      await m02Client.updateVocabReference(
        unitSlug,
        scenarioSlug,
        item.referenceKey,
        configEtag,
        {
          referenceText: item.referenceText,
          textKind: item.textKind,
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

  const handleDeleteItem = async (referenceKey: string) => {
    if (!configEtag) return;
    setBusy(true);
    try {
      await m02Client.deleteVocabReference(
        unitSlug,
        scenarioSlug,
        referenceKey,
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

  const handleGenerateAudio = async (referenceKey: string) => {
    if (settingsDirty) {
      setSettingsError(copy.scenarioDetail.vocab.settingsUnsavedNotice);
      return;
    }
    if (!configEtag) return;
    setBusy(true);
    try {
      await m02Client.generateVocabAudio(
        unitSlug,
        scenarioSlug,
        referenceKey,
        configEtag,
      );
      await onRefresh();
      onSuccess(
        locale === 'id' ? 'Audio TTS berhasil dibuat.' : 'TTS audio generated.',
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
    if (settingsDirty) {
      setSettingsError(copy.scenarioDetail.vocab.settingsUnsavedNotice);
      return;
    }
    setBusy(true);
    try {
      const latest = await m02Client.getAsset(assetId);
      if (latest.etag) {
        await m02Client.reviewAsset(assetId, latest.etag);
      }
      await onRefresh();
      onSuccess(locale === 'id' ? 'Audio disetujui.' : 'Audio approved.');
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

  const handlePreviewAudio = async (assetId: string) => {
    setBusy(true);
    try {
      const access = await m02Client.accessAsset(assetId);
      setAssetAccessMap((prev) => ({ ...prev, [assetId]: access.url }));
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

  const handlePublishVocab = async () => {
    if (settingsDirty) {
      setSettingsError(copy.scenarioDetail.vocab.settingsUnsavedNotice);
      return;
    }
    if (!configEtag) return;
    setBusy(true);
    try {
      await m02Client.publishActivityConfig(
        unitSlug,
        scenarioSlug,
        'vocab_focus',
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

  const [vocabSearch, setVocabSearch] = React.useState('');
  const [vocabKindFilter, setVocabKindFilter] = React.useState<string>('all');
  const initialReferenceMap = React.useMemo(
    () => new Map(initialReferences.map((item) => [item.referenceKey, item])),
    [initialReferences],
  );

  const isReferenceDirty = (item: VocabReference): boolean => {
    const base = initialReferenceMap.get(item.referenceKey);
    if (!base) return true;
    return (
      base.referenceText !== item.referenceText ||
      base.textKind !== item.textKind ||
      base.eligible !== item.eligible ||
      base.position !== item.position ||
      base.audioAssetId !== item.audioAssetId
    );
  };

  const vocabAudioInfo = (item: VocabReference) => {
    const asset = item.audioAssetId ? assetMap[item.audioAssetId] : undefined;
    const audioLabel = !item.audioAssetId
      ? copy.scenarioDetail.activity.audioStatuses.not_generated
      : asset?.reviewedAt
        ? locale === 'id'
          ? 'Disetujui'
          : 'Reviewed'
        : copy.scenarioDetail.activity.audioStatuses[
            asset?.state === 'ready' ? 'ready' : 'pending'
          ];
    return {
      asset,
      audioLabel,
      audioStatus: item.audioAssetId
        ? asset?.state === 'ready'
          ? ('ready' as const)
          : ('pending' as const)
        : ('unavailable' as const),
      audioUrl:
        item.audioAssetId && assetAccessMap[item.audioAssetId]
          ? assetAccessMap[item.audioAssetId]
          : undefined,
    };
  };

  const renderVocabEditor = (item: VocabReference) => {
    const audio = vocabAudioInfo(item);
    return (
      <div className="space-y-3">
        {audio.audioUrl ? (
          <audio
            controls
            preload="none"
            className="h-8 w-full max-w-sm"
            src={audio.audioUrl}
          />
        ) : null}
        <div className="grid gap-3 sm:grid-cols-3">
          <FormField
            id={`vocab-text-${item.referenceKey}`}
            label={copy.scenarioDetail.vocab.referenceTextLabel}
            className="sm:col-span-2"
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                value={item.referenceText}
                onChange={(event) =>
                  setItems((prev) =>
                    prev.map((v) =>
                      v.referenceKey === item.referenceKey
                        ? { ...v, referenceText: event.target.value }
                        : v,
                    ),
                  )
                }
              />
            )}
          </FormField>
          <FormField
            id={`vocab-kind-${item.referenceKey}`}
            label={copy.scenarioDetail.vocab.textKindLabel}
          >
            {(fieldProps) => (
              <Select
                required={fieldProps.required}
                value={item.textKind}
                onValueChange={(value: string) =>
                  setItems((prev) =>
                    prev.map((v) =>
                      v.referenceKey === item.referenceKey
                        ? {
                            ...v,
                            textKind: value as VocabReference['textKind'],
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
            checked={item.eligible}
            onChange={(event) =>
              setItems((prev) =>
                prev.map((v) =>
                  v.referenceKey === item.referenceKey
                    ? { ...v, eligible: event.target.checked }
                    : v,
                ),
              )
            }
          />
        </div>
      </div>
    );
  };

  const vocabColumns: DataTableColumn<VocabReference>[] = [
    {
      id: 'position',
      header: locale === 'id' ? 'Posisi' : 'Position',
      enableSorting: true,
      sortValue: (item) => item.position,
      cell: (item) => (
        <span className="text-xs font-medium tabular-nums text-muted-foreground">
          #{items.findIndex((v) => v.referenceKey === item.referenceKey) + 1}{' '}
          (pos {item.position})
        </span>
      ),
    },
    {
      id: 'reference',
      header: copy.scenarioDetail.vocab.referenceTextLabel,
      isRowHeader: true,
      enableSorting: true,
      sortValue: (item) => item.referenceText,
      filterValue: (item) =>
        `${item.referenceText} ${copy.scenarioDetail.vocab.kinds[item.textKind]}`,
      cell: (item) => (
        <div className="space-y-1">
          <p className="font-medium text-foreground">{item.referenceText}</p>
          <StatusBadge
            status={item.eligible ? 'eligible' : 'ineligible'}
            locale={locale}
          />
        </div>
      ),
    },
    {
      id: 'kind',
      header: copy.scenarioDetail.vocab.textKindLabel,
      enableSorting: true,
      sortValue: (item) => copy.scenarioDetail.vocab.kinds[item.textKind],
      filterValue: (item) => copy.scenarioDetail.vocab.kinds[item.textKind],
      cell: (item) => (
        <span className="text-xs text-muted-foreground">
          {copy.scenarioDetail.vocab.kinds[item.textKind]}
        </span>
      ),
    },
    {
      id: 'audio',
      header: locale === 'id' ? 'Status audio' : 'Audio state',
      cell: (item) => {
        const audio = vocabAudioInfo(item);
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
        const audio = vocabAudioInfo(item);
        if (audio.asset?.reviewedAt) {
          return (
            <StatusBadge
              status="ready"
              label={locale === 'id' ? 'Disetujui' : 'Reviewed'}
              locale={locale}
            />
          );
        }
        if (audio.asset?.state === 'ready' && !audio.asset.reviewedAt) {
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
        isReferenceDirty(item) ? (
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
      header: locale === 'id' ? 'Aksi' : 'Actions',
      align: 'right',
      hideable: false,
      cell: (item) => (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleGenerateAudio(item.referenceKey)}
          >
            <Volume2 className="size-4" aria-hidden="true" />
            <span>{locale === 'id' ? 'Buat Audio TTS' : 'Generate TTS'}</span>
          </Button>
          {item.audioAssetId &&
          assetMap[item.audioAssetId]?.state === 'ready' &&
          !assetMap[item.audioAssetId]?.reviewedAt ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void handleReviewAudio(item.audioAssetId!)}
            >
              <Check className="size-4" aria-hidden="true" />
              <span>{locale === 'id' ? 'Setujui Audio' : 'Approve Audio'}</span>
            </Button>
          ) : null}
          {item.audioAssetId &&
          assetMap[item.audioAssetId]?.state === 'ready' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void handlePreviewAudio(item.audioAssetId!)}
            >
              <Play className="size-4" aria-hidden="true" />
              <span>{copy.scenarioDetail.vocab.previewAudioAction}</span>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleSaveItem(item)}
          >
            <Save className="size-4" aria-hidden="true" />
            <span>{copy.common.saveDraft}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => void handleDeleteItem(item.referenceKey)}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            <span>{copy.common.removeItem}</span>
          </Button>
        </div>
      ),
    },
  ];

  const filteredVocabRows =
    vocabKindFilter === 'all'
      ? items
      : items.filter((item) => item.textKind === vocabKindFilter);

  const settingsErrorMessage = (key: string): string => {
    if (key === 'positive_integer') {
      return locale === 'id'
        ? 'Gunakan bilangan bulat positif.'
        : 'Use a positive whole number.';
    }
    if (key === 'score_range') {
      return locale === 'id'
        ? 'Gunakan nilai antara 0 dan 100.'
        : 'Use a value between 0 and 100.';
    }
    return locale === 'id'
      ? 'Gunakan bilangan bulat nol atau lebih.'
      : 'Use a whole number of zero or more.';
  };

  const handleSaveSettings = async () => {
    setSettingsError(null);
    const validation = validateVocabSettings(settings, activeConfig);
    if (!validation.ok) {
      setSettingsErrors(validation.errors);
      setSettingsError(copy.scenarioDetail.vocab.settingsInvalidError);
      return;
    }
    setSettingsErrors({});
    setBusy(true);
    try {
      await m02Client.putActivityConfig(
        unitSlug,
        scenarioSlug,
        'vocab_focus',
        configEtag ? { kind: 'update', etag: configEtag } : { kind: 'create' },
        {
          activityType: 'vocab_focus',
          configuration: validation.configuration,
        },
      );
      await onRefresh();
      onSuccess(copy.scenarioDetail.vocab.settingsSavedFeedback);
    } catch (err) {
      setSettingsError(
        err instanceof ApiProblemError && err.status === 412
          ? copy.scenarioDetail.vocab.settingsStaleError
          : `${copy.common.errorPrefix}: ${
              err instanceof Error ? err.message : copy.common.errorPrefix
            }`,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <SectionCard
        title={copy.scenarioDetail.vocab.addItemTitle}
        actions={
          configManagement?.draft && configEtag ? (
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => void handlePublishVocab()}
            >
              {copy.common.publishSynthetic}
            </Button>
          ) : null
        }
      >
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
                  onValueChange={(value: string) =>
                    setNewKind(value as VocabReference['textKind'])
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
              disabled={busy}
              className="w-full sm:w-auto"
              onClick={() => void handleAddItem()}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>{copy.scenarioDetail.vocab.addItemAction}</span>
            </Button>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title={copy.scenarioDetail.vocab.title}
        description={copy.scenarioDetail.vocab.description}
      >
        <DataTable
          columns={vocabColumns}
          rows={filteredVocabRows}
          getRowKey={(item) => item.referenceKey}
          caption={copy.scenarioDetail.vocab.title}
          variant="editable"
          locale={locale}
          preferences={{ tableId: 'lecturer-vocab-bank' }}
          pagination={{ mode: 'client', initialPageSize: 10 }}
          expansion={{ renderExpandedRow: renderVocabEditor }}
          toolbar={{
            className: 'border-border/70 bg-background/60 p-3.5',
            search: {
              value: vocabSearch,
              onChange: setVocabSearch,
              placeholder:
                locale === 'id'
                  ? 'Cari referensi kosakata...'
                  : 'Search vocabulary...',
            },
            filters: [
              {
                id: 'vocab-kind-filter',
                label: copy.scenarioDetail.vocab.textKindLabel,
                value: vocabKindFilter,
                options: [
                  { value: 'all', label: locale === 'id' ? 'Semua' : 'All' },
                  {
                    value: 'word',
                    label: copy.scenarioDetail.vocab.kinds.word,
                  },
                  {
                    value: 'phrase',
                    label: copy.scenarioDetail.vocab.kinds.phrase,
                  },
                  {
                    value: 'sentence',
                    label: copy.scenarioDetail.vocab.kinds.sentence,
                  },
                ],
                onChange: setVocabKindFilter,
              },
            ],
            hasActiveFilters:
              vocabSearch.trim().length > 0 || vocabKindFilter !== 'all',
            onReset: () => {
              setVocabSearch('');
              setVocabKindFilter('all');
            },
          }}
          emptyState={
            <EmptyState
              title={copy.scenarioDetail.vocab.poolEmptyTitle}
              description={copy.scenarioDetail.vocab.poolEmptyDescription}
            />
          }
          noResultsState={
            <EmptyState
              title={copy.scenarioDetail.vocab.poolEmptyTitle}
              description={copy.scenarioDetail.vocab.poolEmptyDescription}
              action={
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setVocabSearch('');
                    setVocabKindFilter('all');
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
        title={copy.scenarioDetail.vocab.settingsTitle}
        description={copy.scenarioDetail.vocab.settingsDescription}
        actions={
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => void handleSaveSettings()}
          >
            <Save className="size-4" aria-hidden="true" />
            <span>
              {busy
                ? copy.scenarioDetail.vocab.savingSettingsAction
                : copy.scenarioDetail.vocab.saveSettingsAction}
            </span>
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="vocab-settings-item-count"
              label={copy.scenarioDetail.vocab.itemCountLabel}
              error={
                settingsErrors.itemCount
                  ? settingsErrorMessage(settingsErrors.itemCount)
                  : undefined
              }
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  inputMode="numeric"
                  min={1}
                  value={settings.itemCount}
                  onChange={(event) => {
                    setSettings((prev) => ({
                      ...prev,
                      itemCount: event.target.value,
                    }));
                    setSettingsErrors((prev) => ({
                      ...prev,
                      itemCount: undefined,
                    }));
                  }}
                />
              )}
            </FormField>

            <FormField
              id="vocab-settings-minimum-score"
              label={copy.scenarioDetail.vocab.minimumScoreLabel}
              error={
                settingsErrors.minimumScore
                  ? settingsErrorMessage(settingsErrors.minimumScore)
                  : undefined
              }
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  inputMode="decimal"
                  value={settings.minimumScore}
                  onChange={(event) => {
                    setSettings((prev) => ({
                      ...prev,
                      minimumScore: event.target.value,
                    }));
                    setSettingsErrors((prev) => ({
                      ...prev,
                      minimumScore: undefined,
                    }));
                  }}
                />
              )}
            </FormField>

            <FormField
              id="vocab-settings-max-attempts"
              label={copy.scenarioDetail.vocab.maxAttemptsLabel}
              error={
                settingsErrors.maxAcademicAttempts
                  ? settingsErrorMessage(settingsErrors.maxAcademicAttempts)
                  : undefined
              }
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  inputMode="numeric"
                  min={1}
                  value={settings.maxAcademicAttempts}
                  onChange={(event) => {
                    setSettings((prev) => ({
                      ...prev,
                      maxAcademicAttempts: event.target.value,
                    }));
                    setSettingsErrors((prev) => ({
                      ...prev,
                      maxAcademicAttempts: undefined,
                    }));
                  }}
                />
              )}
            </FormField>

            <FormField
              id="vocab-settings-replay-limit"
              label={copy.scenarioDetail.vocab.audioReplayLabel}
              error={
                settingsErrors.referenceAudioReplayLimit
                  ? settingsErrorMessage(
                      settingsErrors.referenceAudioReplayLimit,
                    )
                  : undefined
              }
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  inputMode="numeric"
                  min={0}
                  value={settings.referenceAudioReplayLimit}
                  onChange={(event) => {
                    setSettings((prev) => ({
                      ...prev,
                      referenceAudioReplayLimit: event.target.value,
                    }));
                    setSettingsErrors((prev) => ({
                      ...prev,
                      referenceAudioReplayLimit: undefined,
                    }));
                  }}
                />
              )}
            </FormField>

            <FormField
              id="vocab-settings-audio-enabled"
              label={copy.scenarioDetail.vocab.audioEnabledLabel}
            >
              {(fieldProps) => (
                <Select
                  value={settings.referenceAudioEnabled}
                  onValueChange={(value: string) =>
                    setSettings((prev) => ({
                      ...prev,
                      referenceAudioEnabled:
                        value as VocabSettingsDraft['referenceAudioEnabled'],
                    }))
                  }
                >
                  <SelectTrigger
                    id={fieldProps.id}
                    aria-describedby={fieldProps['aria-describedby']}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="unset">
                        {copy.scenarioDetail.vocab.audioUnsetOption}
                      </SelectItem>
                      <SelectItem value="required">
                        {copy.scenarioDetail.vocab.audioRequiredOption}
                      </SelectItem>
                      <SelectItem value="disabled">
                        {copy.scenarioDetail.vocab.audioDisabledOption}
                      </SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            </FormField>
          </div>

          <p className="text-sm text-muted-foreground">
            {copy.scenarioDetail.vocab.policyPreservedNotice}
          </p>
          <p className="text-sm text-muted-foreground">
            {copy.scenarioDetail.vocab.scoringFormulaLabel}:{' '}
            {copy.scenarioDetail.vocab.scoringFormulaValue}
          </p>
          {settingsDirty ? (
            <Alert
              variant="info"
              title={copy.scenarioDetail.vocab.settingsTitle}
            >
              <p>{copy.scenarioDetail.vocab.settingsUnsavedNotice}</p>
            </Alert>
          ) : null}
          {settingsError ? (
            <Alert
              variant="destructive"
              title={copy.scenarioDetail.vocab.settingsTitle}
            >
              <p>{settingsError}</p>
            </Alert>
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}
