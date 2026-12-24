'use client';

import * as React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  LogOut,
  Mic,
  PauseCircle,
  Volume2,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/layout/brand-mark';
import { SkipLink } from '@/components/layout/skip-link';
import {
  ACTIVITY_TINT_CLASS,
  type LearningActivityType,
} from './activity-badge';
import { ConfirmDialog } from './confirm-dialog';
import { StatusBadge, type StatusBadgeKind } from './status-badge';

export type PracticeVoiceStatus =
  | 'ready'
  | 'listening'
  | 'speaking'
  | 'processing'
  | 'interrupted'
  | 'finished'
  | 'error';

export interface PracticeVoiceState {
  status: PracticeVoiceStatus;
  label: string;
  detail?: string;
}

export interface PracticeFrameProps {
  title: string;
  subtitle?: string;
  progressLabel?: string;
  activityType?: LearningActivityType;
  locale?: UiLocale;
  onExit: () => void;
  exitLabel?: string;
  confirmExit?: boolean;
  layout?: 'split' | 'centered';
  headerSlot?: React.ReactNode;
  contextTitle?: string;
  contextPanel?: React.ReactNode;
  voiceState?: PracticeVoiceState;
  controls?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

const VOICE_BADGE_MAP: Record<PracticeVoiceStatus, StatusBadgeKind> = {
  ready: 'ready',
  listening: 'in_progress',
  speaking: 'info',
  processing: 'processing',
  interrupted: 'interrupted',
  finished: 'finished',
  error: 'error',
};

const VOICE_ICON_MAP: Record<
  PracticeVoiceStatus,
  React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
> = {
  ready: Mic,
  listening: Mic,
  speaking: Volume2,
  processing: Clock,
  interrupted: PauseCircle,
  finished: CheckCircle2,
  error: AlertCircle,
};

/**
 * Focused practice shell that omits primary app navigation, surfaces an
 * explicit simulation-mode notice, manages optional context panels on mobile
 * and desktop, and guards disruptive exits.
 */
export function PracticeFrame({
  title,
  subtitle,
  progressLabel,
  activityType,
  locale = 'en',
  onExit,
  exitLabel,
  confirmExit = false,
  layout = 'centered',
  headerSlot,
  contextTitle,
  contextPanel,
  voiceState,
  controls,
  className,
  children,
}: PracticeFrameProps) {
  const uiCopy = getUiCopy(locale);
  const frameCopy = uiCopy.patterns.practiceFrame;
  const contextPanelId = React.useId();
  const [contextOpen, setContextOpen] = React.useState(false);
  const [exitDialogOpen, setExitDialogOpen] = React.useState(false);

  const handleExitClick = () => {
    if (confirmExit) {
      setExitDialogOpen(true);
      return;
    }
    onExit();
  };

  const VoiceIcon = voiceState ? VOICE_ICON_MAP[voiceState.status] : null;
  const resolvedExitLabel = exitLabel ?? frameCopy.exitLabel;

  return (
    <div
      className={cn(
        'application-surface flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={uiCopy.actions.skipToContent} />

      <header className="sticky top-0 z-30 border-b border-border/70 bg-card">
        <div className="mx-auto flex min-h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:px-6 sm:py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <BrandMark
              href="/app"
              codename={uiCopy.brand.codename}
              compact
              className="hidden sm:inline-flex"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-snug text-foreground sm:text-base">
                {title}
              </p>
              {subtitle ? (
                <p className="hidden truncate text-xs leading-relaxed text-muted-foreground sm:block">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {progressLabel ? (
              <span className="whitespace-nowrap rounded-full border border-border/70 bg-muted px-2.5 py-1 text-xs font-semibold tabular-nums text-foreground">
                {progressLabel}
              </span>
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={resolvedExitLabel}
              onClick={handleExitClick}
              className="shrink-0"
            >
              <LogOut className="size-4" aria-hidden="true" />
              {exitLabel ? (
                <span className="max-w-32 truncate sm:max-w-none">
                  {resolvedExitLabel}
                </span>
              ) : (
                <>
                  <span className="sm:hidden">
                    {frameCopy.exitCompactLabel}
                  </span>
                  <span className="hidden sm:inline">{resolvedExitLabel}</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 pt-[var(--gutter-block-start)] pb-6 outline-none sm:px-6 sm:pb-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          {subtitle ? (
            <p className="text-xs font-medium text-muted-foreground sm:hidden">
              {subtitle}
            </p>
          ) : null}
          <StatusBadge
            status="simulation"
            label={frameCopy.simulationBadge}
            locale={locale}
          />
        </div>

        {voiceState ? (
          <div
            role="status"
            aria-live="polite"
            className={cn(
              'flex flex-col gap-3 rounded-[var(--radius-card)] border bg-card px-4 py-3 shadow-[var(--shadow-surface)] sm:flex-row sm:items-center sm:justify-between',
              activityType === 'conversation' && voiceState.status !== 'error'
                ? 'border-[var(--activity-conversation-line)]'
                : activityType === 'activity' && voiceState.status !== 'error'
                  ? 'border-[var(--activity-ai-line)]'
                  : activityType === 'vocab_focus' &&
                      voiceState.status !== 'error'
                    ? 'border-[var(--activity-vocab-line)]'
                    : 'border-border/70',
            )}
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                className={cn(
                  'flex size-10 shrink-0 items-center justify-center rounded-full',
                  voiceState.status === 'error'
                    ? 'bg-destructive/15 text-destructive'
                    : activityType
                      ? ACTIVITY_TINT_CLASS[activityType]
                      : 'bg-secondary-subtle text-secondary',
                )}
              >
                {VoiceIcon ? (
                  <VoiceIcon className="size-5" aria-hidden={true} />
                ) : null}
              </span>
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold leading-snug text-foreground">
                  {voiceState.label}
                </p>
                {voiceState.detail ? (
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-muted-foreground">
                    {voiceState.detail}
                  </p>
                ) : null}
              </div>
            </div>
            <StatusBadge
              status={VOICE_BADGE_MAP[voiceState.status]}
              locale={locale}
              className="self-start sm:self-auto"
            />
          </div>
        ) : null}

        {headerSlot ? <div>{headerSlot}</div> : null}

        {layout === 'split' && contextPanel ? (
          <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
            <div className="lg:hidden">
              <Button
                type="button"
                variant="outline"
                aria-expanded={contextOpen}
                aria-controls={contextOpen ? contextPanelId : undefined}
                onClick={() => setContextOpen((prev) => !prev)}
                className="min-h-11 w-full justify-between text-left"
              >
                <span className="min-w-0 break-words">
                  {contextOpen
                    ? frameCopy.hideContext
                    : (contextTitle ?? frameCopy.showContext)}
                </span>
                {contextOpen ? (
                  <ChevronUp className="size-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="size-4" aria-hidden="true" />
                )}
              </Button>
              {contextOpen ? (
                <div id={contextPanelId} className="mt-3">
                  {contextPanel}
                </div>
              ) : null}
            </div>

            <aside className="hidden lg:block">{contextPanel}</aside>

            <div className="min-w-0 space-y-5">{children}</div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-2xl space-y-5">{children}</div>
        )}

        {controls ? (
          <div className="rounded-[var(--radius-card)] border border-border/70 bg-card p-4 shadow-[var(--shadow-surface)] sm:p-5">
            {controls}
          </div>
        ) : null}
      </main>

      <ConfirmDialog
        open={exitDialogOpen}
        onOpenChange={setExitDialogOpen}
        title={frameCopy.exitConfirmTitle}
        description={frameCopy.exitConfirmDescription}
        confirmLabel={frameCopy.exitConfirmAction}
        cancelLabel={frameCopy.stayAction}
        confirmIcon={<LogOut aria-hidden="true" />}
        variant="destructive"
        locale={locale}
        onConfirm={() => {
          setExitDialogOpen(false);
          onExit();
        }}
      />
    </div>
  );
}
