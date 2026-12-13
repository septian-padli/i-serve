'use client';

import * as React from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import type { AppearanceTheme } from '@/features/application/protected-dashboard';
import { SectionCard } from '@/components/patterns';
import { Badge } from '@/components/ui/badge';

interface AppearanceCopy {
  title: string;
  description: string;
  groupLabel: string;
  darkTitle: string;
  darkDescription: string;
  lightTitle: string;
  lightDescription: string;
  selected: string;
  saving: string;
  saved: string;
}

const APPEARANCE_COPY: Record<UiLocale, AppearanceCopy> = {
  en: {
    title: 'Appearance',
    description:
      'Personalize your learning experience. Your preference will be saved across devices.',
    groupLabel: 'Application appearance',
    darkTitle: 'Dark Mode',
    darkDescription: 'Editorial night surfaces for focused practice.',
    lightTitle: 'Light Mode',
    lightDescription: 'Warm paper surfaces for bright rooms.',
    selected: 'Selected',
    saving: 'Saving…',
    saved: 'Appearance saved to your account.',
  },
  id: {
    title: 'Tampilan',
    description:
      'Sesuaikan tampilan aplikasi. Preferensi Anda akan tersimpan di seluruh perangkat.',
    groupLabel: 'Tampilan aplikasi',
    darkTitle: 'Mode Gelap',
    darkDescription: 'Permukaan malam editorial untuk latihan fokus.',
    lightTitle: 'Mode Terang',
    lightDescription: 'Permukaan kertas hangat untuk ruangan terang.',
    selected: 'Dipilih',
    saving: 'Menyimpan…',
    saved: 'Tampilan tersimpan di akun Anda.',
  },
};

interface AppearanceOption {
  value: AppearanceTheme;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  preview: React.ReactNode;
}

function DarkPreview() {
  return (
    <span
      aria-hidden="true"
      className="flex h-16 w-full flex-col justify-end gap-1.5 rounded-lg border border-white/15 bg-night p-2.5"
    >
      <span className="h-1.5 w-8 rounded-full bg-night-ink/85" />
      <span className="h-1.5 w-14 rounded-full bg-night-muted/60" />
      <span className="h-3 w-10 rounded-full bg-[#f0abfc]" />
    </span>
  );
}

function LightPreview() {
  return (
    <span
      aria-hidden="true"
      className="flex h-16 w-full flex-col justify-end gap-1.5 rounded-lg border border-ink/10 bg-paper-white p-2.5"
    >
      <span className="h-1.5 w-8 rounded-full bg-ink/80" />
      <span className="h-1.5 w-14 rounded-full bg-ink-muted/45" />
      <span className="h-3 w-10 rounded-full bg-brand-fuchsia" />
    </span>
  );
}

/**
 * Canonical appearance section shared by the Student and Lecturer settings
 * surfaces. Selection is a native radio group inside the shared card
 * primitive; the protected shell owns persistence, optimistic application and
 * rollback, so this component stays presentational.
 */
export function AppearanceSettings({ className }: { className?: string }) {
  const {
    locale,
    appearance,
    setAppearance,
    appearancePending,
    appearanceError,
    appearanceSaved,
  } = useProtectedSession();
  const copy = APPEARANCE_COPY[locale];

  const options: readonly AppearanceOption[] = [
    {
      value: 'dark',
      title: copy.darkTitle,
      description: copy.darkDescription,
      icon: Moon,
      preview: <DarkPreview />,
    },
    {
      value: 'light',
      title: copy.lightTitle,
      description: copy.lightDescription,
      icon: Sun,
      preview: <LightPreview />,
    },
  ];

  return (
    <SectionCard
      title={copy.title}
      description={copy.description}
      className={className}
      actions={
        appearancePending ? (
          <span role="status" className="text-xs text-muted-foreground">
            {copy.saving}
          </span>
        ) : null
      }
    >
      <fieldset aria-busy={appearancePending} className="space-y-3">
        <legend className="sr-only">{copy.groupLabel}</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {options.map((option) => {
            const Icon = option.icon;
            const checked = appearance === option.value;
            return (
              <label
                key={option.value}
                className={cn(
                  'group relative flex cursor-pointer flex-col gap-3 rounded-xl border p-3.5 transition-colors',
                  'focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background',
                  checked
                    ? 'border-primary bg-primary-subtle/60'
                    : 'border-border bg-card hover:border-primary/40',
                  appearancePending && 'cursor-progress opacity-80',
                )}
              >
                <input
                  type="radio"
                  name="appearance"
                  value={option.value}
                  checked={checked}
                  disabled={appearancePending}
                  onChange={() => void setAppearance(option.value)}
                  className="sr-only"
                />
                {option.preview}
                <span className="flex items-start justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <Icon
                      className="size-4 text-muted-foreground"
                      aria-hidden
                    />
                    <span className="text-sm font-semibold text-foreground">
                      {option.title}
                    </span>
                  </span>
                  {checked ? (
                    <Badge variant="default" className="shrink-0 gap-1">
                      <Check className="size-3" aria-hidden="true" />
                      {copy.selected}
                    </Badge>
                  ) : null}
                </span>
                <span className="text-xs leading-relaxed text-muted-foreground">
                  {option.description}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {appearanceError ? (
        <p role="alert" className="mt-3 text-xs font-medium text-destructive">
          {appearanceError}
        </p>
      ) : appearanceSaved ? (
        <p role="status" className="mt-3 text-xs font-medium text-success">
          {copy.saved}
        </p>
      ) : null}
    </SectionCard>
  );
}
