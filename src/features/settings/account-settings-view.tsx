'use client';

import * as React from 'react';
import Link from 'next/link';
import { Globe, LogOut, ShieldCheck, UserRound } from 'lucide-react';
import { localeHref } from '@/features/application/locale';
import { getUiCopy } from '@/lib/ui/i18n';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import { usePrototype } from '@/features/prototype';
import {
  PageHeader,
  SectionCard,
  StatusBadge,
  type PageHeaderProps,
} from '@/components/patterns';
import { LanguageSwitcher } from '@/components/layout/language-switcher';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { getSharedSettingsCopy } from './settings-copy';

export interface AccountSettingsViewProps {
  /** Route of this settings page, used to rebuild locale switch links. */
  settingsPath: string;
  breadcrumbs: NonNullable<PageHeaderProps['breadcrumbs']>;
  breadcrumbLabel?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

/**
 * Canonical account settings surface for both roles: profile identity, interface
 * language and security/sign-in state. Role differences stay at the page level
 * (breadcrumbs, workspace label), never in the layout.
 */
export function AccountSettingsView({
  settingsPath,
  breadcrumbs,
  breadcrumbLabel,
}: AccountSettingsViewProps) {
  const { profile, locale } = useProtectedSession();
  const copy = getSharedSettingsCopy(locale);
  const uiCopy = getUiCopy(locale);
  const { actions } = usePrototype();

  const [signOutPending, setSignOutPending] = React.useState(false);
  const [signOutError, setSignOutError] = React.useState<string | null>(null);

  const handleSignOut = async () => {
    setSignOutPending(true);
    setSignOutError(null);
    try {
      actions.signOut();
      const response = await fetch('/api/auth/sign-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (!response.ok) {
        throw new Error('Sign-out failed');
      }
      window.location.assign(localeHref('/login', locale));
    } catch {
      setSignOutError(copy.signOutError);
      setSignOutPending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.title}
        description={copy.description}
        breadcrumbs={breadcrumbs}
        breadcrumbLabel={breadcrumbLabel}
        status={
          <StatusBadge
            status={profile.status}
            label={uiCopy.statuses[profile.status]}
            locale={locale}
          />
        }
      />

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <SectionCard
          title={copy.profileTitle}
          description={copy.profileDescription}
          className="lg:col-span-7"
          actions={
            <UserRound
              className="size-5 text-muted-foreground"
              aria-hidden="true"
            />
          }
        >
          <div className="space-y-5">
            <dl className="space-y-5 text-sm">
              <div className="flex items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-sm font-semibold text-accent-foreground ring-1 ring-primary/15"
                >
                  {getInitials(profile.name)}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div>
                    <dt className="sr-only">{copy.nameLabel}</dt>
                    <dd className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base leading-snug font-semibold text-foreground">
                      <span className="min-w-0 break-words">
                        {profile.name}
                      </span>
                      <Badge
                        variant="default"
                        aria-label={`${copy.roleLabel}: ${uiCopy.roles[profile.role]}`}
                      >
                        {uiCopy.roles[profile.role]}
                      </Badge>
                    </dd>
                  </div>
                  <div>
                    <dt className="sr-only">{copy.emailLabel}</dt>
                    <dd className="text-sm leading-snug break-all text-muted-foreground">
                      {profile.email}
                    </dd>
                  </div>
                </div>
              </div>

              <div className="grid gap-x-6 gap-y-4 border-t border-border pt-4 sm:grid-cols-2">
                <div className="min-w-0 space-y-0.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {copy.createdLabel}
                  </dt>
                  <dd className="text-sm leading-snug font-medium tabular-nums text-foreground">
                    {formatUtcTimestamp(profile.createdAt, locale)}
                  </dd>
                </div>
                <div className="min-w-0 space-y-0.5">
                  <dt className="text-xs font-medium text-muted-foreground">
                    {copy.updatedLabel}
                  </dt>
                  <dd className="text-sm leading-snug font-medium tabular-nums text-foreground">
                    {formatUtcTimestamp(profile.updatedAt, locale)}
                  </dd>
                </div>
              </div>
            </dl>

            <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
              {copy.profileNotice}
            </p>
          </div>
        </SectionCard>

        <SectionCard
          title={copy.languageTitle}
          description={copy.languageDescription}
          className="lg:col-span-5"
          actions={
            <Globe
              className="size-5 text-muted-foreground"
              aria-hidden="true"
            />
          }
        >
          <div className="space-y-3.5">
            <LanguageSwitcher
              locale={locale}
              labelStyle="full"
              className="w-full"
              localeHrefBuilder={(next) => localeHref(settingsPath, next)}
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.localePolicyNote}
            </p>
          </div>
        </SectionCard>

        <SectionCard
          title={copy.securityTitle}
          description={copy.securityDescription}
          className="lg:col-span-12"
          actions={
            <ShieldCheck
              className="size-5 text-muted-foreground"
              aria-hidden="true"
            />
          }
        >
          <dl className="divide-y divide-border text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5">
              <div className="min-w-0 flex-1 space-y-0.5">
                <dt className="text-sm font-medium text-foreground">
                  {copy.authMethodLabel}
                </dt>
                <dd className="text-xs leading-relaxed text-muted-foreground">
                  {copy.authMethodValue}
                </dd>
              </div>
              <StatusBadge
                status="active"
                label={copy.methodActiveBadge}
                locale={locale}
                className="shrink-0"
              />
            </div>

            <div className="flex flex-wrap items-start justify-between gap-3 py-3.5">
              <div className="min-w-0 flex-1 space-y-0.5">
                <dt className="text-sm font-medium text-foreground">
                  {copy.passwordResetLabel}
                </dt>
                <dd className="text-xs leading-relaxed text-muted-foreground">
                  {copy.passwordResetDescription}{' '}
                  <Link
                    href={localeHref('/forgot-password', locale)}
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {copy.passwordResetAction}
                  </Link>
                </dd>
              </div>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-3 pt-3.5 pb-4">
              <div className="min-w-0 flex-1 space-y-0.5">
                <dt className="text-sm font-medium text-foreground">
                  {copy.googleLinkLabel}
                </dt>
                <dd className="text-xs leading-relaxed text-muted-foreground">
                  {copy.googleLinkUnavailable}
                </dd>
              </div>
              <Badge variant="neutral" className="shrink-0">
                {copy.notConnectedBadge}
              </Badge>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div className="min-w-0 space-y-0.5">
              <p className="text-sm font-medium text-foreground">
                {copy.signOutTitle}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {copy.signOutDescription}
              </p>
              {signOutError ? (
                <p
                  role="alert"
                  className="text-xs font-medium text-destructive-subtle-foreground"
                >
                  {signOutError}
                </p>
              ) : null}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 shrink-0 border-destructive/30 text-destructive-subtle-foreground hover:bg-destructive-subtle hover:text-destructive-subtle-foreground sm:min-h-10"
              loading={signOutPending}
              onClick={() => void handleSignOut()}
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span>{copy.signOutAction}</span>
            </Button>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
