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
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { SkipLink } from '@/components/layout/skip-link';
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
  locale?: UiLocale;
  onLocaleChange?: (nextLocale: UiLocale) => void;
  localeHrefBuilder?: (nextLocale: UiLocale) => string;
  onExit: () => void;
  exitLabel?: string;
  confirmExit?: boolean;
  layout?: 'split' | 'centered';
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
  locale = 'en',
  onLocaleChange,
  localeHrefBuilder,
  onExit,
  exitLabel,
  confirmExit = false,
  layout = 'centered',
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

  return (
    <div
      className={cn(
        'application-surface flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={uiCopy.actions.skipToContent} />

      <header className="sticky top-0 z-30 border-b border-border/70 bg-card">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
            <BrandMark href="/app" codename={uiCopy.brand.codename} compact />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p className="break-words text-sm font-semibold leading-snug text-foreground sm:text-base">
                  {title}
                </p>
                <StatusBadge
                  status="simulation"
                  label={frameCopy.simulationBadge}
                  locale={locale}
                />
              </div>
              {subtitle ? (
                <p className="mt-0.5 break-words text-xs leading-relaxed text-muted-foreground">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:gap-3">
            {progressLabel ? (
              <span className="whitespace-nowrap rounded-full border border-border/70 bg-muted px-2.5 py-1 text-xs font-semibold tabular-nums text-foreground">
                {progressLabel}
              </span>
            ) : null}

            {onLocaleChange || localeHrefBuilder ? (
              <LanguageSwitcher
                locale={locale}
                onLocaleChange={onLocaleChange}
                localeHrefBuilder={localeHrefBuilder}
              />
            ) : null}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExitClick}
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span>{exitLabel ?? frameCopy.exitLabel}</span>
            </Button>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-5 outline-none sm:px-6 sm:py-8"
      >
        {voiceState ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-border/70 bg-card px-4 py-3 shadow-[var(--shadow-surface)] sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary-subtle text-secondary">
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
          <div className="mt-auto rounded-[var(--radius-card)] border border-border/70 bg-card p-4 shadow-[var(--shadow-surface)] sm:p-5">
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
