'use client';

import * as React from 'react';
import Link from 'next/link';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ActivityTypeBadge,
  formatUtcTimestamp,
} from '@/features/dashboard/dashboard-shared';
import {
  toLecturerResultDetail,
  usePrototypeActions,
  useResults,
  useSession,
  useUsers,
  type PrototypeAssessmentStatus,
} from '@/features/prototype';
import {
  ConfirmDialog,
  ErrorState,
  PageHeader,
  SectionCard,
  StatusBadge,
} from '@/components/patterns';
import { Button } from '@/components/ui/button';
import { getLecturerCopy } from './copy';
import {
  ActionFeedbackAlert,
  LecturerRouteStrip,
  LecturerSyntheticBanner,
} from './shared';

export function ResultDetail({ sessionSlug }: { sessionSlug: string }) {
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);
  const session = useSession(sessionSlug);
  const results = useResults();
  const users = useUsers();
  const actions = usePrototypeActions();

  const [previewTarget, setPreviewTarget] =
    React.useState<PrototypeAssessmentStatus | null>(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

  if (!session) {
    return (
      <div className="space-y-6">
        <LecturerRouteStrip locale={locale} />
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

  const rawResult = results.find((item) => item.sessionSlug === session.slug);
  const lecturerDetail = rawResult ? toLecturerResultDetail(rawResult) : null;
  const student = users.find((item) => item.slug === session.ownerSlug);

  const assessmentStatus =
    lecturerDetail?.result.assessment?.status ?? session.assessmentStatus;
  const finalScore =
    lecturerDetail?.result.assessment?.finalScore ?? session.finalScore;

  const handleConfirmPreview = () => {
    if (!previewTarget) return;
    setFeedback(null);
    setActionError(null);
    const outcome = actions.updateResultStatus(session.slug, previewTarget);
    setPreviewTarget(null);
    if (!outcome.ok) {
      setActionError(
        `${copy.common.errorPrefix}: ${outcome.reason ?? 'error'}`,
      );
      return;
    }
    setFeedback(copy.common.statusUpdatedFeedback);
  };

  return (
    <div className="space-y-6">
      <LecturerRouteStrip locale={locale} />

      <PageHeader
        title={`${session.unitTitle}: ${session.scenarioTitle}`}
        description={session.slug}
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
          { label: session.slug },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        status={
          <div className="flex flex-wrap items-center gap-2">
            <ActivityTypeBadge
              locale={locale}
              activityType={session.activityType}
            />
            <StatusBadge
              status={
                session.interactionStatus === 'created'
                  ? 'pending'
                  : session.interactionStatus
              }
              label={
                session.interactionStatus === 'created'
                  ? locale === 'id'
                    ? 'Dibuat'
                    : 'Created'
                  : undefined
              }
              locale={locale}
            />
          </div>
        }
      />

      <LecturerSyntheticBanner locale={locale} />
      <ActionFeedbackAlert feedback={feedback} error={actionError} />

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title={copy.resultDetail.studentCardTitle}
          actions={
            <Button asChild variant="outline" size="sm">
              <Link
                href={localeHref(`/admin/users/${session.ownerSlug}`, locale)}
              >
                {copy.resultDetail.inspectStudentAction}
              </Link>
            </Button>
          }
        >
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.users.columns.name}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {lecturerDetail?.studentName ??
                  student?.name ??
                  session.ownerSlug}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.users.columns.email}
              </dt>
              <dd className="mt-1 text-sm text-foreground">
                {student?.email ?? copy.common.notSet}
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard title={copy.resultDetail.sessionOverviewTitle}>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.interactionLabel}
              </dt>
              <dd className="mt-1">
                <StatusBadge
                  status={
                    session.interactionStatus === 'created'
                      ? 'pending'
                      : session.interactionStatus
                  }
                  label={
                    session.interactionStatus === 'created'
                      ? locale === 'id'
                        ? 'Dibuat'
                        : 'Created'
                      : undefined
                  }
                  locale={locale}
                />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.assessmentLabel}
              </dt>
              <dd className="mt-1">
                {assessmentStatus ? (
                  <StatusBadge
                    status={
                      assessmentStatus === 'not_applicable'
                        ? 'unavailable'
                        : assessmentStatus
                    }
                    label={
                      assessmentStatus === 'not_applicable'
                        ? copy.common.noScoreRecorded
                        : undefined
                    }
                    locale={locale}
                  />
                ) : (
                  <span className="text-sm text-muted-foreground">
                    {copy.common.notSet}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.endReasonLabel}
              </dt>
              <dd className="mt-1 text-sm text-foreground">
                {session.endReason ?? copy.common.notSet}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.startedAtLabel}
              </dt>
              <dd className="mt-1 text-xs text-muted-foreground">
                {session.startedAt
                  ? formatUtcTimestamp(session.startedAt, locale)
                  : copy.common.notSet}
              </dd>
            </div>
          </dl>
        </SectionCard>
      </div>

      <SectionCard
        title={copy.resultDetail.assessmentCardTitle}
        badge={
          <StatusBadge
            status={
              assessmentStatus === 'completed'
                ? 'completed'
                : assessmentStatus === 'withheld'
                  ? 'withheld'
                  : assessmentStatus === 'failed'
                    ? 'failed'
                    : assessmentStatus === 'pending' ||
                        assessmentStatus === 'processing'
                      ? 'pending'
                      : 'unavailable'
            }
            locale={locale}
          />
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-border bg-background p-4">
              <p className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.scoreLabel}
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                {finalScore !== null ? finalScore : copy.common.noScoreRecorded}
              </p>
              {finalScore === null ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {copy.resultDetail.scoreClearedNote}
                </p>
              ) : null}
            </div>

            <div className="rounded-md border border-border bg-background p-4">
              <p className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.feedbackLabel}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-foreground">
                {lecturerDetail?.result.assessment?.feedback ??
                  copy.resultDetail.noFeedback}
              </p>
            </div>
          </div>

          {rawResult?.illustrativeNote ? (
            <p className="text-xs text-muted-foreground">
              {rawResult.illustrativeNote}
            </p>
          ) : null}
        </div>
      </SectionCard>

      {lecturerDetail ? (
        <SectionCard title={copy.resultDetail.versionsTitle}>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.unitVersionLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                v{lecturerDetail.result.versions.unitVersion}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.scenarioVersionLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                v{lecturerDetail.result.versions.scenarioVersion}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.configVersionLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                v{lecturerDetail.result.versions.configurationVersion}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.rubricVersionLabel}
              </dt>
              <dd className="mt-1 truncate text-xs font-medium text-foreground">
                {lecturerDetail.result.versions.rubricVersionId}
              </dd>
            </div>
            <div className="rounded-md border border-border bg-muted/40 p-3">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.resultDetail.aiConfigVersionLabel}
              </dt>
              <dd className="mt-1 truncate text-xs font-medium text-foreground">
                {lecturerDetail.result.versions.aiConfigurationVersionId}
              </dd>
            </div>
          </dl>
        </SectionCard>
      ) : null}

      {lecturerDetail && lecturerDetail.result.activityQuestions.length > 0 ? (
        <SectionCard title={copy.resultDetail.questionsTitle}>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {lecturerDetail.result.activityQuestions.map((item) => (
              <li
                key={item.position}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <span className="font-medium text-foreground">
                  {item.position}. {item.questionText}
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

      {lecturerDetail && lecturerDetail.result.vocabItems.length > 0 ? (
        <SectionCard title={copy.resultDetail.vocabTitle}>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {lecturerDetail.result.vocabItems.map((item) => (
              <li
                key={item.position}
                className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
              >
                <span className="font-medium text-foreground">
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

      {rawResult ? (
        <SectionCard
          title={copy.resultDetail.statusPreviewTitle}
          description={copy.resultDetail.statusPreviewDescription}
          badge={<StatusBadge status="synthetic" locale={locale} />}
        >
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPreviewTarget('withheld')}
            >
              {copy.resultDetail.previewWithheldAction}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPreviewTarget('pending')}
            >
              {copy.resultDetail.previewPendingAction}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPreviewTarget('failed')}
            >
              {copy.resultDetail.previewFailedAction}
            </Button>
          </div>
        </SectionCard>
      ) : null}

      <ConfirmDialog
        open={previewTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewTarget(null);
        }}
        title={copy.resultDetail.previewConfirmTitle}
        description={copy.resultDetail.previewConfirmBody}
        locale={locale}
        onConfirm={handleConfirmPreview}
      />
    </div>
  );
}
