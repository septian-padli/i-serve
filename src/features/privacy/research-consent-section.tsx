'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { LoadingState, SectionCard, StatusBadge } from '@/components/patterns';
import { requestJson } from '@/features/learning-content/api-client';
import type { ResearchConsentStatusPayload } from '@/features/privacy/consent-status';

interface ResearchConsentCopy {
  title: string;
  description: string;
  loading: string;
  policyVersionLabel: string;
  unavailableTitle: string;
  unavailableBody: string;
  statusLabel: string;
  statusActive: string;
  statusMissing: string;
  statusWithdrawn: string;
  statusStalePolicy: string;
  statusScopeMismatch: string;
  statusInvalid: string;
  effectiveDecisionLabel: string;
  recordedAtLabel: string;
  grantAction: string;
  withdrawAction: string;
  pendingAction: string;
  successGrant: string;
  successWithdraw: string;
  errorTitle: string;
  errorBody: string;
  retryAction: string;
}

const STATUS_COPY_KEYS: Record<
  ResearchConsentStatusPayload['consent']['state'],
  keyof ResearchConsentCopy
> = {
  active: 'statusActive',
  missing: 'statusMissing',
  withdrawn: 'statusWithdrawn',
  stale_policy: 'statusStalePolicy',
  scope_mismatch: 'statusScopeMismatch',
  invalid: 'statusInvalid',
};

function consentBadgeStatus(
  state: ResearchConsentStatusPayload['consent']['state'],
): 'active' | 'unavailable' | 'pending' | 'inactive' {
  if (state === 'active') return 'active';
  if (state === 'missing' || state === 'withdrawn') return 'inactive';
  if (state === 'invalid') return 'unavailable';
  return 'pending';
}

const CONSENT_COPY: Record<'en' | 'id', ResearchConsentCopy> = {
  en: {
    title: 'Research participation consent',
    description:
      'Review the approved policy before granting or withdrawing consent for protected processing.',
    loading: 'Loading consent status…',
    policyVersionLabel: 'Policy version',
    unavailableTitle: 'Consent policy unavailable',
    unavailableBody:
      'The approved consent policy has not been configured. You cannot grant or withdraw consent yet.',
    statusLabel: 'Consent status',
    statusActive: 'Active',
    statusMissing: 'Not recorded',
    statusWithdrawn: 'Withdrawn',
    statusStalePolicy: 'Outdated policy version',
    statusScopeMismatch: 'Scope not covered',
    statusInvalid: 'Unavailable',
    effectiveDecisionLabel: 'Last decision',
    recordedAtLabel: 'Recorded at',
    grantAction: 'Grant consent',
    withdrawAction: 'Withdraw consent',
    pendingAction: 'Saving…',
    successGrant: 'Your consent has been recorded.',
    successWithdraw: 'Your consent withdrawal has been recorded.',
    errorTitle: 'Could not update consent',
    errorBody: 'Please try again. Your previous decision is unchanged.',
    retryAction: 'Retry',
  },
  id: {
    title: 'Persetujuan partisipasi riset',
    description:
      'Tinjau kebijakan yang disetujui sebelum memberikan atau mencabut persetujuan pemrosesan terlindungi.',
    loading: 'Memuat status persetujuan…',
    policyVersionLabel: 'Versi kebijakan',
    unavailableTitle: 'Kebijakan persetujuan belum tersedia',
    unavailableBody:
      'Kebijakan persetujuan yang disetujui belum dikonfigurasi. Anda belum dapat memberikan atau mencabut persetujuan.',
    statusLabel: 'Status persetujuan',
    statusActive: 'Aktif',
    statusMissing: 'Belum tercatat',
    statusWithdrawn: 'Dicabut',
    statusStalePolicy: 'Versi kebijakan kedaluwarsa',
    statusScopeMismatch: 'Cakupan tidak tercakup',
    statusInvalid: 'Tidak tersedia',
    effectiveDecisionLabel: 'Keputusan terakhir',
    recordedAtLabel: 'Dicatat pada',
    grantAction: 'Berikan persetujuan',
    withdrawAction: 'Cabut persetujuan',
    pendingAction: 'Menyimpan…',
    successGrant: 'Persetujuan Anda telah dicatat.',
    successWithdraw: 'Pencabutan persetujuan Anda telah dicatat.',
    errorTitle: 'Persetujuan gagal diperbarui',
    errorBody: 'Silakan coba lagi. Keputusan Anda sebelumnya tidak berubah.',
    retryAction: 'Coba lagi',
  },
};

