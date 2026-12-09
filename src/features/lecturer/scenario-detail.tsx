'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  createEmptyLecturerScenarioConfig,
  evaluateScenarioReadiness,
  useLecturerScenarioConfig,
  usePrototypeActions,
  useScenario,
  useSessions,
  useUnit,
  type PrototypeObjective,
} from '@/features/prototype';
import {
  ConfirmDialog,
  DemoNotice,
  ErrorState,
  MetricGrid,
  PageHeader,
  RichTextEditor,
  SectionCard,
  StatusBadge,
  Tabs,
  createEmptyMaterialDocument,
  type RichTextDocument,
  type StatCardProps,
  type TabItem,
} from '@/components/patterns';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { getLecturerCopy } from './copy';
import { ScenarioActivityTab } from './scenario-activity-tab';
import { ScenarioConversationTab } from './scenario-conversation-tab';
import { ScenarioVocabTab } from './scenario-vocab-tab';
import {
  ActionFeedbackAlert,
  LecturerRouteStrip,
  LecturerSyntheticBanner,
  ReadinessPanel,
} from './shared';

export function ScenarioDetail({
  unitSlug,
  scenarioSlug,
}: {
  unitSlug: string;
  scenarioSlug: string;
}) {
  const router = useRouter();
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);
  const unit = useUnit(unitSlug);
  const scenario = useScenario(scenarioSlug);
  const storedConfig = useLecturerScenarioConfig(scenarioSlug);
  const sessions = useSessions();
  const actions = usePrototypeActions();

  const config = React.useMemo(
    () => storedConfig ?? createEmptyLecturerScenarioConfig(),
    [storedConfig],
  );

  const [title, setTitle] = React.useState(scenario?.title ?? '');
  const [summary, setSummary] = React.useState(scenario?.summary ?? '');
  const [context, setContext] = React.useState(scenario?.context ?? '');
  const [objectives, setObjectives] = React.useState<PrototypeObjective[]>([
    ...config.objectives,
  ]);
  const [newObjective, setNewObjective] = React.useState('');
  const [notes, setNotes] = React.useState<RichTextDocument>(
    config.notes ?? createEmptyMaterialDocument(),
  );

  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [statusConfirm, setStatusConfirm] = React.useState<
    'published' | 'draft' | 'disabled' | 'delete' | null
  >(null);

  if (!unit || !scenario || scenario.unitSlug !== unit.slug) {
    return (
      <div className="space-y-6">
        <LecturerRouteStrip locale={locale} />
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

  const isDraft = scenario.status === 'draft';
  const scenarioSessions = sessions.filter(
    (item) => item.scenarioSlug === scenario.slug,
  );
  const readiness = evaluateScenarioReadiness(scenario, config);
  const canDeleteDraft = isDraft && scenarioSessions.length === 0;

  const statsItems: StatCardProps[] = [
    {
      label: locale === 'id' ? 'Total sesi' : 'Total sessions',
      value: scenarioSessions.length,
      tone: 'primary',
    },
    {
      label: locale === 'id' ? 'Sesi berskor' : 'Scored sessions',
      value: scenarioSessions.filter((s) => s.finalScore !== null).length,
    },
    {
      label: 'AI Conversation',
      value: scenarioSessions.filter((s) => s.activityType === 'conversation')
        .length,
    },
    {
      label: 'AI Activity',
      value: scenarioSessions.filter((s) => s.activityType === 'activity')
        .length,
    },
    {
      label: 'Vocab Focus',
      value: scenarioSessions.filter((s) => s.activityType === 'vocab_focus')
        .length,
    },
    {
      label: locale === 'id' ? 'Tanpa skor' : 'Not scored',
      value: scenarioSessions.filter((s) => s.finalScore === null).length,
      tone: 'muted',
    },
  ];

  const handleSaveOverview = (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setActionError(null);
    if (!title.trim()) {
      setActionError(copy.scenarioCreate.validationTitleRequired);
      return;
    }
    const scOutcome = actions.updateScenarioDraft(scenario.slug, {
      title: title.trim(),
      summary: summary.trim() ? summary.trim() : null,
      context: context.trim(),
    });
    if (!scOutcome.ok) {
      setActionError(
        `${copy.common.errorPrefix}: ${scOutcome.reason ?? 'error'}`,
      );
      return;
    }
    const cfgOutcome = actions.updateLecturerScenarioConfig(scenario.slug, {
      objectives: objectives
        .map((item) => ({ ...item, text: item.text.trim() }))
        .filter((item) => item.text.length > 0),
      notes,
    });
    if (!cfgOutcome.ok) {
      setActionError(
        `${copy.common.errorPrefix}: ${cfgOutcome.reason ?? 'error'}`,
      );
      return;
    }
    setFeedback(copy.common.savedFeedback);
  };

  const handleToggleAvailability = (
    activityType: 'conversation' | 'activity' | 'vocab_focus',
    nextAvailable: boolean,
  ) => {
    setFeedback(null);
    setActionError(null);
    const outcome = actions.setScenarioActivityAvailability(
      scenario.slug,
      activityType,
      nextAvailable,
    );
    if (!outcome.ok) {
      if (outcome.reason === 'insufficient_questions') {
        setActionError(
          copy.scenarioDetail.availabilityErrors.insufficientQuestions,
        );
      } else if (activityType === 'vocab_focus') {
        setActionError(copy.scenarioDetail.availabilityErrors.noVocab);
      } else if (activityType === 'conversation') {
        setActionError(copy.scenarioDetail.availabilityErrors.noContext);
      } else {
        setActionError(
          `${copy.common.errorPrefix}: ${outcome.reason ?? 'error'}`,
        );
      }
      return;
    }
    setFeedback(copy.common.statusUpdatedFeedback);
  };

  const handleConfirmStatus = () => {
    setFeedback(null);
    setActionError(null);
    if (!statusConfirm) return;
    if (statusConfirm === 'delete') {
      const outcome = actions.deleteScenarioDraft(scenario.slug);
      setStatusConfirm(null);
      if (!outcome.ok) {
        setActionError(copy.unitDetail.deleteBlockedWithSessions);
        return;
      }
      router.push(localeHref(`/admin/learning/${unit.slug}`, locale));
      return;
    }
    const outcome = actions.setScenarioStatus(scenario.slug, statusConfirm);
    setStatusConfirm(null);
    if (!outcome.ok) {
      setActionError(
        outcome.reason === 'insufficient_questions'
          ? copy.scenarioDetail.availabilityErrors.insufficientQuestions
          : copy.common.readinessBlocked,
      );
      return;
    }
    setFeedback(copy.common.statusUpdatedFeedback);
  };

  const tabItems: TabItem[] = [
    {
      id: 'overview',
      label: copy.scenarioDetail.tabs.overview,
      content: (
        <div className="space-y-6">
          <SectionCard
            title={copy.scenarioDetail.availabilityTitle}
            description={copy.scenarioDetail.availabilityDescription}
          >
            <div className="divide-y divide-border rounded-lg border border-border">
              {scenario.activities.map((activity) => (
                <div key={activity.activityType} className="p-4">
                  <Switch
                    id={`avail-${activity.activityType}`}
                    label={
                      copy.scenarioDetail.activityLabels[activity.activityType]
                    }
                    description={
                      activity.available
                        ? copy.scenarioDetail.availabilityEnabled
                        : (activity.unavailableReason ??
                          copy.scenarioDetail.availabilityDisabled)
                    }
                    checked={activity.available}
                    disabled={!isDraft}
                    onCheckedChange={(checked) =>
                      handleToggleAvailability(activity.activityType, checked)
                    }
                  />
                </div>
              ))}
            </div>
          </SectionCard>

          <form onSubmit={handleSaveOverview} className="space-y-6">
            <SectionCard title={copy.scenarioDetail.overview.metadataTitle}>
              <div className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    id="sc-overview-title"
                    label={copy.scenarioDetail.overview.titleLabel}
                    required
                    requiredText={locale === 'id' ? 'Wajib diisi' : 'Required'}
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        disabled={!isDraft}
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
                      <Input
                        {...fieldProps}
                        disabled={!isDraft}
                        value={summary}
                        onChange={(event) => setSummary(event.target.value)}
                      />
                    )}
                  </FormField>
                </div>

                <FormField
                  id="sc-overview-context"
                  label={copy.scenarioDetail.overview.contextLabel}
                >
                  {(fieldProps) => (
                    <Textarea
                      {...fieldProps}
                      rows={4}
                      disabled={!isDraft}
                      value={context}
                      onChange={(event) => setContext(event.target.value)}
                    />
                  )}
                </FormField>

                <div className="space-y-3">
                  <p className="text-sm font-medium text-foreground">
                    {copy.scenarioDetail.overview.objectivesTitle}
                  </p>
                  {objectives.map((objective, idx) => (
                    <div
                      key={objective.key}
                      className="flex flex-col gap-2 sm:flex-row sm:items-center"
                    >
                      <Input
                        aria-label={`${copy.scenarioDetail.overview.objectivesTitle} ${idx + 1}`}
                        disabled={!isDraft}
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
                      {isDraft ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setObjectives((prev) =>
                              prev.filter((item) => item.key !== objective.key),
                            )
                          }
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                          <span>{copy.common.removeItem}</span>
                        </Button>
                      ) : null}
                    </div>
                  ))}
                  {isDraft ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Input
                        aria-label={copy.scenarioCreate.objectivePlaceholder}
                        value={newObjective}
                        onChange={(event) =>
                          setNewObjective(event.target.value)
                        }
                        placeholder={copy.scenarioCreate.objectivePlaceholder}
                      />
                      <Button
                        type="button"
                        variant="outline"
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
                  ) : null}
                </div>

                <RichTextEditor
                  id="sc-overview-notes"
                  label={copy.scenarioDetail.overview.notesLabel}
                  disabled={!isDraft}
                  value={notes}
                  onChange={setNotes}
                  locale={locale}
                />

                {isDraft ? (
                  <div className="flex justify-end">
                    <Button type="submit">{copy.common.saveDraft}</Button>
                  </div>
                ) : null}
              </div>
            </SectionCard>
          </form>

          <SectionCard
            title={copy.scenarioDetail.overview.statsTitle}
            description={copy.scenarioDetail.overview.statsDescription}
            badge={<StatusBadge status="synthetic" locale={locale} />}
          >
            <MetricGrid items={statsItems} columns={6} />
          </SectionCard>
        </div>
      ),
    },
    {
      id: 'conversation',
      label: copy.scenarioDetail.tabs.conversation,
      content: (
        <ScenarioConversationTab
          key={`${scenario.slug}-${scenario.status}-conv`}
          scenario={scenario}
          config={config}
          isDraft={isDraft}
          locale={locale}
          onSuccess={(msg) => {
            setActionError(null);
            setFeedback(msg);
          }}
          onError={(msg) => {
            setFeedback(null);
            setActionError(msg);
          }}
        />
      ),
    },
    {
      id: 'activity',
      label: copy.scenarioDetail.tabs.activity,
      badge: (
        <StatusBadge
          status={readiness.eligibleQuestionCount >= 5 ? 'ready' : 'ineligible'}
          label={`${readiness.eligibleQuestionCount}/5`}
          locale={locale}
          showIcon={false}
        />
      ),
      content: (
        <ScenarioActivityTab
          key={`${scenario.slug}-${scenario.status}-act`}
          scenario={scenario}
          config={config}
          isDraft={isDraft}
          locale={locale}
          onSuccess={(msg) => {
            setActionError(null);
            setFeedback(msg);
          }}
          onError={(msg) => {
            setFeedback(null);
            setActionError(msg);
          }}
        />
      ),
    },
    {
      id: 'vocab',
      label: copy.scenarioDetail.tabs.vocab,
      badge: (
        <StatusBadge
          status={
            readiness.eligibleVocabCount >= 1 ? 'ready' : ('neutral' as never)
          }
          label={String(readiness.eligibleVocabCount)}
          locale={locale}
          showIcon={false}
        />
      ),
      content: (
        <ScenarioVocabTab
          key={`${scenario.slug}-${scenario.status}-voc`}
          scenario={scenario}
          config={config}
          isDraft={isDraft}
          locale={locale}
          onSuccess={(msg) => {
            setActionError(null);
            setFeedback(msg);
          }}
          onError={(msg) => {
            setFeedback(null);
            setActionError(msg);
          }}
        />
      ),
    },
  ];

  // Ensure vocab badge uses a valid StatusBadgeKind
  tabItems[3] = {
    ...tabItems[3]!,
    badge: (
      <StatusBadge
        status={readiness.eligibleVocabCount >= 1 ? 'ready' : 'draft'}
        label={String(readiness.eligibleVocabCount)}
        locale={locale}
        showIcon={false}
      />
    ),
  };

  return (
    <div className="space-y-6">
      <LecturerRouteStrip locale={locale} />

      <PageHeader
        title={scenario.title}
        description={scenario.summary ?? undefined}
        backLink={{
          label: unit.title,
          href: localeHref(`/admin/learning/${unit.slug}`, locale),
        }}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          {
            label: copy.nav.learning,
            href: localeHref('/admin/learning', locale),
          },
          {
            label: unit.title,
            href: localeHref(`/admin/learning/${unit.slug}`, locale),
          },
          { label: scenario.title },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        status={<StatusBadge status={scenario.status} locale={locale} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {scenario.status !== 'published' ? (
              <Button
                type="button"
                disabled={!readiness.ready}
                onClick={() => setStatusConfirm('published')}
              >
                {copy.common.publishSynthetic}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStatusConfirm('draft')}
              >
                {copy.common.unpublishSynthetic}
              </Button>
            )}
            {scenario.status !== 'disabled' ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStatusConfirm('disabled')}
              >
                {copy.common.disableSynthetic}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStatusConfirm('draft')}
              >
                {copy.common.restoreDraftSynthetic}
              </Button>
            )}
            {isDraft ? (
              <Button
                type="button"
                variant="destructive"
                disabled={!canDeleteDraft}
                onClick={() => setStatusConfirm('delete')}
              >
                {copy.common.deleteDraft}
              </Button>
            ) : null}
          </div>
        }
      />

      <LecturerSyntheticBanner locale={locale} />
      <ActionFeedbackAlert feedback={feedback} error={actionError} />

      {!isDraft ? (
        <DemoNotice
          variant="unavailable"
          title={copy.common.lockedPublishedTitle}
          description={copy.common.lockedPublishedBody}
          locale={locale}
        />
      ) : null}

      <ReadinessPanel report={readiness} locale={locale} />

      <Tabs
        items={tabItems}
        defaultValue="overview"
        ariaLabel={copy.scenarioDetail.tabsLabel}
      />

      <ConfirmDialog
        open={statusConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setStatusConfirm(null);
        }}
        title={
          statusConfirm === 'published'
            ? copy.unitDetail.publishConfirmTitle
            : statusConfirm === 'disabled'
              ? copy.unitDetail.disableConfirmTitle
              : statusConfirm === 'delete'
                ? copy.unitDetail.deleteConfirmTitle
                : copy.unitDetail.unpublishConfirmTitle
        }
        description={
          statusConfirm === 'published'
            ? copy.unitDetail.publishConfirmDescription
            : statusConfirm === 'disabled'
              ? copy.unitDetail.disableConfirmDescription
              : statusConfirm === 'delete'
                ? copy.unitDetail.deleteConfirmDescription
                : copy.unitDetail.unpublishConfirmDescription
        }
        variant={statusConfirm === 'delete' ? 'destructive' : 'default'}
        locale={locale}
        onConfirm={handleConfirmStatus}
      />
    </div>
  );
}
