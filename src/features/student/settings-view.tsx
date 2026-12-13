'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Globe,
  KeyRound,
  LogOut,
  Mic,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { getUiCopy } from '@/lib/ui/i18n';
import { AppearanceSettings } from '@/features/settings/appearance-settings';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  identityClient,
} from '@/features/identity/api-client';
import { PageHeader, SectionCard, StatusBadge } from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { getStudentUiCopy } from './student-copy';
import { SignInMethodsCard } from '@/features/settings/sign-in-methods-card';
import { getSharedSettingsCopy } from '@/features/settings/settings-copy';
import type { SignInMethods } from '@/contracts/dto/sign-in-methods';
import { formatStudentDate } from './student-helpers';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return `${parts[0].charAt(0)}${parts[parts.length - 1].charAt(0)}`.toUpperCase();
}

export function StudentSettingsView() {
  const router = useRouter();
  const { profile, locale, updateProfile } = useProtectedSession();
  const copy = getStudentUiCopy(locale);
  const uiCopy = getUiCopy(locale);

  const etagRef = React.useRef<string | null>(null);
  const [signInMethods, setSignInMethods] =
    React.useState<SignInMethods | null>(null);
  const sharedCopy = getSharedSettingsCopy(locale).signInMethods;

  const [displayName, setDisplayName] = React.useState(profile.name);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [profileFeedback, setProfileFeedback] = React.useState<string | null>(
    null,
  );
  const [profileSaveError, setProfileSaveError] = React.useState<string | null>(
    null,
  );
  const [profilePending, setProfilePending] = React.useState(false);

  const [localePending, setLocalePending] = React.useState<UiLocale | null>(
    null,
  );
  const [localeFeedback, setLocaleFeedback] = React.useState<string | null>(
    null,
  );
  const [localeError, setLocaleError] = React.useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [passwordFeedback, setPasswordFeedback] = React.useState<string | null>(
    null,
  );
  const [passwordPending, setPasswordPending] = React.useState(false);

  const [signOutPending, setSignOutPending] = React.useState(false);
  const [signOutError, setSignOutError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let active = true;
    void identityClient
      .getMe()
      .then((res) => {
        if (!active) return;
        etagRef.current = res.etag;
      })
      .catch(() => {
        // ETag will be fetched on demand when saving
      });
    return () => {
      active = false;
    };
  }, []);

  async function ensureEtag(): Promise<string> {
    if (etagRef.current) return etagRef.current;
    const latest = await identityClient.getMe();
    etagRef.current = latest.etag;
    if (!latest.etag) {
      throw new Error('Missing profile ETag');
    }
    return latest.etag;
  }

  const handleProfileSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      setNameError(copy.settings.displayNameRequired);
      setProfileFeedback(null);
      setProfileSaveError(null);
      return;
    }
    if (trimmed.length < 2) {
      setNameError(copy.settings.displayNameTooShort);
      setProfileFeedback(null);
      setProfileSaveError(null);
      return;
    }

    setNameError(null);
    setProfileFeedback(null);
    setProfileSaveError(null);
    setProfilePending(true);

    try {
      const etag = await ensureEtag();
      const updated = await identityClient.updateMe({ name: trimmed }, etag);
      etagRef.current = updated.etag;
      updateProfile(updated.data);
      setDisplayName(updated.data.name);
      setProfileFeedback(copy.settings.profileSavedFeedback);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiProblemError && error.status === 412) {
        const refreshed = await identityClient.getMe().catch(() => null);
        if (refreshed) {
          etagRef.current = refreshed.etag;
          updateProfile(refreshed.data);
          setDisplayName(refreshed.data.name);
        }
        setProfileSaveError(copy.settings.staleProfileError);
      } else {
        setProfileSaveError(
          error instanceof ApiProblemError
            ? error.message
            : copy.settings.profileSaveError,
        );
      }
    } finally {
      setProfilePending(false);
    }
  };

  const handleResetProfile = () => {
    setDisplayName(profile.name);
    setNameError(null);
    setProfileFeedback(null);
    setProfileSaveError(null);
  };

  const handleLocaleChange = async (nextLocale: UiLocale) => {
    setLocaleFeedback(null);
    setLocaleError(null);
    setLocalePending(nextLocale);
    try {
      const etag = await ensureEtag();
      const updated = await identityClient.updateMe(
        { preferredLocale: nextLocale },
        etag,
      );
      etagRef.current = updated.etag;
      updateProfile(updated.data);
      setLocaleFeedback(copy.settings.localeSavedFeedback);
      router.push(localeHref('/app/settings', nextLocale));
      router.refresh();
    } catch (error) {
      if (error instanceof ApiProblemError && error.status === 412) {
        const refreshed = await identityClient.getMe().catch(() => null);
        if (refreshed) {
          etagRef.current = refreshed.etag;
          updateProfile(refreshed.data);
          setDisplayName(refreshed.data.name);
        }
        setLocaleError(copy.settings.staleProfileError);
      } else {
        setLocaleError(
          error instanceof ApiProblemError
            ? error.message
            : copy.settings.localeSaveError,
        );
      }
    } finally {
      setLocalePending(null);
    }
  };

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordFeedback(null);

    if (!currentPassword) {
      setPasswordError(copy.settings.currentPasswordRequired);
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError(copy.settings.newPasswordMinLength);
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError(copy.settings.newPasswordSameAsCurrent);
      return;
    }
    if (confirmPassword !== newPassword) {
      setPasswordError(copy.settings.confirmPasswordMismatch);
      return;
    }

    setPasswordPending(true);
    try {
      await identityClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback(copy.settings.passwordChangedFeedback);
    } catch (error) {
      if (error instanceof ApiProblemError) {
        if (
          error.code === 'INVALID_PASSWORD' ||
          error.message.toLowerCase().includes('invalid password')
        ) {
          setPasswordError(copy.settings.passwordChangeInvalidCurrent);
        } else {
          setPasswordError(error.message || copy.settings.passwordChangeError);
        }
      } else {
        setPasswordError(copy.settings.passwordChangeError);
      }
    } finally {
      setPasswordPending(false);
    }
  };

  const handleSignOut = async () => {
    setSignOutPending(true);
    setSignOutError(null);
    try {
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
          className="lg:col-span-3"
          actions={
            <UserRound
              className="size-5 text-muted-foreground"
              aria-hidden="true"
            />
          }
        >
          <div className="space-y-5">
            <dl className="space-y-4 text-sm">
              <div className="flex items-start gap-3.5">
                <span
                  aria-hidden="true"
                  className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary-subtle text-sm font-semibold text-accent-foreground ring-1 ring-primary/15"
                >
                  {getInitials(profile.name)}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <dt className="sr-only">{copy.settings.nameLabel}</dt>
                    <dd className="min-w-0 text-base font-semibold leading-snug break-words text-foreground">
                      {profile.name}
                    </dd>
                    <Badge
                      variant="default"
                      aria-label={`${copy.settings.roleLabel}: ${uiCopy.roles[profile.role]}`}
                    >
                      {uiCopy.roles[profile.role]}
                    </Badge>
                  </div>
                  <div>
                    <dt className="sr-only">{copy.settings.emailLabel}</dt>
                    <dd className="text-sm leading-snug break-all text-muted-foreground">
                      {profile.email}
                    </dd>
                  </div>
                </div>
              </div>

              <div className="border-t border-border pt-3.5">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.settings.createdLabel}
                </dt>
                <dd className="mt-0.5 text-sm font-medium leading-snug tabular-nums text-foreground">
                  {formatStudentDate(profile.createdAt, locale)}
                </dd>
              </div>
            </dl>

            <form
              onSubmit={(event) => void handleProfileSubmit(event)}
              noValidate
              className="space-y-4 border-t border-border pt-4"
            >
              <FormField
                id="student-display-name"
                label={copy.settings.displayNameField}
                required
                requiredText={uiCopy.actions.requiredIndicator}
                error={nameError}
              >
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    value={displayName}
                    disabled={profilePending}
                    onChange={(event) => {
                      setDisplayName(event.target.value);
                      setProfileFeedback(null);
                      setProfileSaveError(null);
                      if (nameError) setNameError(null);
                    }}
                  />
                )}
              </FormField>

              {profileFeedback ? (
                <Alert variant="success">{profileFeedback}</Alert>
              ) : null}
              {profileSaveError ? (
                <Alert variant="destructive">{profileSaveError}</Alert>
              ) : null}

              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="submit"
                  variant="default"
                  size="sm"
                  loading={profilePending}
                  className="min-h-11 sm:min-h-11"
                >
                  {copy.settings.saveProfileAction}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={profilePending}
                  className="min-h-11 sm:min-h-11"
                  onClick={handleResetProfile}
                >
                  {copy.settings.resetProfileAction}
                </Button>
              </div>
            </form>
          </div>
        </SectionCard>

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
                type="button"
                size="sm"
                className="min-h-11 flex-1 sm:min-h-11 sm:flex-none"
                variant={locale === 'en' ? 'default' : 'outline'}
                loading={localePending === 'en'}
                disabled={localePending !== null}
                aria-pressed={locale === 'en'}
                onClick={() => void handleLocaleChange('en')}
              >
                {copy.settings.englishOption}
              </Button>
              <Button
                type="button"
                size="sm"
                className="min-h-11 flex-1 sm:min-h-11 sm:flex-none"
                variant={locale === 'id' ? 'default' : 'outline'}
                loading={localePending === 'id'}
                disabled={localePending !== null}
                aria-pressed={locale === 'id'}
                onClick={() => void handleLocaleChange('id')}
              >
                {copy.settings.indonesianOption}
              </Button>
            </div>
            {localeFeedback ? (
              <Alert variant="success">{localeFeedback}</Alert>
            ) : null}
            {localeError ? (
              <Alert variant="destructive">{localeError}</Alert>
            ) : null}
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.settings.localePolicyNote}
            </p>
          </div>
        </SectionCard>
      </div>
      <AppearanceSettings />
      <div className="grid gap-6 lg:grid-cols-5 lg:items-start">
        <SectionCard
          title={copy.settings.securityTitle}
          description={copy.settings.securityDescription}
          className="lg:col-span-3"
          actions={
            <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
          }
        >
          <div className="space-y-5">
            {signInMethods && !signInMethods.hasPassword ? (
              <div className="space-y-1 rounded-xl border border-border p-4">
                <p className="text-sm font-semibold text-foreground">
                  {sharedCopy.changePasswordUnavailableTitle}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {sharedCopy.changePasswordUnavailableBody}
                </p>
              </div>
            ) : (
              <form
                onSubmit={(event) => void handleChangePassword(event)}
                noValidate
                className="space-y-4 rounded-xl border border-border p-4"
              >
                <div className="flex items-start gap-2">
                  <KeyRound
                    className="mt-0.5 size-4 shrink-0 text-primary"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5">
                    <h3 className="text-sm font-semibold text-foreground">
                      {copy.settings.changePasswordTitle}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {copy.settings.changePasswordDescription}
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField
                    id="student-current-password"
                    label={copy.settings.currentPasswordLabel}
                    required
                    requiredText={uiCopy.actions.requiredIndicator}
                    className="sm:col-span-2"
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        type="password"
                        autoComplete="current-password"
                        disabled={passwordPending}
                        value={currentPassword}
                        onChange={(event) => {
                          setCurrentPassword(event.target.value);
                          setPasswordError(null);
                          setPasswordFeedback(null);
                        }}
                      />
                    )}
                  </FormField>

                  <FormField
                    id="student-new-password"
                    label={copy.settings.newPasswordLabel}
                    required
                    requiredText={uiCopy.actions.requiredIndicator}
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        type="password"
                        autoComplete="new-password"
                        disabled={passwordPending}
                        value={newPassword}
                        onChange={(event) => {
                          setNewPassword(event.target.value);
                          setPasswordError(null);
                          setPasswordFeedback(null);
                        }}
                      />
                    )}
                  </FormField>

                  <FormField
                    id="student-confirm-password"
                    label={copy.settings.confirmPasswordLabel}
                    required
                    requiredText={uiCopy.actions.requiredIndicator}
                  >
                    {(fieldProps) => (
                      <Input
                        {...fieldProps}
                        type="password"
                        autoComplete="new-password"
                        disabled={passwordPending}
                        value={confirmPassword}
                        onChange={(event) => {
                          setConfirmPassword(event.target.value);
                          setPasswordError(null);
                          setPasswordFeedback(null);
                        }}
                      />
                    )}
                  </FormField>
                </div>

                {passwordFeedback ? (
                  <Alert variant="success">{passwordFeedback}</Alert>
                ) : null}
                {passwordError ? (
                  <Alert variant="destructive">{passwordError}</Alert>
                ) : null}

                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  loading={passwordPending}
                  className="min-h-11 sm:min-h-11"
                >
                  {copy.settings.changePasswordAction}
                </Button>
              </form>
            )}

            <dl className="divide-y divide-border text-sm">
              {signInMethods ? (
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <div className="space-y-0.5">
                    <dt className="text-xs font-medium text-muted-foreground">
                      {copy.settings.authMethodLabel}
                    </dt>
                    <dd className="font-medium text-foreground">
                      {signInMethods.hasPassword
                        ? sharedCopy.passwordMethodTitle
                        : sharedCopy.googleMethodTitle}
                    </dd>
                  </div>
                  <StatusBadge
                    status={signInMethods.hasPassword ? 'active' : 'inactive'}
                    label={
                      signInMethods.hasPassword
                        ? sharedCopy.passwordMethodSetBadge
                        : sharedCopy.googleConnectedBadge
                    }
                    locale={locale}
                    className="shrink-0"
                  />
                </div>
              ) : null}
              <div className="space-y-0.5 pt-3">
                <dt className="text-xs font-medium text-muted-foreground">
                  {copy.settings.passwordResetLabel}
                </dt>
                <dd className="text-xs leading-relaxed text-muted-foreground">
                  {copy.settings.passwordResetDescription}{' '}
                  <Link
                    href={localeHref('/forgot-password', locale)}
                    className="font-medium text-primary underline-offset-4 hover:underline"
                  >
                    {copy.settings.passwordResetAction}
                  </Link>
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

        <SectionCard
          title={copy.settings.audioPrivacyTitle}
          description={copy.settings.audioPrivacyDescription}
          className="lg:col-span-2"
          actions={<Mic className="size-5 text-secondary" aria-hidden="true" />}
        >
          <div className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
            <p className="text-sm font-medium text-foreground">
              {copy.settings.audioPrivacyBody}
            </p>
            <p>{copy.settings.audioPrivacyDetail}</p>
          </div>
        </SectionCard>
      </div>

      <SignInMethodsCard locale={locale} onMethodsChange={setSignInMethods} />
    </div>
  );
}
