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
import { DemoNotice } from './demo-notice';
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
  simulationNoticeTitle?: string;
  simulationNoticeBody?: string;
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
  simulationNoticeTitle,
  simulationNoticeBody,
  controls,
  className,
  children,
}: PracticeFrameProps) {
  const uiCopy = getUiCopy(locale);
  const frameCopy = uiCopy.patterns.practiceFrame;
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
        'flex min-h-dvh flex-col bg-background text-foreground',
        className,
      )}
    >
      <SkipLink label={uiCopy.actions.skipToContent} />

      <header className="sticky top-0 z-30 border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark href="/app" codename={uiCopy.brand.codename} compact />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-sm font-semibold text-foreground sm:text-base">
                  {title}
                </p>
                <StatusBadge
                  status="simulation"
                  label={frameCopy.simulationBadge}
                  locale={locale}
                />
              </div>
              {subtitle ? (
                <p className="truncate text-xs text-muted-foreground">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {progressLabel ? (
              <span className="rounded-sm border border-border bg-muted px-2.5 py-1 text-xs font-semibold tabular-nums text-foreground">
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
        <DemoNotice
          variant="simulation"
          locale={locale}
          title={simulationNoticeTitle}
          description={simulationNoticeBody}
        />

        {voiceState ? (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 shadow-xs"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-secondary-subtle text-secondary">
                {VoiceIcon ? (
                  <VoiceIcon className="size-5" aria-hidden={true} />
                ) : null}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {voiceState.label}
                </p>
                {voiceState.detail ? (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {voiceState.detail}
                  </p>
                ) : null}
              </div>
            </div>
            <StatusBadge
              status={VOICE_BADGE_MAP[voiceState.status]}
              locale={locale}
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
                onClick={() => setContextOpen((prev) => !prev)}
                className="w-full justify-between"
              >
                <span>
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
              {contextOpen ? <div className="mt-3">{contextPanel}</div> : null}
            </div>

            <aside className="hidden lg:block">{contextPanel}</aside>

            <div className="min-w-0 space-y-5">{children}</div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl space-y-5">{children}</div>
        )}

        {controls ? (
          <div className="mt-auto rounded-lg border border-border bg-card p-4 shadow-xs">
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
