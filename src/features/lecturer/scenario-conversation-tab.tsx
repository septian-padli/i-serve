'use client';

import { cn } from '@/lib/ui/cn';
import { cardVariants } from '@/components/ui/card';
import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { UiLocale } from '@/lib/ui/types';
import {
  usePrototypeActions,
  type PrototypeConversationConfig,
  type PrototypeLecturerScenarioConfig,
  type PrototypeScenario,
} from '@/features/prototype';
import { MetricGrid, SectionCard } from '@/components/patterns';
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

export function ScenarioConversationTab({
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

  const [conv, setConv] = React.useState<PrototypeConversationConfig>(
    config.conversation,
  );
  const [newSpeaker, setNewSpeaker] = React.useState<'student' | 'guest'>(
    'student',
  );
  const [newDialogueText, setNewDialogueText] = React.useState('');
  const [newRuleText, setNewRuleText] = React.useState('');
  const [newFactKey, setNewFactKey] = React.useState('');
  const [newFactDesc, setNewFactDesc] = React.useState('');
  const [newFactValue, setNewFactValue] = React.useState('');

  const persistConversation = (next: PrototypeConversationConfig) => {
    const outcome = actions.updateLecturerScenarioConfig(scenario.slug, {
      conversation: next,
    });
    if (!outcome.ok) {
      onError(`${copy.common.errorPrefix}: ${outcome.reason ?? 'error'}`);
      return;
    }
    onSuccess(copy.common.savedFeedback);
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    persistConversation(conv);
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSave} className="space-y-6">
        <SectionCard
          title={copy.scenarioDetail.conversation.title}
          description={copy.scenarioDetail.conversation.description}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="conv-initiator"
              label={copy.scenarioDetail.conversation.initiatorLabel}
            >
              {(fieldProps) => (
                <Select
                  disabled={!isDraft}
                  required={fieldProps.required}
                  value={conv.initiator}
                  onValueChange={(value) =>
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
                  disabled={!isDraft}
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
                  disabled={!isDraft}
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
                  disabled={!isDraft}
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
                  disabled={!isDraft}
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
              <ul className={cn(cardVariants(), 'divide-y divide-border overflow-hidden')}>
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
                    {isDraft ? (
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
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}

            {isDraft ? (
              <div className="grid gap-2 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] lg:grid-cols-[10rem_minmax(0,1fr)_auto]">
                <div>
                  <Label htmlFor="conv-new-speaker" className="sr-only">
                    Speaker
                  </Label>
                  <Select
                    value={newSpeaker}
                    onValueChange={(value) =>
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
                  <span>
                    {copy.scenarioDetail.conversation.addDialogueLine}
                  </span>
                </Button>
              </div>
            ) : null}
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
                  disabled={!isDraft}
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
                {isDraft ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full shrink-0 sm:w-auto"
                    onClick={() =>
                      setConv((prev) => ({
                        ...prev,
                        rules: prev.rules.filter(
                          (item) => item.key !== rule.key,
                        ),
                      }))
                    }
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    <span>{copy.common.removeItem}</span>
                  </Button>
                ) : null}
              </div>
            ))}

            {isDraft ? (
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
            ) : null}
          </div>
        </SectionCard>

        <SectionCard title={copy.scenarioDetail.conversation.factsTitle}>
          <div className="space-y-4">
            {conv.simulationFacts.length > 0 ? (
              <ul className={cn(cardVariants(), 'divide-y divide-border overflow-hidden')}>
                {conv.simulationFacts.map((fact) => (
                  <li
                    key={fact.key}
                    className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm leading-snug text-foreground">
                        <span className="font-semibold">{fact.key}</span>
                        <span className="text-muted-foreground">: </span>
                        <span>{fact.value}</span>
                      </p>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {fact.description}
                      </p>
                    </div>
                    {isDraft ? (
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
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}

            {isDraft ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <Input
                  aria-label={
                    copy.scenarioDetail.conversation.factKeyPlaceholder
                  }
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
            ) : null}
          </div>
        </SectionCard>

        {isDraft ? (
          <div className="flex justify-end">
            <Button type="submit" className="w-full sm:w-auto">
              {copy.common.saveDraft}
            </Button>
          </div>
        ) : null}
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
