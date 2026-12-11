'use client';

import * as React from 'react';
import Link from 'next/link';
import { Globe, LogOut, ShieldCheck } from 'lucide-react';
import { getUiCopy } from '@/lib/ui/i18n';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { formatUtcTimestamp } from '@/features/dashboard/dashboard-shared';
import { usePrototype } from '@/features/prototype';
import { PageHeader, SectionCard, StatusBadge } from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { getStudentUiCopy } from './student-copy';

export function StudentSettingsView() {
  const { profile, locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const uiCopy = getUiCopy(locale);
  const { actions } = usePrototype();

  const [displayName, setDisplayName] = React.useState(profile.name);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [previewNotice, setPreviewNotice] = React.useState(false);
  const [signOutPending, setSignOutPending] = React.useState(false);
  const [signOutError, setSignOutError] = React.useState<string | null>(null);

  const handlePreviewSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      setNameError(copy.settings.displayNameRequired);
      setPreviewNotice(false);
      return;
    }
    if (trimmed.length < 2) {
      setNameError(copy.settings.displayNameTooShort);
      setPreviewNotice(false);
      return;
    }
    setNameError(null);
    setPreviewNotice(true);
  };

  const handleResetPreview = () => {
    setDisplayName(profile.name);
    setNameError(null);
    setPreviewNotice(false);
  };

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
      setSignOutError(copy.settings.signOutError);
      setSignOutPending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.settings.title}
        description={copy.settings.description}
        breadcrumbs={[
          { label: copy.nav.home, href: localeHref('/app', locale) },
          { label: copy.nav.settings },
        ]}
        status={
          <StatusBadge
            status={profile.status === 'active' ? 'active' : 'inactive'}
            label={uiCopy.statuses[profile.status]}
            locale={locale}
          />
        }
      />

      <div className="grid gap-6 lg:grid-cols-5 lg:items-start">
        <SectionCard
          title={copy.settings.profileTitle}
          description={copy.settings.profileDescription}
          className="lg:col-span-2"
        >
          <dl className="grid gap-x-5 gap-y-4 text-sm sm:grid-cols-2">
            <div className="min-w-0 space-y-0.5">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.nameLabel}
              </dt>
              <dd className="font-semibold leading-snug break-words text-foreground">
                {profile.name}
              </dd>
            </div>
            <div className="min-w-0 space-y-0.5">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.emailLabel}
              </dt>
              <dd className="font-medium leading-snug break-words text-foreground">
                {profile.email}
              </dd>
            </div>
            <div className="min-w-0 space-y-0.5">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.roleLabel}
              </dt>
              <dd>
                <Badge variant="default">{uiCopy.roles[profile.role]}</Badge>
              </dd>
            </div>
            <div className="min-w-0 space-y-0.5">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.statusLabel}
              </dt>
              <dd>
                <StatusBadge
                  status={profile.status === 'active' ? 'active' : 'inactive'}
                  label={uiCopy.statuses[profile.status]}
                  locale={locale}
                />
              </dd>
            </div>
            <div className="min-w-0 space-y-0.5">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.createdLabel}
              </dt>
              <dd className="text-xs leading-snug text-foreground">
                {formatUtcTimestamp(profile.createdAt, locale)}
              </dd>
            </div>
            <div className="min-w-0 space-y-0.5">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.updatedLabel}
              </dt>
              <dd className="text-xs leading-snug text-foreground">
                {formatUtcTimestamp(profile.updatedAt, locale)}
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard
          title={copy.settings.editPreviewTitle}
          description={copy.settings.editPreviewDescription}
          className="lg:col-span-3"
        >
          <form onSubmit={handlePreviewSubmit} noValidate className="space-y-4">
            <FormField
              id="student-display-name-preview"
              label={copy.settings.displayNameField}
              required
              requiredText={uiCopy.actions.requiredIndicator}
              error={nameError}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  value={displayName}
                  onChange={(event) => {
                    setDisplayName(event.target.value);
                    setPreviewNotice(false);
                    if (nameError) setNameError(null);
                  }}
                />
              )}
            </FormField>

            {previewNotice ? (
              <Alert variant="info" title={copy.settings.previewOnlyTitle}>
                <p>{copy.settings.saveUnavailableFeedback}</p>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                className="min-h-11 sm:min-h-11"
              >
                {copy.settings.savePreviewAction}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 sm:min-h-11"
                onClick={handleResetPreview}
              >
                {copy.settings.resetPreviewAction}
              </Button>
            </div>
          </form>
        </SectionCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-5 lg:items-start">
        <SectionCard
          title={copy.settings.languageTitle}
          description={copy.settings.languageDescription}
          className="lg:col-span-2"
          actions={
            <Globe className="size-5 text-secondary" aria-hidden="true" />
          }
        >
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">
                {copy.settings.currentLocaleLabel}
              </p>
              <p className="text-base font-semibold text-foreground">
                {locale === 'en'
                  ? copy.settings.englishOption
                  : copy.settings.indonesianOption}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                asChild
                size="sm"
                className="min-h-11 flex-1 sm:min-h-11 sm:flex-none"
                variant={locale === 'en' ? 'default' : 'outline'}
              >
                <Link
                  href={localeHref('/app/settings', 'en')}
                  aria-current={locale === 'en' ? 'true' : undefined}
                >
                  {copy.settings.englishOption}
                </Link>
              </Button>
              <Button
                asChild
                size="sm"
                className="min-h-11 flex-1 sm:min-h-11 sm:flex-none"
                variant={locale === 'id' ? 'default' : 'outline'}
              >
                <Link
                  href={localeHref('/app/settings', 'id')}
                  aria-current={locale === 'id' ? 'true' : undefined}
                >
                  {copy.settings.indonesianOption}
                </Link>
              </Button>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.settings.localePolicyNote}
            </p>
          </div>
        </SectionCard>

        <SectionCard
          title={copy.settings.securityTitle}
          description={copy.settings.securityDescription}
          className="lg:col-span-3"
          actions={
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
          }
        >
          <div className="space-y-4">
            <dl className="divide-y divide-border text-sm">
              <div className="space-y-0.5 pb-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.settings.authMethodLabel}
                </dt>
                <dd className="font-medium text-foreground">
                  {copy.settings.authMethodValue}
                </dd>
              </div>
              <div className="space-y-0.5 py-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.settings.passwordResetLabel}
                </dt>
                <dd className="text-muted-foreground">
                  {copy.settings.passwordResetUnavailable}
                </dd>
              </div>
              <div className="space-y-0.5 pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.settings.googleLinkLabel}
                </dt>
                <dd className="text-muted-foreground">
                  {copy.settings.googleLinkUnavailable}
                </dd>
              </div>
            </dl>

            <div className="space-y-3 border-t border-border pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    {copy.settings.signOutTitle}
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {copy.settings.signOutDescription}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 shrink-0 sm:min-h-11"
                  loading={signOutPending}
                  onClick={() => void handleSignOut()}
                >
                  <LogOut className="size-4" aria-hidden="true" />
                  <span>{copy.settings.signOutAction}</span>
                </Button>
              </div>
              {signOutError ? (
                <p
                  role="alert"
                  className="text-xs font-medium text-destructive"
                >
                  {signOutError}
                </p>
              ) : null}
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
