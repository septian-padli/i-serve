'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Globe, KeyRound, ShieldCheck } from 'lucide-react';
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
import { AppearanceSettings } from '@/features/settings/appearance-settings';
import { SignInMethodsCard } from '@/features/settings/sign-in-methods-card';
import { getSharedSettingsCopy } from '@/features/settings/settings-copy';
import type { SignInMethods } from '@/contracts/dto/sign-in-methods';
import { getLecturerCopy } from './copy';

export function LecturerSettings() {
  const router = useRouter();
  const { profile, locale, updateProfile } = useProtectedSession();
  const copy = getLecturerCopy(locale);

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
      setNameError(copy.settings.nameRequired);
      setProfileFeedback(null);
      setProfileSaveError(null);
      return;
    }
    if (trimmed.length < 2) {
      setNameError(copy.settings.nameTooShort);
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
      router.push(localeHref('/admin/settings', nextLocale));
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
      setPasswordFeedback(copy.settings.passwordSavedFeedback);
    } catch (error) {
      if (error instanceof ApiProblemError) {
        if (
          error.code === 'INVALID_PASSWORD' ||
          error.message.toLowerCase().includes('invalid password')
        ) {
          setPasswordError(copy.settings.passwordInvalidCurrent);
        } else {
          setPasswordError(error.message || copy.settings.passwordSaveError);
        }
      } else {
        setPasswordError(copy.settings.passwordSaveError);
      }
    } finally {
      setPasswordPending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.settings.title}
        description={copy.settings.description}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          { label: copy.nav.settings },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        status={<StatusBadge status={profile.status} locale={locale} />}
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
                <Badge variant="default">
                  {locale === 'id' ? 'Dosen' : 'Lecturer'}
                </Badge>
              </dd>
            </div>
            <div className="min-w-0 space-y-0.5">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.statusLabel}
              </dt>
              <dd>
                <StatusBadge status={profile.status} locale={locale} />
              </dd>
            </div>
            <div className="min-w-0 space-y-0.5 sm:col-span-2">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.slugLabel}
              </dt>
              <dd className="text-xs leading-snug text-muted-foreground">
                {profile.slug}
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard
          title={copy.settings.preferencesTitle}
          description={copy.settings.preferencesDescription}
          className="lg:col-span-3"
          actions={
            <Globe className="size-5 text-secondary" aria-hidden="true" />
          }
        >
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {copy.settings.languageLabel}
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  type="button"
                  className="min-h-11 flex-1 sm:min-h-9 sm:flex-none"
                  variant={locale === 'en' ? 'default' : 'outline'}
                  size="sm"
                  loading={localePending === 'en'}
                  disabled={localePending !== null}
                  aria-pressed={locale === 'en'}
                  onClick={() => void handleLocaleChange('en')}
                >
                  English (EN)
                </Button>
                <Button
                  type="button"
                  className="min-h-11 flex-1 sm:min-h-9 sm:flex-none"
                  variant={locale === 'id' ? 'default' : 'outline'}
                  size="sm"
                  loading={localePending === 'id'}
                  disabled={localePending !== null}
                  aria-pressed={locale === 'id'}
                  onClick={() => void handleLocaleChange('id')}
                >
                  Bahasa Indonesia (ID)
                </Button>
              </div>
            </div>
            {localeFeedback ? (
              <Alert variant="success">{localeFeedback}</Alert>
            ) : null}
            {localeError ? (
              <Alert variant="destructive">{localeError}</Alert>
            ) : null}
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.settings.languageHelper}
            </p>
          </div>
        </SectionCard>
      </div>
      <AppearanceSettings />
      <SectionCard
        title={copy.settings.securityTitle}
        description={copy.settings.securityDescription}
        actions={
          <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
        }
      >
        <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={(event) => void handleProfileSubmit(event)}
            noValidate
            className="space-y-4 rounded-xl border border-border p-4"
          >
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-foreground">
                {copy.settings.editProfileTitle}
              </h3>
              <p className="text-xs text-muted-foreground">
                {copy.settings.editProfileDescription}
              </p>
            </div>

            <FormField
              id="settings-profile-name"
              label={copy.settings.nameLabel}
              error={nameError}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  disabled={profilePending}
                  value={displayName}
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

            <Button
              type="submit"
              variant="default"
              size="sm"
              loading={profilePending}
            >
              {copy.settings.saveProfileAction}
            </Button>
          </form>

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

              <div className="grid gap-3">
                <FormField
                  id="settings-current-password"
                  label={copy.settings.currentPasswordLabel}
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
                  id="settings-new-password"
                  label={copy.settings.newPasswordLabel}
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
                  id="settings-confirm-password"
                  label={copy.settings.confirmPasswordLabel}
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
              >
                {copy.settings.savePasswordAction}
              </Button>
            </form>
          )}
        </div>

        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          {copy.settings.signOutNote}
        </p>
      </SectionCard>

      <SignInMethodsCard locale={locale} onMethodsChange={setSignInMethods} />
    </div>
  );
}
