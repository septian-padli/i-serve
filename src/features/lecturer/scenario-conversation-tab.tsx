'use client';

import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import * as React from 'react';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import type {
  ConfigManagement,
  ConversationConfig,
  Readiness,
} from '@/contracts/dto';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import type { UiLocale } from '@/lib/ui/types';
import { MetricGrid, SectionCard, StatusBadge } from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { getLecturerCopy } from './copy';

const DEFAULT_CONVERSATION_CONFIG: ConversationConfig = {
  initiator: 'ai',
  referenceDialogues: [],
  guestProfile: {
    name: 'Virtual Guest',
    personality: [],
    preferences: [],
    requirements: [],
    brief: null,
  },
  studentRole: 'Waiter',
  meaning: null,
  rules: [],
  simulationFacts: [],
  simulationEvents: [],
  adaptivePrompts: [],
  objectiveRules: [],
  expectedOutcome: null,
  inactivityLimitMs: null,
  maxDurationMs: null,
};

function initialConvState(
  configManagement: ConfigManagement | null,
): ConversationConfig {
  const active =
    configManagement?.draft?.content ?? configManagement?.published?.content;
  if (active && active.activityType === 'conversation') {
    return active.configuration;
  }
  return DEFAULT_CONVERSATION_CONFIG;
}