export interface ResearchConsentSectionProps {
  locale: 'en' | 'id';
}

/** Self-service consent section; never fabricates policy text or preselects a grant. */
export function ResearchConsentSection({
  locale,
}: ResearchConsentSectionProps) {
  const copy = CONSENT_COPY[locale];
  const [status, setStatus] =
    React.useState<ResearchConsentStatusPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [pendingDecision, setPendingDecision] = React.useState<
    'granted' | 'withdrawn' | null
  >(null);
  const [feedback, setFeedback] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const loadStatus = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await requestJson<ResearchConsentStatusPayload>(
        '/api/v1/privacy/consent',
      );
      setStatus(data);
    } catch {
      setError(copy.errorBody);
    } finally {
      setLoading(false);
    }
  }, [copy.errorBody]);

  React.useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function submitDecision(
    decision: 'granted' | 'withdrawn',
  ): Promise<void> {
    setPendingDecision(decision);
    setFeedback(null);
    setError(null);
    try {
      const { data } = await requestJson<ResearchConsentStatusPayload>(
        '/api/v1/privacy/consent',
        {
          method: 'POST',
          body: JSON.stringify({ decision }),
        },
      );
      setStatus(data);
      setFeedback(
        decision === 'granted' ? copy.successGrant : copy.successWithdraw,
      );
    } catch {
      setError(copy.errorBody);
    } finally {
      setPendingDecision(null);
    }
  }

  const statusCopy = status
    ? copy[STATUS_COPY_KEYS[status.consent.state]]
    : null;
  const policyText = status?.policy.text?.[locale] ?? null;

  return (
    <div data-testid="research-consent-section">
      <SectionCard title={copy.title} description={copy.description}>
        {loading ? (
          <LoadingState label={copy.loading} />
        ) : error ? (
          <div role="alert" className="space-y-2">
            <p className="text-sm font-medium text-foreground">
              {copy.errorTitle}
            </p>
            <p className="text-xs text-muted-foreground">{error}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadStatus()}
            >
              {copy.retryAction}
            </Button>
          </div>
        ) : status ? (
          <div className="space-y-4">
            {status.policy.configured && policyText ? (
              <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-border bg-muted/40 p-3 text-xs leading-relaxed">
                <p className="text-sm max-w-prose whitespace-pre-wrap text-foreground">
                  {policyText}
                </p>
                <p className="text-muted-foreground">
                  {copy.policyVersionLabel}: {status.policy.version}
                </p>
              </div>
            ) : (
              <div role="status" className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  {copy.unavailableTitle}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.unavailableBody}
                </p>
              </div>
            )}

            <div
              data-testid="research-consent-status"
              className="flex flex-wrap items-center gap-2 text-xs"
            >
              <span className="text-muted-foreground">{copy.statusLabel}:</span>
              <StatusBadge
                status={consentBadgeStatus(status.consent.state)}
                label={statusCopy ?? undefined}
              />
              {status.consent.effectiveDecision ? (
                <span className="text-muted-foreground">
                  {copy.effectiveDecisionLabel}:{' '}
                  {status.consent.effectiveDecision}
                </span>
              ) : null}
              {status.consent.recordedAt ? (
                <span className="text-muted-foreground">
                  {copy.recordedAtLabel}: {status.consent.recordedAt}
                </span>
              ) : null}
            </div>

            {feedback ? (
              <p role="status" className="text-xs text-foreground">
                {feedback}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}

            {status.policy.configured ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  data-testid="research-consent-grant"
                  disabled={pendingDecision !== null}
                  onClick={() => void submitDecision('granted')}
                >
                  {pendingDecision === 'granted'
                    ? copy.pendingAction
                    : copy.grantAction}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="research-consent-withdraw"
                  disabled={pendingDecision !== null}
                  onClick={() => void submitDecision('withdrawn')}
                >
                  {pendingDecision === 'withdrawn'
                    ? copy.pendingAction
                    : copy.withdrawAction}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </SectionCard>
    </div>
  );
}
