'use client';

import * as React from 'react';
import Link from 'next/link';
import type {
  AssessmentStatus,
  LecturerResultDetail as LecturerResultDetailDto,
} from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ActivityTypeBadge,
  formatUtcTimestamp,
} from '@/features/dashboard/dashboard-shared';
import { ApiProblemError, m06Client } from '@/features/results/api-client';
import {
  ErrorState,
  LoadingState,
  MetricGrid,
  PageHeader,
  SectionCard,
  StatusBadge,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getLecturerCopy } from './copy';

function assessmentStatusKind(status: AssessmentStatus | null) {
  switch (status) {
    case 'completed':
      return 'completed' as const;
    case 'withheld':
      return 'withheld' as const;
    case 'failed':
      return 'failed' as const;
    case 'pending':
      return 'pending' as const;
    case 'processing':
      return 'processing' as const;
    case null:
    case 'not_applicable':
    default:
      return 'unavailable' as const;
  }
}

export function ResultDetail({ sessionSlug }: { sessionSlug: string }) {
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  const [detail, setDetail] = React.useState<LecturerResultDetailDto | null>(
    null,
  );
  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'not_found' | 'error'
  >('loading');
  const [reloadNonce, setReloadNonce] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoadState('loading');
      try {
        const res = await m06Client.getLecturerResult(sessionSlug);
        if (cancelled) return;
        setDetail(res);
        setLoadState('ready');
      } catch (err) {
        if (cancelled) return;
        if (
          err instanceof ApiProblemError &&
          (err.status === 404 || err.status === 400)
        ) {
          setDetail(null);
          setLoadState('not_found');
        } else {
          setLoadState('error');
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [sessionSlug, reloadNonce]);

  if (loadState === 'loading') {
    return (
      <LoadingState
        label={
          locale === 'id'
            ? 'Memuat detail hasil...'
            : 'Loading result detail...'
        }
      />
    );
  }

  if (loadState === 'error') {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.common.errorPrefix}
          description={copy.resultDetail.notFoundDescription}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
      </div>
    );
  }

  if (loadState === 'not_found' || !detail) {
    return (
      <div className="space-y-6">
        <ErrorState
          title={copy.resultDetail.notFoundTitle}
          description={copy.resultDetail.notFoundDescription}
          action={
            <Button asChild variant="outline">
              <Link href={localeHref('/admin/results', locale)}>
                {copy.nav.backToResults}
              </Link>
            </Button>
          }
        />
      </div>
    );
  }

  const { studentSlug, studentName, result } = detail;
  const { session, assessment, versions, provenance } = result;
  const status = session.status;
  const assessmentStatus = assessment?.status ?? status.assessmentStatus;
  const feedbackStatus = assessment?.feedbackStatus ?? status.feedbackStatus;
  const finalScore = assessment?.finalScore ?? session.finalScore;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${session.unitTitle}: ${session.scenarioTitle}`}
        backLink={{
          label: copy.nav.backToResults,
          href: localeHref('/admin/results', locale),
        }}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          {
            label: copy.nav.results,
            href: localeHref('/admin/results', locale),
          },
          { label: status.sessionSlug },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
      />

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
        <div className="min-w-0 space-y-6">
          <SectionCard
            title={copy.resultDetail.assessmentCardTitle}
            badge={
              <StatusBadge
                status={assessmentStatusKind(assessmentStatus)}
                label={
                  assessmentStatus === 'not_applicable'
                    ? copy.common.noScoreRecorded
                    : undefined
                }
                locale={locale}
              />
            }
          >
            <div className="space-y-5">
              <div className="grid gap-5 sm:grid-cols-[minmax(0,13.5rem)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-1.5 sm:border-r sm:border-border sm:pr-5">
                  <p className="text-xs font-medium text-muted-foreground">
                    {copy.resultDetail.scoreLabel}
                  </p>
                  {finalScore !== null ? (
                    <p className="text-3xl font-bold leading-none tracking-tight tabular-nums text-foreground">
                      {finalScore}
                    </p>
                  ) : (
                    <p className="text-base font-semibold leading-snug text-muted-foreground sm:text-lg">
                      {copy.common.noScoreRecorded}
                    </p>
                  )}
                  {assessment?.cefrLevel ? (
                    <p className="pt-0.5 text-xs font-semibold text-foreground">
                      CEFR: {assessment.cefrLevel}
                    </p>
                  ) : null}
                  {finalScore === null ? (
                    <p className="pt-0.5 text-xs leading-relaxed text-muted-foreground">
                      {copy.resultDetail.scoreClearedNote}
                    </p>
                  ) : null}
                </div>

                <div className="min-w-0 space-y-1.5 border-t border-border pt-4 sm:border-t-0 sm:pt-0">
                  <p className="text-xs font-medium text-muted-foreground">
                    {copy.resultDetail.feedbackLabel}
                  </p>
                  <p
                    className={
                      assessment?.feedback
                        ? 'text-sm leading-relaxed break-words text-foreground'
                        : 'text-sm leading-relaxed text-muted-foreground'
                    }
                  >
                    {assessment?.feedback ?? copy.resultDetail.noFeedback}
                  </p>
                </div>
              </div>

              {assessment && assessment.dimensions.length > 0 ? (
                <div className="grid gap-3 border-t border-border pt-5 sm:grid-cols-2">
                  {assessment.dimensions.map((dim) => (
                    <div
                      key={dim.criterionKey}
                      className="rounded-lg border border-border bg-card p-3 text-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-foreground">
                          {dim.label}
                        </span>
                        <Badge variant="neutral">
                          {dim.evidenceStatus === 'rated' && dim.rating !== null
                            ? dim.rating
                            : dim.evidenceStatus.toUpperCase()}
                        </Badge>
                      </div>
                      {dim.feedback ? (
                        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                          {dim.feedback}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </SectionCard>

          <SectionCard title={copy.resultDetail.versionsTitle}>
            <div className="space-y-4">
              <dl className="grid grid-cols-1 gap-3 min-[400px]:grid-cols-3">
                <div className="rounded-md border border-border bg-muted/30 px-3 py-2.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {copy.resultDetail.unitVersionLabel}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    v{versions.unitVersion}
                  </dd>
                </div>
                <div className="rounded-md border border-border bg-muted/30 px-3 py-2.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {copy.resultDetail.scenarioVersionLabel}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    v{versions.scenarioVersion}
                  </dd>
                </div>
                <div className="rounded-md border border-border bg-muted/30 px-3 py-2.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {copy.resultDetail.configVersionLabel}
                  </dt>
                  <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                    v{versions.configurationVersion}
                  </dd>
                </div>
              </dl>

              <dl className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-1">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {copy.resultDetail.rubricVersionLabel}
                  </dt>
                  <dd className="font-mono text-xs leading-relaxed break-all text-foreground">
                    {versions.rubricVersionId ?? copy.common.notSet}
                  </dd>
                </div>
                <div className="min-w-0 space-y-1">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {copy.resultDetail.aiConfigVersionLabel}
                  </dt>
                  <dd className="font-mono text-xs leading-relaxed break-all text-foreground">
                    {versions.aiConfigurationVersionId}
                  </dd>
                </div>
              </dl>

              {provenance ? (
                <p className="border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
                  {provenance.rubricLabel} (v{provenance.rubricVersion}, AI v
                  {provenance.aiConfigurationVersion})
                </p>
              ) : null}
            </div>
          </SectionCard>
        </div>

        <div className="min-w-0 space-y-6">
          <SectionCard
            title={copy.resultDetail.studentCardTitle}
            actions={
              <Button asChild variant="outline" size="sm">
                <Link href={localeHref(`/admin/users/${studentSlug}`, locale)}>
                  {copy.resultDetail.inspectStudentAction}
                </Link>
              </Button>
            }
          >
            <dl className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-0.5">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.users.columns.name}
                </dt>
                <dd className="font-semibold leading-snug break-words text-foreground">
                  {studentName}
                </dd>
              </div>
              <div className="min-w-0 space-y-0.5">
                <dt className="text-xs font-medium text-muted-foreground">
                  Slug
                </dt>
                <dd className="font-mono text-xs leading-relaxed break-all text-muted-foreground">
                  {studentSlug}
                </dd>
              </div>
            </dl>
          </SectionCard>

          <SectionCard title={copy.resultDetail.sessionOverviewTitle}>
            <dl className="divide-y divide-border">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.results.activityFilterLabel}
                </dt>
                <dd>
                  <ActivityTypeBadge
                    locale={locale}
                    activityType={status.activityType}
                  />
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.interactionLabel}
                </dt>
                <dd>
                  <StatusBadge
                    status={
                      status.interactionStatus === 'created'
                        ? 'pending'
                        : status.interactionStatus
                    }
                    label={
                      status.interactionStatus === 'created'
                        ? locale === 'id'
                          ? 'Dibuat'
                          : 'Created'
                        : undefined
                    }
                    locale={locale}
                  />
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.assessmentLabel}
                </dt>
                <dd>
                  <StatusBadge
                    status={assessmentStatusKind(assessmentStatus)}
                    label={
                      assessmentStatus === 'not_applicable'
                        ? copy.common.noScoreRecorded
                        : undefined
                    }
                    locale={locale}
                  />
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.feedbackStatusLabel}
                </dt>
                <dd>
                  <StatusBadge
                    status={
                      feedbackStatus === null ||
                      feedbackStatus === 'not_applicable'
                        ? 'unavailable'
                        : feedbackStatus
                    }
                    locale={locale}
                  />
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.endReasonLabel}
                </dt>
                <dd className="text-sm text-foreground">
                  {status.endReason ?? copy.common.notSet}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.startedAtLabel}
                </dt>
                <dd className="text-xs text-muted-foreground">
                  {status.startedAt
                    ? formatUtcTimestamp(status.startedAt, locale)
                    : copy.common.notSet}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.resultDetail.endedAtLabel}
                </dt>
                <dd className="text-xs text-muted-foreground">
                  {status.endedAt
                    ? formatUtcTimestamp(status.endedAt, locale)
                    : copy.common.notSet}
                </dd>
              </div>
            </dl>
          </SectionCard>
        </div>
      </div>

      {result.speechMetrics.length > 0 ? (
        <SectionCard title={copy.resultDetail.speechEvidenceTitle}>
          <ul className="space-y-4">
            {result.speechMetrics.map((speech, index) => (
              <li
                key={`${speech.source.kind}-${index}`}
                className="rounded-lg border border-border p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <Badge variant="outline">
                    {copy.resultDetail.speechStatusLabels[speech.status] ??
                      speech.status}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    {speech.locale}
                  </span>
                </div>
                {speech.metrics ? (
                  <MetricGrid
                    columns={4}
                    items={[
                      {
                        label: copy.resultDetail.accuracyLabel,
                        value: speech.metrics.accuracyScore,
                        emptyValueLabel: copy.common.notSet,
                      },
                      {
                        label: copy.resultDetail.fluencyLabel,
                        value: speech.metrics.fluencyScore,
                        emptyValueLabel: copy.common.notSet,
                      },
                      {
                        label: copy.resultDetail.completenessLabel,
                        value: speech.metrics.completenessScore,
                        emptyValueLabel: copy.common.notSet,
                      },
                      {
                        label: copy.resultDetail.pronunciationLabel,
                        value: speech.metrics.pronunciationScore,
                        emptyValueLabel: copy.common.notSet,
                      },
                    ]}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      {result.activityQuestions.length > 0 ? (
        <SectionCard
          title={copy.resultDetail.questionsTitle}
          badge={
            <Badge variant="neutral">{result.activityQuestions.length}</Badge>
          }
        >
          <ul className="divide-y divide-border rounded-lg border border-border">
            {result.activityQuestions.map((item) => (
              <li
                key={item.position}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <span className="min-w-0 font-medium text-foreground">
                  {item.position}.{' '}
                  {item.questionText ?? copy.resultDetail.questionTextHidden}
                </span>
                <StatusBadge
                  status={
                    item.acceptedSubmissionNo !== null ? 'completed' : 'pending'
                  }
                  locale={locale}
                />
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      {result.vocabItems.length > 0 ? (
        <SectionCard
          title={copy.resultDetail.vocabTitle}
          badge={<Badge variant="neutral">{result.vocabItems.length}</Badge>}
        >
          <ul className="divide-y divide-border rounded-lg border border-border">
            {result.vocabItems.map((item) => (
              <li
                key={item.position}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <span className="min-w-0 font-medium text-foreground">
                  {item.position}. {item.referenceText} ({item.textKind})
                </span>
                <StatusBadge
                  status={item.status === 'passed' ? 'completed' : 'pending'}
                  locale={locale}
                />
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}
    </div>
  );
}