export function ScenarioConversationTab({
  unitSlug,
  scenarioSlug,
  configManagement,
  configEtag,
  locale,
  onRefresh,
  onSuccess,
  onError,
}: {
  unitSlug: string;
  scenarioSlug: string;
  configManagement: ConfigManagement | null;
  configEtag: string | null;
  locale: UiLocale;
  onRefresh: () => Promise<void>;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}) {
  const copy = getLecturerCopy(locale);

  const [conv, setConv] = React.useState<ConversationConfig>(() =>
    initialConvState(configManagement),
  );
  const [newSpeaker, setNewSpeaker] = React.useState<'student' | 'guest'>(
    'student',
  );
  const [newDialogueText, setNewDialogueText] = React.useState('');
  const [newRuleText, setNewRuleText] = React.useState('');
  const [newFactKey, setNewFactKey] = React.useState('');
  const [newFactDesc, setNewFactDesc] = React.useState('');
  const [newFactValue, setNewFactValue] = React.useState('');
  const [newObjKey, setNewObjKey] = React.useState('');
  const [newObjRule, setNewObjRule] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const readinessKey = `${unitSlug}:${scenarioSlug}:${configEtag ?? ''}`;
  const [readinessResult, setReadinessResult] = React.useState<{
    key: string;
    state: 'ready' | 'error';
    activity: Readiness['activities'][number] | null;
  } | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    if (!configManagement) return;
    void m02Client
      .checkActivityReadiness(unitSlug, scenarioSlug, 'conversation')
      .then((result) => {
        if (cancelled) return;
        setReadinessResult({
          key: readinessKey,
          state: 'ready',
          activity:
            result.activities.find(
              (activity) => activity.activityType === 'conversation',
            ) ?? null,
        });
      })
      .catch(() => {
        if (cancelled) return;
        setReadinessResult({
          key: readinessKey,
          state: 'error',
          activity: null,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [configEtag, configManagement, readinessKey, scenarioSlug, unitSlug]);

  const readinessState = !configManagement
    ? 'ready'
    : readinessResult?.key === readinessKey
      ? readinessResult.state
      : 'loading';
  const readiness =
    readinessState === 'ready' ? (readinessResult?.activity ?? null) : null;
  const readinessIssues = readiness?.issues ?? [];
  const issueLabel = (issueCode: string, fallback: string) =>
    copy.scenarioDetail.activity.activityIssueLabels[issueCode] ?? fallback;
  const formatActionError = (err: unknown): string => {
    if (err instanceof ApiProblemError && err.issues.length > 0) {
      return `${err.message}: ${err.issues
        .map((issue) => issueLabel(issue.code, issue.message))
        .join('; ')}`;
    }
    return err instanceof Error
      ? `${copy.common.errorPrefix}: ${err.message}`
      : copy.common.errorPrefix;
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const precond =
        configManagement && configEtag
          ? ({ kind: 'update', etag: configEtag } as const)
          : ({ kind: 'create' } as const);

      await m02Client.putActivityConfig(
        unitSlug,
        scenarioSlug,
        'conversation',
        precond,
        {
          activityType: 'conversation',
          configuration: conv,
        },
      );
      await onRefresh();
      onSuccess(copy.common.savedFeedback);
    } catch (err) {
      onError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePublishConfig = async () => {
    if (!configEtag) return;
    setBusy(true);
    try {
      await m02Client.publishActivityConfig(
        unitSlug,
        scenarioSlug,
        'conversation',
        configEtag,
      );
      await onRefresh();
      onSuccess(copy.common.statusUpdatedFeedback);
    } catch (err) {
      onError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  };

  const hasDraft = Boolean(configManagement?.draft);
  const canPublish =
    hasDraft &&
    Boolean(configEtag) &&
    readinessState === 'ready' &&
    readiness?.ready === true;

  const readyToPublish =
    hasDraft && readinessState === 'ready' && readiness?.ready === true;
  React.useEffect(() => {
    if (!readyToPublish) return;
    toast.success(copy.common.readinessReady, {
      id: 'ready-to-publish-conversation',
      description: copy.common.readinessReadyNote,
    });
  }, [
    readyToPublish,
    copy.common.readinessReady,
    copy.common.readinessReadyNote,
  ]);

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="space-y-6">
        <SectionCard
          title={copy.scenarioDetail.conversation.title}
          description={copy.scenarioDetail.conversation.description}
          contentClassName="space-y-5"
          badge={
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge
                status={configManagement?.published ? 'published' : 'draft'}
                locale={locale}
              />
              <span className="text-xs font-medium text-muted-foreground">
                {configManagement
                  ? hasDraft
                    ? `Draft v${configManagement.draft!.version}`
                    : `Published v${configManagement.published?.version ?? 1}`
                  : locale === 'id'
                    ? 'Belum ada konfigurasi'
                    : 'Not saved yet'}
              </span>
            </div>
          }
          actions={
            hasDraft && configEtag ? (
              <Button
                type="button"
                size="default"
                className="w-full sm:w-auto"
                disabled={busy || !canPublish}
                onClick={() => void handlePublishConfig()}
              >
                {copy.common.publishSynthetic}
              </Button>
            ) : undefined
          }
        >
          {configManagement ? (
            readinessState === 'loading' ? (
              <Alert variant="info">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.scenarioDetail.activity.activityReadinessLoading}
                </p>
              </Alert>
            ) : readinessState === 'error' || !readiness ? (
              <Alert variant="destructive">
                <p className="text-xs leading-relaxed">
                  {copy.scenarioDetail.activity.activityReadinessError}
                </p>
              </Alert>
            ) : readinessIssues.length > 0 ? (
              <Alert
                variant="warning"
                title={copy.scenarioDetail.activity.activityReadinessBlocked}
              >
                <ul
                  className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground"
                  aria-label={copy.common.readinessTitle}
                >
                  {readinessIssues.map((issue) => (
                    <li key={`${issue.code}:${issue.path}`}>
                      {issueLabel(issue.code, issue.message)}
                    </li>
                  ))}
                </ul>
              </Alert>
            ) : null
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="conv-initiator"
              label={copy.scenarioDetail.conversation.initiatorLabel}
            >
              {(fieldProps) => (
                <Select
                  required={fieldProps.required}
                  value={conv.initiator}
                  onValueChange={(value: string) =>
                    setConv((prev) => ({
                      ...prev,
                      initiator: value as 'ai' | 'student',
                    }))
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
                      <SelectItem value="ai">
                        {copy.scenarioDetail.conversation.initiatorAi}
                      </SelectItem>
                      <SelectItem value="student">
                        {copy.scenarioDetail.conversation.initiatorStudent}
                      </SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            </FormField>

            <FormField
              id="conv-student-role"
              label={copy.scenarioDetail.conversation.studentRoleLabel}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  value={conv.studentRole}
                  onChange={(event) =>
                    setConv((prev) => ({
                      ...prev,
                      studentRole: event.target.value,
                    }))
                  }
                />
              )}
            </FormField>

            <FormField
              id="conv-guest-name"
              label={copy.scenarioDetail.conversation.guestNameLabel}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  value={conv.guestProfile.name}
                  onChange={(event) =>
                    setConv((prev) => ({
                      ...prev,
                      guestProfile: {
                        ...prev.guestProfile,
                        name: event.target.value,
                      },
                    }))
                  }
                />
              )}
            </FormField>

            <FormField
              id="conv-guest-brief"
              label={copy.scenarioDetail.conversation.guestBriefLabel}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  value={conv.guestProfile.brief ?? ''}
                  onChange={(event) =>
                    setConv((prev) => ({
                      ...prev,
                      guestProfile: {
                        ...prev.guestProfile,
                        brief: event.target.value || null,
                      },
                    }))
                  }
                />
              )}
            </FormField>

            <FormField
              id="conv-meaning"
              label={copy.scenarioDetail.conversation.meaningLabel}
              className="sm:col-span-2"
            >
              {(fieldProps) => (
                <Textarea
                  {...fieldProps}
                  rows={3}
                  value={conv.meaning ?? ''}
                  onChange={(event) =>
                    setConv((prev) => ({
                      ...prev,
                      meaning: event.target.value || null,
                    }))
                  }
                />
              )}
            </FormField>
          </div>
        </SectionCard>

        <SectionCard title={copy.scenarioDetail.conversation.dialoguesTitle}>
          <div className="space-y-4">
            {conv.referenceDialogues.length > 0 ? (
              <ul
                className={cn(
                  cardVariants(),
                  'divide-y divide-border overflow-hidden',
                )}
              >
                {conv.referenceDialogues.map((line, index) => (
                  <li
                    key={`dialogue-${index}`}
                    className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <span className="text-xs font-semibold text-primary">
                        {line.speaker === 'student'
                          ? copy.scenarioDetail.conversation.speakerStudent
                          : copy.scenarioDetail.conversation.speakerGuest}
                      </span>
                      <p className="text-sm leading-relaxed text-foreground">
                        {line.text}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full shrink-0 sm:w-auto"
                      onClick={() =>
                        setConv((prev) => ({
                          ...prev,
                          referenceDialogues: prev.referenceDialogues.filter(
                            (_, idx) => idx !== index,
                          ),
                        }))
                      }
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      <span>{copy.common.removeItem}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="grid gap-2 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] lg:grid-cols-[10rem_minmax(0,1fr)_auto]">
              <div>
                <Label htmlFor="conv-new-speaker" className="sr-only">
                  Speaker
                </Label>
                <Select
                  value={newSpeaker}
                  onValueChange={(value: string) =>
                    setNewSpeaker(value as 'student' | 'guest')
                  }
                >
                  <SelectTrigger id="conv-new-speaker">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="student">
                        {copy.scenarioDetail.conversation.speakerStudent}
                      </SelectItem>
                      <SelectItem value="guest">
                        {copy.scenarioDetail.conversation.speakerGuest}
                      </SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              <Input
                aria-label={
                  copy.scenarioDetail.conversation.dialogueLinePlaceholder
                }
                value={newDialogueText}
                onChange={(event) => setNewDialogueText(event.target.value)}
                placeholder={
                  copy.scenarioDetail.conversation.dialogueLinePlaceholder
                }
              />
              <Button
                type="button"
                variant="outline"
                className="sm:col-span-2 lg:col-span-1"
                onClick={() => {
                  const trimmed = newDialogueText.trim();
                  if (!trimmed) return;
                  setConv((prev) => ({
                    ...prev,
                    referenceDialogues: [
                      ...prev.referenceDialogues,
                      { speaker: newSpeaker, text: trimmed },
                    ],
                  }));
                  setNewDialogueText('');
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{copy.scenarioDetail.conversation.addDialogueLine}</span>
              </Button>
            </div>
          </div>
        </SectionCard>

        <SectionCard title={copy.scenarioDetail.conversation.rulesTitle}>
          <div className="space-y-2">
            {conv.rules.map((rule, index) => (
              <div
                key={rule.key}
                className="flex flex-col gap-2 sm:flex-row sm:items-center"
              >
                <Input
                  aria-label={`${copy.scenarioDetail.conversation.rulesTitle} ${index + 1}`}
                  value={rule.text}
                  onChange={(event) =>
                    setConv((prev) => ({
                      ...prev,
                      rules: prev.rules.map((item) =>
                        item.key === rule.key
                          ? { ...item, text: event.target.value }
                          : item,
                      ),
                    }))
                  }
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full shrink-0 sm:w-auto"
                  onClick={() =>
                    setConv((prev) => ({
                      ...prev,
                      rules: prev.rules.filter((item) => item.key !== rule.key),
                    }))
                  }
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  <span>{copy.common.removeItem}</span>
                </Button>
              </div>
            ))}

            <div className="grid gap-2 pt-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <Input
                aria-label={copy.scenarioDetail.conversation.rulePlaceholder}
                value={newRuleText}
                onChange={(event) => setNewRuleText(event.target.value)}
                placeholder={copy.scenarioDetail.conversation.rulePlaceholder}
              />
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => {
                  const trimmed = newRuleText.trim();
                  if (!trimmed) return;
                  setConv((prev) => ({
                    ...prev,
                    rules: [
                      ...prev.rules,
                      {
                        key: `rule-${prev.rules.length + 1}-${Date.now().toString(36)}`,
                        text: trimmed,
                      },
                    ],
                  }));
                  setNewRuleText('');
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{copy.scenarioDetail.conversation.addRule}</span>
              </Button>
            </div>
          </div>
        </SectionCard>

        <SectionCard title={copy.scenarioDetail.conversation.factsTitle}>
          <div className="space-y-4">
            {conv.simulationFacts.length > 0 ? (
              <ul
                className={cn(
                  cardVariants(),
                  'divide-y divide-border overflow-hidden',
                )}
              >
                {conv.simulationFacts.map((fact) => (
                  <li
                    key={fact.key}
                    className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm leading-snug text-foreground">
                        <span className="font-semibold">{fact.key}</span>
                        <span className="text-muted-foreground">: </span>
                        <span>
                          {Array.isArray(fact.value)
                            ? fact.value.join(', ')
                            : String(fact.value)}
                        </span>
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {fact.description}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full shrink-0 sm:w-auto"
                      onClick={() =>
                        setConv((prev) => ({
                          ...prev,
                          simulationFacts: prev.simulationFacts.filter(
                            (item) => item.key !== fact.key,
                          ),
                        }))
                      }
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                      <span>{copy.common.removeItem}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                aria-label={copy.scenarioDetail.conversation.factKeyPlaceholder}
                value={newFactKey}
                onChange={(event) => setNewFactKey(event.target.value)}
                placeholder={
                  copy.scenarioDetail.conversation.factKeyPlaceholder
                }
              />
              <Input
                aria-label={
                  copy.scenarioDetail.conversation.factDescPlaceholder
                }
                value={newFactDesc}
                onChange={(event) => setNewFactDesc(event.target.value)}
                placeholder={
                  copy.scenarioDetail.conversation.factDescPlaceholder
                }
              />
              <Input
                aria-label={
                  copy.scenarioDetail.conversation.factValuePlaceholder
                }
                value={newFactValue}
                onChange={(event) => setNewFactValue(event.target.value)}
                placeholder={
                  copy.scenarioDetail.conversation.factValuePlaceholder
                }
              />
              <Button
                type="button"
                variant="outline"
                className="sm:col-span-2 lg:col-span-1"
                onClick={() => {
                  if (!newFactKey.trim() || !newFactValue.trim()) return;
                  setConv((prev) => ({
                    ...prev,
                    simulationFacts: [
                      ...prev.simulationFacts,
                      {
                        key: newFactKey.trim(),
                        description: newFactDesc.trim() || newFactKey.trim(),
                        value: newFactValue.trim(),
                      },
                    ],
                  }));
                  setNewFactKey('');
                  setNewFactDesc('');
                  setNewFactValue('');
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{copy.scenarioDetail.conversation.addFact}</span>
              </Button>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title={
            locale === 'id' ? 'Aturan tujuan percakapan' : 'Objective rules'
          }
        >
          <div className="space-y-4">
            {conv.objectiveRules.length > 0 ? (
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                {conv.objectiveRules.map((item, idx) => (
                  <li
                    key={`${item.objectiveKey}-${idx}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                  >
                    <div>
                      <span className="font-semibold">{item.objectiveKey}</span>
                      <span className="text-muted-foreground">: </span>
                      <span>{item.rule}</span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setConv((prev) => ({
                          ...prev,
                          objectiveRules: prev.objectiveRules.filter(
                            (_, i) => i !== idx,
                          ),
                        }))
                      }
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="grid gap-2 sm:grid-cols-3">
              <Input
                value={newObjKey}
                onChange={(e) => setNewObjKey(e.target.value)}
                placeholder={locale === 'id' ? 'Kunci tujuan' : 'Objective key'}
              />
              <Input
                value={newObjRule}
                onChange={(e) => setNewObjRule(e.target.value)}
                placeholder={
                  locale === 'id' ? 'Kriteria pencapaian' : 'Evaluation rule'
                }
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  if (!newObjKey.trim() || !newObjRule.trim()) return;
                  setConv((prev) => ({
                    ...prev,
                    objectiveRules: [
                      ...prev.objectiveRules,
                      {
                        objectiveKey: newObjKey.trim(),
                        rule: newObjRule.trim(),
                        required: true,
                      },
                    ],
                  }));
                  setNewObjKey('');
                  setNewObjRule('');
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{copy.common.addItem}</span>
              </Button>
            </div>
          </div>
          <div className="mt-6 flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
            <Button type="submit" disabled={busy} className="w-full sm:w-auto">
              {hasDraft || !configManagement
                ? copy.common.saveDraft
                : locale === 'id'
                  ? 'Simpan sebagai draf baru'
                  : 'Save as new draft'}
            </Button>
          </div>
        </SectionCard>
      </form>

      <SectionCard
        title={copy.scenarioDetail.conversation.unresolvedLimitsTitle}
      >
        <MetricGrid
          columns={2}
          items={[
            {
              label: copy.scenarioDetail.conversation.inactivityLimitLabel,
              value: conv.inactivityLimitMs,
              emptyValueLabel:
                copy.scenarioDetail.conversation.limitsUnresolvedValue,
            },
            {
              label: copy.scenarioDetail.conversation.maxDurationLabel,
              value: conv.maxDurationMs,
              emptyValueLabel:
                copy.scenarioDetail.conversation.limitsUnresolvedValue,
            },
          ]}
        />
      </SectionCard>
    </div>
  );
}
