'use client';

import * as React from 'react';
import Link from 'next/link';
import { cardVariants } from '@/components/ui/card';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  evaluateUnitReadiness,
  usePrototypeActions,
  useScenarios,
  useSessions,
  useUnit,
  type PrototypeObjective,
  type PrototypeScenario,
} from '@/features/prototype';
import {
  ConfirmDialog,
  DataTable,
  DemoNotice,
  EmptyState,
  ErrorState,
  MetricGrid,
  PageHeader,
  RichTextContent,
  SectionCard,
  StatusBadge,
  type DataTableColumn,
  type RichTextDocument,
  type StatCardProps,
} from '@/components/patterns';
import { RichTextEditor } from '@/components/patterns/rich-text-editor';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/ui/cn';
import { getLecturerCopy } from './copy';
import { ActionFeedbackAlert, ReadinessPanel } from './shared';

export function UnitDetail({ unitSlug }: { unitSlug: string }) {
  const router = useRouter();
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);
  const unit = useUnit(unitSlug);
  const unitScenarios = useScenarios(unitSlug);
  const sessions = useSessions();
  const actions = usePrototypeActions();

  const [title, setTitle] = React.useState(unit?.title ?? '');
  const [summary, setSummary] = React.useState(unit?.summary ?? '');
  const [objectives, setObjectives] = React.useState<PrototypeObjective[]>(
    unit?.objectives ? [...unit.objectives] : [],
  );
  const [newObjective, setNewObjective] = React.useState('');
  const [material, setMaterial] = React.useState<RichTextDocument>(
    unit?.material ?? { type: 'doc', content: [] },
  );

  const [titleError, setTitleError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [statusConfirm, setStatusConfirm] = React.useState<
    'published' | 'draft' | 'disabled' | 'delete' | null
  >(null);

  if (!unit) {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.unitDetail.notFoundTitle}
          description={copy.unitDetail.notFoundDescription}
          action={
            <Button asChild variant="outline">
              <Link href={localeHref('/admin/learning', locale)}>
                {copy.nav.backToLearning}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const isDraft = unit.status === 'draft';
  const unitSessions = sessions.filter(
    (session) => session.unitSlug === unit.slug,
  );
  const readiness = evaluateUnitReadiness(unit, unitScenarios);
  const canDeleteDraft = isDraft && unitSessions.length === 0;

  const statsItems: StatCardProps[] = [
    {
      label: locale === 'id' ? 'Total sesi' : 'Total sessions',
      value: unitSessions.length,
    },
    {
      label: locale === 'id' ? 'Sesi berskor' : 'Scored sessions',
      value: unitSessions.filter((s) => s.finalScore !== null).length,
    },
    {
      label: 'AI Conversation',
      value: unitSessions.filter((s) => s.activityType === 'conversation')
        .length,
      tone: 'primary',
    },
    {
      label: 'AI Activity',
      value: unitSessions.filter((s) => s.activityType === 'activity').length,
      tone: 'secondary',
    },
    {
      label: 'Vocab Focus',
      value: unitSessions.filter((s) => s.activityType === 'vocab_focus')
        .length,
      tone: 'muted',
    },
    {
      label: locale === 'id' ? 'Tanpa skor' : 'Not scored',
      value: unitSessions.filter((s) => s.finalScore === null).length,
      tone: 'muted',
    },
  ];

  const renderScenarioActivities = (scenario: PrototypeScenario) => {
    const active = scenario.activities
      .filter((item) => item.available)
      .map((item) => copy.scenarioDetail.activityLabels[item.activityType]);
    if (active.length === 0) {
      return (
        <span className="text-sm text-muted-foreground">
          {copy.common.notSet}
        </span>
      );
    }
    return (
      <div className="flex flex-wrap gap-1.5">
        {active.map((label) => (
          <Badge key={label} variant="neutral" className="font-normal">
            {label}
          </Badge>
        ))}
      </div>
    );
  };

  const renderScenarioCard = (scenario: PrototypeScenario) => {
    const eligibleQuestions = scenario.questions.filter(
      (q) => q.eligible,
    ).length;
    return (
      <article className={cn(cardVariants(), 'p-4')}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <Link
              href={localeHref(
                `/admin/learning/${unit.slug}/scenarios/${scenario.slug}`,
                locale,
              )}
              className="inline-flex min-h-11 items-center text-base font-semibold leading-tight text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {scenario.title}
            </Link>
            <p className="break-words text-xs text-muted-foreground">
              {scenario.slug}
            </p>
          </div>
          <StatusBadge
            status={scenario.status}
            locale={locale}
            className="shrink-0"
          />
        </div>

        <div className="mt-3 space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            {copy.unitDetail.scenarioColumns.activities}
          </p>
          {renderScenarioActivities(scenario)}
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-3">
          <div className="space-y-0.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.unitDetail.scenarioColumns.questions}
            </dt>
            <dd className="text-sm font-semibold tabular-nums text-foreground">
              {eligibleQuestions} / 5
            </dd>
          </div>
          <div className="space-y-0.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.unitDetail.scenarioColumns.vocab}
            </dt>
            <dd className="text-sm font-semibold tabular-nums text-foreground">
              {scenario.vocabReferences.length}
            </dd>
          </div>
        </dl>

        <Button asChild variant="outline" className="mt-4 w-full">
          <Link
            href={localeHref(
              `/admin/learning/${unit.slug}/scenarios/${scenario.slug}`,
              locale,
            )}
          >
            {copy.unitDetail.manageScenario}
          </Link>
        </Button>
      </article>
    );
  };

  const scenarioColumns: DataTableColumn<PrototypeScenario>[] = [
    {
      id: 'scenario',
      header: copy.unitDetail.scenarioColumns.scenario,
      isRowHeader: true,
      cell: (scenario) => (
        <div className="space-y-0.5">
          <Link
            href={localeHref(
              `/admin/learning/${unit.slug}/scenarios/${scenario.slug}`,
              locale,
            )}
            className="inline-flex min-h-11 min-w-11 items-center font-semibold text-foreground underline-offset-4 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring md:min-h-0 md:min-w-0"
          >
            {scenario.title}
          </Link>
          <p className="text-xs text-muted-foreground">{scenario.slug}</p>
        </div>
      ),
    },
    {
      id: 'status',
      header: copy.unitDetail.scenarioColumns.status,
      cell: (scenario) => (
        <StatusBadge status={scenario.status} locale={locale} />
      ),
    },
    {
      id: 'activities',
      header: copy.unitDetail.scenarioColumns.activities,
      cell: (scenario) => renderScenarioActivities(scenario),
    },
    {
      id: 'questions',
      header: copy.unitDetail.scenarioColumns.questions,
      align: 'right',
      cell: (scenario) =>
        `${scenario.questions.filter((q) => q.eligible).length} / 5`,
    },
    {
      id: 'vocab',
      header: copy.unitDetail.scenarioColumns.vocab,
      align: 'right',
      cell: (scenario) => scenario.vocabReferences.length,
    },
    {
      id: 'action',
      header: copy.unitDetail.scenarioColumns.action,
      align: 'right',
      cell: (scenario) => (
        <Button asChild variant="outline" size="sm">
          <Link
            href={localeHref(
              `/admin/learning/${unit.slug}/scenarios/${scenario.slug}`,
              locale,
            )}
          >
            {copy.unitDetail.manageScenario}
          </Link>
        </Button>
      ),
    },
  ];

  const handleSaveDraft = (event: React.FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setActionError(null);

    if (!title.trim()) {
      setTitleError(copy.unitCreate.validationTitleRequired);
      return;
    }

    const outcome = actions.updateUnitDraft(unit.slug, {
      title: title.trim(),
      summary: summary.trim() ? summary.trim() : null,
      objectives: objectives
        .map((item) => ({ ...item, text: item.text.trim() }))
        .filter((item) => item.text.length > 0),
      material,
    });

    if (!outcome.ok) {
      setActionError(
        `${copy.common.errorPrefix}: ${outcome.reason ?? 'error'}`,
      );
      return;
    }
    setFeedback(copy.common.savedFeedback);
  };

  const handleAddObjective = () => {
    const trimmed = newObjective.trim();
    if (!trimmed) return;
    setObjectives((prev) => [
      ...prev,
      {
        key: `obj-${prev.length + 1}-${Date.now().toString(36)}`,
        text: trimmed,
      },
    ]);
    setNewObjective('');
  };

  const handleConfirmAction = () => {
    setFeedback(null);
    setActionError(null);
    if (!statusConfirm) return;

    if (statusConfirm === 'delete') {
      const outcome = actions.deleteUnitDraft(unit.slug);
      setStatusConfirm(null);
      if (!outcome.ok) {
        setActionError(copy.unitDetail.deleteBlockedWithSessions);
        return;
      }
      router.push(localeHref('/admin/learning', locale));
      return;
    }

    const outcome = actions.setUnitStatus(unit.slug, statusConfirm);
    setStatusConfirm(null);
    if (!outcome.ok) {
      setActionError(copy.common.readinessBlocked);
      return;
    }
    setFeedback(copy.common.statusUpdatedFeedback);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={unit.title}
        description={unit.summary ?? undefined}
        backLink={{
          label: copy.nav.backToLearning,
          href: localeHref('/admin/learning', locale),
        }}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          {
            label: copy.nav.learning,
            href: localeHref('/admin/learning', locale),
          },
          { label: unit.title },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        status={<StatusBadge status={unit.status} locale={locale} />}
        actions={
          <div
            role="group"
            aria-label={copy.learning.columns.status}
            className="flex flex-wrap items-center gap-2"
          >
            {unit.status !== 'published' ? (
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
            {unit.status !== 'disabled' ? (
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
              <>
                <span
                  aria-hidden="true"
                  className="hidden h-6 w-px bg-border sm:block"
                />
                <Button
                  type="button"
                  variant="destructive"
                  disabled={!canDeleteDraft}
                  onClick={() => setStatusConfirm('delete')}
                >
                  {copy.common.deleteDraft}
                </Button>
              </>
            ) : null}
          </div>
        }
      />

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

      <form onSubmit={handleSaveDraft} className="space-y-6" noValidate>
        <SectionCard
          title={copy.unitDetail.infoTitle}
          badge={
            <span className="text-xs font-medium text-muted-foreground">
              v{unit.version} ({unit.slug})
            </span>
          }
        >
          <div className="space-y-6">
            {isDraft ? (
              <div className="space-y-4">
                <FormField
                  id="unit-detail-title"
                  label={copy.unitCreate.titleLabel}
                  required
                  requiredText={locale === 'id' ? 'Wajib diisi' : 'Required'}
                  error={titleError}
                >
                  {(fieldProps) => (
                    <Input
                      {...fieldProps}
                      value={title}
                      onChange={(event) => {
                        setTitle(event.target.value);
                        setTitleError(null);
                      }}
                    />
                  )}
                </FormField>

                <FormField
                  id="unit-detail-summary"
                  label={copy.unitCreate.summaryLabel}
                >
                  {(fieldProps) => (
                    <Textarea
                      {...fieldProps}
                      rows={3}
                      value={summary}
                      onChange={(event) => {
                        setSummary(event.target.value);
                      }}
                    />
                  )}
                </FormField>
              </div>
            ) : null}

            <div
              className={cn(
                'space-y-3',
                isDraft && 'border-t border-border pt-5',
              )}
            >
              <h3 className="text-sm font-semibold text-foreground">
                {copy.unitCreate.objectivesTitle}
              </h3>

              {isDraft ? (
                <>
                  {objectives.map((objective, idx) => (
                    <div key={objective.key} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="w-5 shrink-0 pt-3 text-right text-xs font-medium tabular-nums text-muted-foreground"
                      >
                        {idx + 1}
                      </span>
                      <Input
                        className="min-w-0 flex-1"
                        aria-label={`${copy.unitCreate.objectivesTitle} ${idx + 1}`}
                        value={objective.text}
                        onChange={(event) => {
                          setObjectives((prev) =>
                            prev.map((item) =>
                              item.key === objective.key
                                ? { ...item, text: event.target.value }
                                : item,
                            ),
                          );
                        }}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`${copy.common.removeItem} ${idx + 1}`}
                        className="shrink-0 text-muted-foreground hover:text-destructive-subtle-foreground"
                        onClick={() => {
                          setObjectives((prev) =>
                            prev.filter((item) => item.key !== objective.key),
                          );
                        }}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}

                  <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
                    <Input
                      className="min-w-0 flex-1"
                      aria-label={copy.unitCreate.objectivePlaceholder}
                      value={newObjective}
                      onChange={(event) => setNewObjective(event.target.value)}
                      placeholder={copy.unitCreate.objectivePlaceholder}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      className="shrink-0"
                      onClick={handleAddObjective}
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      <span>{copy.unitCreate.addObjective}</span>
                    </Button>
                  </div>
                </>
              ) : unit.objectives.length > 0 ? (
                <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-foreground">
                  {unit.objectives.map((objective) => (
                    <li key={objective.key}>{objective.text}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm leading-relaxed text-muted-foreground">
                  {copy.readinessIssues.no_objectives}
                </p>
              )}
            </div>

            <div className="space-y-2 border-t border-border pt-5">
              <h3 className="text-sm font-semibold text-foreground">
                {copy.unitCreate.materialsTitle}
              </h3>
              <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
                {copy.unitCreate.materialsDescription}
              </p>

              {isDraft ? (
                <RichTextEditor
                  id="unit-detail-material"
                  label={copy.unitCreate.materialLabel}
                  value={material}
                  onChange={setMaterial}
                  locale={locale}
                />
              ) : (
                <div className={cn(cardVariants(), 'p-4 sm:p-5')}>
                  <RichTextContent
                    document={unit.material}
                    baseHeadingLevel={3}
                    locale={locale}
                    emptyFallback={
                      <p className="text-sm text-muted-foreground">
                        {copy.common.notSet}
                      </p>
                    }
                  />
                </div>
              )}
            </div>

            {isDraft ? (
              <div className="flex flex-col-reverse gap-3 border-t border-border pt-5 sm:flex-row sm:justify-end">
                <Button type="submit" className="w-full sm:w-auto">
                  {copy.common.saveDraft}
                </Button>
              </div>
            ) : null}
          </div>
        </SectionCard>
      </form>

      <SectionCard
        title={copy.unitDetail.scenariosTitle}
        description={copy.unitDetail.scenariosDescription}
        actions={
          <Button asChild size="sm">
            <Link
              href={localeHref(
                `/admin/learning/${unit.slug}/scenarios/create`,
                locale,
              )}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>{copy.unitDetail.createScenarioCta}</span>
            </Link>
          </Button>
        }
      >
        <DataTable
          columns={scenarioColumns}
          rows={unitScenarios}
          getRowKey={(scenario) => scenario.slug}
          caption={copy.unitDetail.scenariosTitle}
          mobileLayout="cards"
          mobileRender={renderScenarioCard}
          locale={locale}
          emptyState={
            <EmptyState
              title={copy.unitDetail.noScenariosTitle}
              description={copy.unitDetail.noScenariosDescription}
              action={
                <Button asChild>
                  <Link
                    href={localeHref(
                      `/admin/learning/${unit.slug}/scenarios/create`,
                      locale,
                    )}
                  >
                    {copy.unitDetail.createScenarioCta}
                  </Link>
                </Button>
              }
            />
          }
        />
      </SectionCard>

      <SectionCard
        title={copy.unitDetail.statsTitle}
        description={copy.unitDetail.statsDescription}
      >
        <MetricGrid items={statsItems} columns={6} />
      </SectionCard>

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
        onConfirm={handleConfirmAction}
      />
    </div>
  );
}
