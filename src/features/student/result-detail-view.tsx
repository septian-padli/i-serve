'use client';

import Link from 'next/link';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import {
  toResultDetail,
  toSessionSummary,
  usePrototype,
} from '@/features/prototype';
import {
  DemoNotice,
  EmptyState,
  MetricGrid,
  PageHeader,
  SectionCard,
  StatusBadge,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getStudentUiCopy } from './student-copy';
import {
  assessmentStatusBadgeKind,
  findOwnResult,
  findOwnSession,
  findPublishedUnit,
  interactionStatusBadgeKind,
} from './student-helpers';

export function ResultDetailView({ sessionSlug }: { sessionSlug: string }) {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const { state } = usePrototype();

  const session = findOwnSession(
    state.sessions,
    state.activeUserSlug,
    sessionSlug,
  );
  const result = findOwnResult(
    state.results,
    state.activeUserSlug,
    sessionSlug,
  );

  if (!session) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={copy.resultDetail.notFoundTitle}
          breadcrumbs={[
            { label: copy.nav.home, href: localeHref('/app', locale) },
            {
              label: copy.nav.history,
              href: localeHref('/app/history', locale),
            },
            { label: copy.common.notFoundTitle },
          ]}
          backLink={{
            label: copy.common.backToHistory,
            href: localeHref('/app/history', locale),
          }}
        />
        <EmptyState
          title={copy.resultDetail.notFoundTitle}
          description={copy.resultDetail.notFoundDescription}
          action={
            <Button asChild size="sm">
              <Link href={localeHref('/app/history', locale)}>
                {copy.common.backToHistory}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const detail = result ? toResultDetail(result) : null;
  const summary = detail ? detail.session : toSessionSummary(session);
  const assessment = detail?.assessment ?? null;
  const publishedUnit = findPublishedUnit(state.units, summary.unitSlug);

  const assessmentStatus =
    assessment?.status ?? summary.status.assessmentStatus;
  const scoreValue =
    assessmentStatus === 'completed'
      ? (assessment?.finalScore ?? summary.finalScore)
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={summary.scenarioTitle}
        description={summary.unitTitle}
        breadcrumbs={[
          { label: copy.nav.home, href: localeHref('/app', locale) },
          { label: copy.nav.history, href: localeHref('/app/history', locale) },
          { label: summary.scenarioTitle },
        ]}
        backLink={{
          label: copy.common.backToHistory,
          href: localeHref('/app/history', locale),
        }}
        status={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              status={interactionStatusBadgeKind(
                summary.status.interactionStatus,
              )}
              label={
                copy.common.interactionStatuses[
                  summary.status.interactionStatus
                ]
              }
              locale={locale}
            />
            <StatusBadge
              status={assessmentStatusBadgeKind(assessmentStatus)}
              label={
                assessmentStatus
                  ? copy.common.assessmentStatuses[assessmentStatus]
                  : copy.common.noScore
              }
              locale={locale}
            />
          </div>
        }
        actions={
          publishedUnit ? (
            <Button asChild variant="outline" size="sm">
              <Link
                href={localeHref(`/app/learning/${publishedUnit.slug}`, locale)}
              >
                {copy.resultDetail.openUnitAction}
              </Link>
            </Button>
          ) : undefined
        }
      />

      <DemoNotice
        variant="synthetic"
        locale={locale}
        description={result?.illustrativeNote ?? undefined}
      />

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
        <SectionCard
          title={copy.resultDetail.assessmentTitle}
          badge={
            <Badge variant="outline">
              {copy.common.activityNames[summary.status.activityType]}
            </Badge>
          }
        >
          <div className="space-y-5">
            {summary.status.interactionStatus === 'cancelled' ||
            assessmentStatus === 'not_applicable' ? (
              <Alert
                variant="warning"
                title={copy.resultDetail.assessmentLabel}
              >
                <p>{copy.resultDetail.cancelledNotice}</p>
              </Alert>
            ) : null}

            {assessmentStatus === 'failed' ||
            summary.status.interactionStatus === 'failed' ? (
              <Alert
                variant="destructive"
                title={copy.resultDetail.assessmentLabel}
              >
                <p>{copy.resultDetail.failedNotice}</p>
              </Alert>
            ) : null}

            {assessmentStatus === 'withheld' ? (
              <Alert
                variant="warning"
                title={copy.resultDetail.assessmentLabel}
              >
                <p>{copy.resultDetail.withheldNotice}</p>
              </Alert>
            ) : null}

            {assessmentStatus === 'pending' ||
            assessmentStatus === 'processing' ? (
              <Alert variant="info" title={copy.resultDetail.assessmentLabel}>
                <p>{copy.resultDetail.pendingNotice}</p>
              </Alert>
            ) : null}

            <MetricGrid
              columns={3}
              items={[
                {
                  label: copy.resultDetail.scoreLabel,
                  value: scoreValue,
                  emptyValueLabel: copy.common.noScore,
                  tone: scoreValue !== null ? 'primary' : 'muted',
                  helperText:
                    scoreValue === '0'
                      ? copy.resultDetail.zeroScoreNote
                      : undefined,
                },
                {
                  label: copy.resultDetail.meanLabel,
                  value: assessment?.weightedMean ?? null,
                  emptyValueLabel: copy.resultDetail.unresolvedMetric,
                },
                {
                  label: copy.resultDetail.cefrLabel,
                  value: assessment?.cefrLevel ?? null,
                  emptyValueLabel: copy.resultDetail.unresolvedMetric,
                },
              ]}
            />

            <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-4">
              <h3 className="text-sm font-semibold text-foreground">
                {copy.resultDetail.feedbackTitle}
              </h3>
              <p className="text-sm leading-relaxed text-foreground">
                {assessment?.feedback ?? copy.resultDetail.feedbackUnavailable}
              </p>
              {assessment?.assessedAt ? (
                <p className="text-xs text-muted-foreground">
                  {copy.resultDetail.assessedAtLabel}:{' '}
                  {formatUtcTimestamp(assessment.assessedAt, locale)}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-foreground">
                {copy.resultDetail.dimensionsTitle}
              </h3>
              {assessment && assessment.dimensions.length > 0 ? (
                <div className="divide-y divide-border rounded-md border border-border bg-card">
                  {assessment.dimensions.map((dimension) => (
                    <div
                      key={dimension.criterionKey}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                    >
                      <div>
                        <p className="font-medium text-foreground">
                          {dimension.label}
                        </p>
                        {dimension.feedback ? (
                          <p className="text-xs text-muted-foreground">
                            {dimension.feedback}
                          </p>
                        ) : null}
                      </div>
                      <span className="font-semibold tabular-nums text-foreground">
                        {dimension.rating ?? dimension.evidenceStatus}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.resultDetail.dimensionsEmpty}
                </p>
              )}
            </div>
          </div>
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title={copy.resultDetail.contextTitle}>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-3 border-b border-border pb-2">
                <dt className="text-muted-foreground">
                  {copy.resultDetail.activityLabel}
                </dt>
                <dd className="font-medium text-foreground">
                  {copy.common.activityNames[summary.status.activityType]}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border pb-2">
                <dt className="text-muted-foreground">
                  {copy.resultDetail.unitLabel}
                </dt>
                <dd className="text-right font-medium text-foreground">
                  {summary.unitTitle}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border pb-2">
                <dt className="text-muted-foreground">
                  {copy.resultDetail.scenarioLabel}
                </dt>
                <dd className="text-right font-medium text-foreground">
                  {summary.scenarioTitle}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border pb-2">
                <dt className="text-muted-foreground">
                  {copy.resultDetail.endReasonLabel}
                </dt>
                <dd className="text-right font-medium text-foreground">
                  {summary.status.endReason
                    ? copy.common.endReasons[summary.status.endReason]
                    : copy.common.noScore}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border pb-2">
                <dt className="text-muted-foreground">
                  {copy.resultDetail.startedAtLabel}
                </dt>
                <dd className="text-right text-xs text-foreground">
                  {summary.status.startedAt
                    ? formatUtcTimestamp(summary.status.startedAt, locale)
                    : '-'}
                </dd>
              </div>
              <div className="flex justify-between gap-3 border-b border-border pb-2">
                <dt className="text-muted-foreground">
                  {copy.resultDetail.endedAtLabel}
                </dt>
                <dd className="text-right text-xs text-foreground">
                  {summary.status.endedAt
                    ? formatUtcTimestamp(summary.status.endedAt, locale)
                    : '-'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">
                  {copy.resultDetail.sessionRefLabel}
                </dt>
                <dd className="truncate font-mono text-xs text-muted-foreground">
                  {summary.status.sessionSlug}
                </dd>
              </div>
            </dl>
          </SectionCard>

          {detail ? (
            <SectionCard title={copy.resultDetail.versionsTitle}>
              <dl className="space-y-2 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">
                    {copy.resultDetail.unitVersionLabel}
                  </dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    v{detail.versions.unitVersion}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">
                    {copy.resultDetail.scenarioVersionLabel}
                  </dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    v{detail.versions.scenarioVersion}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">
                    {copy.resultDetail.configVersionLabel}
                  </dt>
                  <dd className="font-semibold tabular-nums text-foreground">
                    v{detail.versions.configurationVersion}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5 pt-1">
                  <dt className="text-muted-foreground">
                    {copy.resultDetail.rubricPinLabel}
                  </dt>
                  <dd className="break-all font-mono text-[11px] text-foreground">
                    {detail.versions.rubricVersionId}
                  </dd>
                </div>
                <div className="flex flex-col gap-0.5">
                  <dt className="text-muted-foreground">
                    {copy.resultDetail.aiPinLabel}
                  </dt>
                  <dd className="break-all font-mono text-[11px] text-foreground">
                    {detail.versions.aiConfigurationVersionId}
                  </dd>
                </div>
              </dl>
            </SectionCard>
          ) : null}
        </div>
      </div>

      {detail && detail.activityQuestions.length > 0 ? (
        <SectionCard title={copy.resultDetail.questionsTitle}>
          <ol className="divide-y divide-border rounded-lg border border-border bg-card">
            {detail.activityQuestions.map((slot) => (
              <li
                key={slot.position}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {copy.resultDetail.questionSlotLabel(slot.position)}
                  </p>
                  <p className="text-sm font-medium text-foreground">
                    {slot.questionText ?? copy.resultDetail.questionTextHidden}
                  </p>
                </div>
                <StatusBadge
                  status={
                    slot.acceptedSubmissionNo !== null ? 'completed' : 'pending'
                  }
                  label={
                    slot.acceptedSubmissionNo !== null
                      ? copy.resultDetail.submissionAccepted
                      : copy.common.assessmentStatuses.pending
                  }
                  locale={locale}
                />
              </li>
            ))}
          </ol>
        </SectionCard>
      ) : null}

      {detail && detail.vocabItems.length > 0 ? (
        <SectionCard title={copy.resultDetail.vocabTitle}>
          <ol className="divide-y divide-border rounded-lg border border-border bg-card">
            {detail.vocabItems.map((item) => (
              <li
                key={item.position}
                className="flex flex-wrap items-center justify-between gap-3 p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">
                      {copy.vocab.textKindLabels[item.textKind]}
                    </Badge>
                    <span lang="en" className="font-semibold text-foreground">
                      {item.referenceText}
                    </span>
                  </div>
                </div>
                <StatusBadge
                  status={item.status === 'passed' ? 'completed' : 'pending'}
                  label={copy.resultDetail.vocabStatusLabels[item.status]}
                  locale={locale}
                />
              </li>
            ))}
          </ol>
        </SectionCard>
      ) : null}
    </div>
  );
}
