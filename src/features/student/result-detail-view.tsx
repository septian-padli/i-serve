'use client';

import * as React from 'react';
import Link from 'next/link';
import type { ResultDetail } from '@/contracts/dto';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import { ApiProblemError, m03Client } from '@/features/conversation/api-client';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MetricGrid,
  PageHeader,
  SectionCard,
  StatusBadge,
  type StatusBadgeKind,
} from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { ActivityBadge } from '@/components/patterns/activity-badge';
import { Button } from '@/components/ui/button';
import { getStudentUiCopy } from './student-copy';
import {
  assessmentStatusBadgeKind,
  interactionStatusBadgeKind,
} from './student-helpers';

type VocabStatus =
  'pending' | 'in_progress' | 'passed' | 'exhausted' | 'failed' | 'skipped';

const VOCAB_STATUS_BADGE_KIND: Record<VocabStatus, StatusBadgeKind> = {
  pending: 'pending',
  in_progress: 'in_progress',
  passed: 'completed',
  exhausted: 'withheld',
  failed: 'failed',
  skipped: 'unavailable',
};

export function ResultDetailView({
  sessionSlug,
  initialDetail,
}: {
  sessionSlug: string;
  initialDetail?: ResultDetail | null;
}) {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);

  const [detail, setDetail] = React.useState<ResultDetail | null>(
    initialDetail ?? null,
  );
  const [loadState, setLoadState] = React.useState<
    'loading' | 'ready' | 'not_found' | 'error'
  >(
    initialDetail === undefined
      ? 'loading'
      : initialDetail === null
        ? 'not_found'
        : 'ready',
  );
  const [reloadNonce, setReloadNonce] = React.useState(0);

  React.useEffect(() => {
    if (initialDetail !== undefined) return;
    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;

    async function load() {
      setLoadState('loading');
      try {
        const fetched = await m03Client.getResult(sessionSlug);
        if (cancelled) return;
        setDetail(fetched);
        setLoadState('ready');

        const isPending =
          fetched.session.status.interactionStatus === 'finished' &&
          (fetched.assessment === null ||
            fetched.assessment.status === 'pending' ||
            fetched.assessment.status === 'processing');

        if (isPending) {
          const schedulePoll = (delayMs: number) => {
            pollTimer = setTimeout(async () => {
              if (cancelled) return;
              try {
                const { data: status } =
                  await m03Client.getSessionStatus(sessionSlug);
                if (cancelled) return;
                if (
                  status.assessmentStatus === 'completed' ||
                  status.assessmentStatus === 'withheld' ||
                  status.assessmentStatus === 'failed'
                ) {
                  const updated = await m03Client.getResult(sessionSlug);
                  if (!cancelled) setDetail(updated);
                  return;
                }
                if (status.pollAfterMs !== null) {
                  schedulePoll(status.pollAfterMs);
                }
              } catch {
                schedulePoll(2000);
              }
            }, delayMs);
          };
          schedulePoll(fetched.session.status.pollAfterMs ?? 1200);
        }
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
      if (pollTimer !== null) clearTimeout(pollTimer);
    };
  }, [sessionSlug, reloadNonce, initialDetail]);

  if (loadState === 'loading') {
    return (
      <div className="space-y-6">
        <PageHeader
          title={copy.resultDetail.titleFallback}
          breadcrumbs={[
            { label: copy.nav.home, href: localeHref('/app', locale) },
            {
              label: copy.nav.history,
              href: localeHref('/app/history', locale),
            },
            { label: sessionSlug },
          ]}
          backLink={{
            label: copy.common.backToHistory,
            href: localeHref('/app/history', locale),
          }}
        />
        <LoadingState label={copy.learning.loadingLabel} />
      </div>
    );
  }

  if (loadState === 'error') {
    return (
      <div className="space-y-6">
        <PageHeader
          title={copy.resultDetail.titleFallback}
          breadcrumbs={[
            { label: copy.nav.home, href: localeHref('/app', locale) },
            {
              label: copy.nav.history,
              href: localeHref('/app/history', locale),
            },
            { label: sessionSlug },
          ]}
          backLink={{
            label: copy.common.backToHistory,
            href: localeHref('/app/history', locale),
          }}
        />
        <ErrorState
          title={copy.learning.errorTitle}
          description={copy.learning.errorDescription}
          onRetry={() => setReloadNonce((n) => n + 1)}
        />
      </div>
    );
  }

  if (loadState === 'not_found' || !detail) {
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

  const summary = detail.session;
  const assessment = detail.assessment;

  const assessmentStatus =
    assessment?.status ?? summary.status.assessmentStatus;
  const scoreValue =
    assessmentStatus === 'completed'
      ? (assessment?.finalScore ?? summary.finalScore)
      : null;
  const isNumericZero =
    scoreValue !== null && scoreValue.trim() !== '' && Number(scoreValue) === 0;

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
          <Button asChild variant="outline" size="sm">
            <Link
              href={localeHref(`/app/learning/${summary.unitSlug}`, locale)}
            >
              {copy.resultDetail.openUnitAction}
            </Link>
          </Button>
        }
      />

      <SectionCard
        title={copy.resultDetail.assessmentTitle}
        badge={
          <ActivityBadge activityType={summary.status.activityType}>
            {copy.common.activityNames[summary.status.activityType]}
          </ActivityBadge>
        }
      >
        <div className="space-y-5">
          {summary.status.interactionStatus === 'cancelled' ||
          assessmentStatus === 'not_applicable' ? (
            <Alert variant="warning" title={copy.resultDetail.assessmentLabel}>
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
            <Alert variant="warning" title={copy.resultDetail.assessmentLabel}>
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
                helperText: isNumericZero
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

          {assessment?.assessedAt ? (
            <p className="border-t border-border pt-3 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">
                {copy.resultDetail.assessedAtLabel}:
              </span>{' '}
              <time dateTime={assessment.assessedAt}>
                {formatUtcTimestamp(assessment.assessedAt, locale)}
              </time>
            </p>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard title={copy.resultDetail.contextTitle}>
        <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.resultDetail.activityLabel}
            </dt>
            <dd className="break-words font-medium text-foreground">
              {copy.common.activityNames[summary.status.activityType]}
            </dd>
          </div>
          <div className="min-w-0 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.resultDetail.unitLabel}
            </dt>
            <dd className="break-words font-medium text-foreground">
              {summary.unitTitle}
            </dd>
          </div>
          <div className="min-w-0 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.resultDetail.scenarioLabel}
            </dt>
            <dd className="break-words font-medium text-foreground">
              {summary.scenarioTitle}
            </dd>
          </div>
          <div className="min-w-0 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.resultDetail.endReasonLabel}
            </dt>
            <dd className="break-words font-medium text-foreground">
              {summary.status.endReason
                ? copy.common.endReasons[summary.status.endReason]
                : copy.common.noScore}
            </dd>
          </div>
          <div className="min-w-0 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.resultDetail.startedAtLabel}
            </dt>
            <dd className="break-words text-xs font-medium tabular-nums text-foreground">
              {summary.status.startedAt
                ? formatUtcTimestamp(summary.status.startedAt, locale)
                : '-'}
            </dd>
          </div>
          <div className="min-w-0 space-y-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.resultDetail.endedAtLabel}
            </dt>
            <dd className="break-words text-xs font-medium tabular-nums text-foreground">
              {summary.status.endedAt
                ? formatUtcTimestamp(summary.status.endedAt, locale)
                : '-'}
            </dd>
          </div>
        </dl>
      </SectionCard>

      <SectionCard title={copy.resultDetail.feedbackTitle}>
        {assessment?.feedback ? (
          <p className="max-w-prose break-words text-sm leading-relaxed text-foreground">
            {assessment.feedback}
          </p>
        ) : (
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {copy.resultDetail.feedbackUnavailable}
          </p>
        )}
      </SectionCard>

      <SectionCard title={copy.resultDetail.dimensionsTitle}>
        {assessment && assessment.dimensions.length > 0 ? (
          <ul className="divide-y divide-border">
            {assessment.dimensions.map((dimension) => {
              const dimensionValue =
                dimension.rating ??
                (dimension.evidenceStatus === 'not_applicable'
                  ? copy.common.assessmentStatuses.not_applicable
                  : copy.resultDetail.unresolvedMetric);

              return (
                <li
                  key={dimension.criterionKey}
                  className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-6"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="break-words text-sm font-medium text-foreground">
                      {dimension.label}
                    </p>
                    {dimension.feedback ? (
                      <p className="max-w-prose break-words text-xs leading-relaxed text-muted-foreground">
                        {dimension.feedback}
                      </p>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                    {dimensionValue}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {copy.resultDetail.dimensionsEmpty}
          </p>
        )}
      </SectionCard>

      {detail.speechMetrics.length > 0 ? (
        <SectionCard
          title={locale === 'id' ? 'Bukti analisis ucapan' : 'Speech evidence'}
        >
          <ul className="space-y-4">
            {detail.speechMetrics.map((speech, idx) => (
              <li
                key={`${speech.source.kind}-${idx}`}
                className="rounded-lg border border-border p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <Badge variant="outline">{speech.status}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {speech.locale}
                  </span>
                </div>
                {speech.metrics ? (
                  <MetricGrid
                    columns={4}
                    items={[
                      {
                        label: locale === 'id' ? 'Akurasi' : 'Accuracy',
                        value: speech.metrics.accuracyScore,
                        emptyValueLabel: '-',
                      },
                      {
                        label: locale === 'id' ? 'Kelancaran' : 'Fluency',
                        value: speech.metrics.fluencyScore,
                        emptyValueLabel: '-',
                      },
                      {
                        label: locale === 'id' ? 'Kelengkapan' : 'Completeness',
                        value: speech.metrics.completenessScore,
                        emptyValueLabel: '-',
                      },
                      {
                        label: locale === 'id' ? 'Pelafalan' : 'Pronunciation',
                        value: speech.metrics.pronunciationScore,
                        emptyValueLabel: '-',
                      },
                    ]}
                  />
                ) : null}
              </li>
            ))}
          </ul>
        </SectionCard>
      ) : null}

      {detail.activityQuestions.length > 0 ? (
        <SectionCard title={copy.resultDetail.questionsTitle}>
          <ol className="divide-y divide-border">
            {detail.activityQuestions.map((slot) => (
              <li
                key={slot.position}
                className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
              >
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    {copy.resultDetail.questionSlotLabel(slot.position)}
                  </p>
                  <p className="break-words text-sm font-medium text-foreground">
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
                  className="self-start sm:self-center"
                />
              </li>
            ))}
          </ol>
        </SectionCard>
      ) : null}

      {detail.vocabItems.length > 0 ? (
        <SectionCard title={copy.resultDetail.vocabTitle}>
          <ol className="divide-y divide-border">
            {detail.vocabItems.map((item) => (
              <li
                key={item.position}
                className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
              >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Badge variant="secondary">
                    {copy.vocab.textKindLabels[item.textKind]}
                  </Badge>
                  <span
                    lang="en"
                    className="break-words font-semibold text-foreground"
                  >
                    {item.referenceText}
                  </span>
                </div>
                <StatusBadge
                  status={VOCAB_STATUS_BADGE_KIND[item.status]}
                  label={copy.resultDetail.vocabStatusLabels[item.status]}
                  locale={locale}
                  className="self-start sm:self-center"
                />
              </li>
            ))}
          </ol>
        </SectionCard>
      ) : null}

      <SectionCard title={copy.resultDetail.versionsTitle}>
        <dl className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="min-w-0 space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.unitVersionLabel}
              </dt>
              <dd className="text-sm font-semibold tabular-nums text-foreground">
                v{detail.versions.unitVersion}
              </dd>
            </div>
            <div className="min-w-0 space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.scenarioVersionLabel}
              </dt>
              <dd className="text-sm font-semibold tabular-nums text-foreground">
                v{detail.versions.scenarioVersion}
              </dd>
            </div>
            <div className="min-w-0 space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.configVersionLabel}
              </dt>
              <dd className="text-sm font-semibold tabular-nums text-foreground">
                v{detail.versions.configurationVersion}
              </dd>
            </div>
          </div>
          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.rubricPinLabel}
              </dt>
              <dd className="break-all font-mono text-[11px] text-foreground">
                {detail.versions.rubricVersionId}
              </dd>
            </div>
            <div className="min-w-0 space-y-1">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.aiPinLabel}
              </dt>
              <dd className="break-all font-mono text-[11px] text-foreground">
                {detail.versions.aiConfigurationVersionId}
              </dd>
            </div>
          </div>
        </dl>
      </SectionCard>
    </div>
  );
}
