'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, Moon, Sun } from 'lucide-react';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  identityClient,
} from '@/features/identity/api-client';
import { PageHeader, SectionCard, StatusBadge } from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { SegmentedSwitch } from '@/components/ui/segmented-switch';
import { SignInMethodsCard } from '@/features/settings/sign-in-methods-card';
import {
  signInMethodsClient,
  signInMethodsProblemCopy,
} from '@/features/settings/sign-in-methods-client';
import { getSharedSettingsCopy } from '@/features/settings/settings-copy';
import type { SignInMethods } from '@/contracts/dto/sign-in-methods';
import { toast } from 'sonner';
import { getLecturerCopy } from './copy';

export function LecturerSettings() {
  const router = useRouter();
  const {
    profile,
    locale,
    updateProfile,
    appearance,
    setAppearance,
    appearancePending,
    appearanceError,
    appearanceSaved,
  } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  const etagRef = React.useRef<string | null>(null);
  const [signInMethods, setSignInMethods] =
    React.useState<SignInMethods | null>(null);
  const sharedCopy = getSharedSettingsCopy(locale).signInMethods;

  const [displayName, setDisplayName] = React.useState(profile.name);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [profilePending, setProfilePending] = React.useState(false);

  const [localePending, setLocalePending] = React.useState<UiLocale | null>(
    null,
  );

  const [currentPassword, setCurrentPassword] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [passwordPending, setPasswordPending] = React.useState(false);
  const [showPasswords, setShowPasswords] = React.useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = React.useState(false);
  const [methodsRefreshKey, setMethodsRefreshKey] = React.useState(0);
  const passwordMode: 'change' | 'set' | null = signInMethods
    ? signInMethods.hasPassword
      ? 'change'
      : signInMethods.canSetPassword
        ? 'set'
        : null
    : null;

  const appearanceNotifiedRef = React.useRef({
    saved: appearanceSaved,
    error: appearanceError,
  });

  React.useEffect(() => {
    if (
      appearanceError &&
      appearanceError !== appearanceNotifiedRef.current.error
    ) {
      toast.error(appearanceError);
    } else if (appearanceSaved && !appearanceNotifiedRef.current.saved) {
      toast.success(copy.settings.appearanceSaved);
    }
    appearanceNotifiedRef.current = {
      saved: appearanceSaved,
      error: appearanceError,
    };
  }, [appearanceError, appearanceSaved, copy.settings.appearanceSaved]);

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
      return;
    }
    if (trimmed.length < 2) {
      setNameError(copy.settings.nameTooShort);
      return;
    }

    setNameError(null);
    setProfilePending(true);

    try {
      const etag = await ensureEtag();
      const updated = await identityClient.updateMe({ name: trimmed }, etag);
      etagRef.current = updated.etag;
      updateProfile(updated.data);
      setDisplayName(updated.data.name);
      toast.success(copy.settings.profileSavedFeedback);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiProblemError && error.status === 412) {
        const refreshed = await identityClient.getMe().catch(() => null);
        if (refreshed) {
          etagRef.current = refreshed.etag;
          updateProfile(refreshed.data);
          setDisplayName(refreshed.data.name);
        }
        toast.error(copy.settings.staleProfileError);
      } else {
        toast.error(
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
    if (nextLocale === locale) return;
    setLocalePending(nextLocale);
    try {
      const etag = await ensureEtag();
      const updated = await identityClient.updateMe(
        { preferredLocale: nextLocale },
        etag,
      );
      etagRef.current = updated.etag;
      updateProfile(updated.data);
      toast.success(copy.settings.localeSavedFeedback);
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
        toast.error(copy.settings.staleProfileError);
      } else {
        toast.error(
          error instanceof ApiProblemError
            ? error.message
            : copy.settings.localeSaveError,
        );
      }
    } finally {
      setLocalePending(null);
    }
  };

  function resetPasswordFields() {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPasswords(false);
  }

  function openPasswordDialog() {
    resetPasswordFields();
    setPasswordDialogOpen(true);
  }

  function closePasswordDialog() {
    resetPasswordFields();
    setPasswordDialogOpen(false);
  }

  const handlePasswordSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!passwordMode) return;
    const isSetMode = passwordMode === 'set';

    if (!isSetMode && !currentPassword) {
      toast.error(copy.settings.currentPasswordRequired);
      return;
    }
    if (newPassword.length < 8) {
      toast.error(
        isSetMode
          ? sharedCopy.setPasswordMinLength
          : copy.settings.newPasswordMinLength,
      );
      return;
    }
    if (newPassword.length > 128) {
      toast.error(sharedCopy.setPasswordMaxLength);
      return;
    }
    if (!isSetMode && newPassword === currentPassword) {
      toast.error(copy.settings.newPasswordSameAsCurrent);
      return;
    }
    if (confirmPassword !== newPassword) {
      toast.error(
        isSetMode
          ? sharedCopy.setPasswordMismatch
          : copy.settings.confirmPasswordMismatch,
      );
      return;
    }

    setPasswordPending(true);
    try {
      if (isSetMode) {
        const next = await signInMethodsClient.setPassword({
          newPassword,
          confirmPassword,
        });
        setSignInMethods(next);
        setMethodsRefreshKey((value) => value + 1);
        resetPasswordFields();
        setPasswordDialogOpen(false);
        toast.success(sharedCopy.setPasswordSuccess);
        return;
      }
      await identityClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      resetPasswordFields();
      setPasswordDialogOpen(false);
      toast.success(copy.settings.passwordSavedFeedback);
    } catch (error) {
      if (isSetMode) {
        if (
          error instanceof ApiProblemError &&
          (error.status === 428 || error.code === 'PRECONDITION_REQUIRED')
        ) {
          toast.error(sharedCopy.reauthRequiredBody);
        } else {
          toast.error(signInMethodsProblemCopy(error, sharedCopy));
        }
        return;
      }
      if (error instanceof ApiProblemError) {
        if (
          error.code === 'INVALID_PASSWORD' ||
          error.message.toLowerCase().includes('invalid password')
        ) {
          toast.error(copy.settings.passwordInvalidCurrent);
        } else {
          toast.error(error.message || copy.settings.passwordSaveError);
        }
      } else {
        toast.error(copy.settings.passwordSaveError);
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
      />

      <SectionCard
        title={copy.settings.accountPreferencesTitle}
        description={copy.settings.accountPreferencesDescription}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">
              {locale === 'id' ? 'Dosen' : 'Lecturer'}
            </Badge>
            <StatusBadge status={profile.status} locale={locale} />
          </div>
        }
      >
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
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
          <div className="min-w-0 space-y-0.5 sm:col-span-2 lg:col-span-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.settings.slugLabel}
            </dt>
            <dd
              className="truncate font-mono text-xs leading-relaxed text-muted-foreground"
              title={profile.slug}
            >
              {profile.slug}
            </dd>
          </div>
        </dl>

        <div className="mt-5 divide-y divide-border border-t border-border">
          <div className="py-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <p
                  id="settings-language-label"
                  className="text-sm font-medium leading-snug text-foreground"
                >
                  {copy.settings.languageLabel}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.settings.languageHelper}
                </p>
              </div>
              <SegmentedSwitch
                value={locale}
                onValueChange={(nextLocale) =>
                  void handleLocaleChange(nextLocale)
                }
                ariaLabelledBy="settings-language-label"
                busy={localePending !== null}
                disabled={localePending !== null}
                options={[
                  {
                    value: 'en',
                    label: 'EN',
                    title: 'English (EN)',
                  },
                  {
                    value: 'id',
                    label: 'ID',
                    title: 'Bahasa Indonesia (ID)',
                  },
                ]}
              />
            </div>
          </div>

          <div className="pt-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <p
                  id="settings-appearance-label"
                  className="text-sm font-medium leading-snug text-foreground"
                >
                  {copy.settings.appearanceLabel}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.settings.appearanceDescription}
                </p>
              </div>
              <SegmentedSwitch
                value={appearance}
                onValueChange={(nextAppearance) =>
                  void setAppearance(nextAppearance)
                }
                ariaLabelledBy="settings-appearance-label"
                busy={appearancePending}
                disabled={appearancePending}
                options={[
                  {
                    value: 'dark',
                    label: <Moon className="size-4" aria-hidden="true" />,
                    ariaLabel: copy.settings.darkModeOption,
                    title: copy.settings.darkModeOption,
                  },
                  {
                    value: 'light',
                    label: <Sun className="size-4" aria-hidden="true" />,
                    ariaLabel: copy.settings.lightModeOption,
                    title: copy.settings.lightModeOption,
                  },
                ]}
              />
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title={copy.settings.securityTitle}
        description={copy.settings.securityDescription}
      >
        <div className="divide-y divide-border">
          <form
            onSubmit={(event) => void handleProfileSubmit(event)}
            noValidate
            className="space-y-3 pb-5"
          >
            <FormField
              id="settings-profile-name"
              label={copy.settings.nameLabel}
              description={copy.settings.editProfileDescription}
              error={nameError}
            >
              {(fieldProps) => (
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <Input
                    {...fieldProps}
                    className="sm:flex-1"
                    disabled={profilePending}
                    value={displayName}
                    onChange={(event) => {
                      setDisplayName(event.target.value);
                      if (nameError) setNameError(null);
                    }}
                  />
                  <Button
                    type="submit"
                    variant="default"
                    size="default"
                    className="w-full shrink-0 sm:w-auto"
                    loading={profilePending}
                  >
                    {copy.settings.saveProfileAction}
                  </Button>
                </div>
              )}
            </FormField>
          </form>

          <div className="pt-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-2">
                <KeyRound
                  className="mt-0.5 size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-sm font-semibold text-foreground">
                    {passwordMode === 'set'
                      ? sharedCopy.setPasswordTitle
                      : copy.settings.changePasswordTitle}
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {passwordMode === 'set'
                      ? sharedCopy.setPasswordDescription
                      : copy.settings.changePasswordDescription}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="default"
                className="w-full shrink-0 sm:w-auto"
                disabled={passwordMode === null}
                onClick={openPasswordDialog}
              >
                {passwordMode === 'set'
                  ? sharedCopy.setPasswordAction
                  : copy.settings.changePasswordTitle}
              </Button>
            </div>
          </div>
        </div>
      </SectionCard>

      <Dialog
        open={passwordDialogOpen}
        onOpenChange={(open) => {
          if (open) {
            setPasswordDialogOpen(true);
          } else {
            closePasswordDialog();
          }
        }}
        title={
          passwordMode === 'set'
            ? sharedCopy.setPasswordTitle
            : copy.settings.changePasswordTitle
        }
        description={
          passwordMode === 'set'
            ? sharedCopy.setPasswordDescription
            : copy.settings.changePasswordDescription
        }
        closeOnBackdropClick={!passwordPending}
        closeOnEscape={!passwordPending}
        maxWidthClassName="max-w-md"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={closePasswordDialog}
              disabled={passwordPending}
            >
              {copy.common.cancel}
            </Button>
            <Button
              type="submit"
              form="lecturer-password-form"
              loading={passwordPending}
            >
              {passwordMode === 'set'
                ? sharedCopy.setPasswordAction
                : copy.settings.savePasswordAction}
            </Button>
          </>
        }
      >
        <form
          id="lecturer-password-form"
          onSubmit={(event) => void handlePasswordSubmit(event)}
          noValidate
          className="space-y-4"
        >
          {passwordMode === 'change' ? (
            <FormField
              id="settings-current-password"
              label={copy.settings.currentPasswordLabel}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  type={showPasswords ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={passwordPending}
                  value={currentPassword}
                  onChange={(event) => {
                    setCurrentPassword(event.target.value);
                  }}
                />
              )}
            </FormField>
          ) : null}

          <FormField
            id="settings-new-password"
            label={
              passwordMode === 'set'
                ? sharedCopy.setPasswordNewLabel
                : copy.settings.newPasswordLabel
            }
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                disabled={passwordPending}
                value={newPassword}
                onChange={(event) => {
                  setNewPassword(event.target.value);
                }}
              />
            )}
          </FormField>

          <FormField
            id="settings-confirm-password"
            label={
              passwordMode === 'set'
                ? sharedCopy.setPasswordConfirmLabel
                : copy.settings.confirmPasswordLabel
            }
          >
            {(fieldProps) => (
              <Input
                {...fieldProps}
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                disabled={passwordPending}
                value={confirmPassword}
                onChange={(event) => {
                  setConfirmPassword(event.target.value);
                }}
              />
            )}
          </FormField>

          <Checkbox
            id="settings-show-passwords"
            checked={showPasswords}
            disabled={passwordPending}
            onChange={(event) => setShowPasswords(event.target.checked)}
            label={copy.settings.showPasswordsLabel}
            className="items-center px-0"
          />
        </form>
      </Dialog>

      <SignInMethodsCard
        locale={locale}
        onMethodsChange={setSignInMethods}
        showSetPassword={false}
        refreshKey={methodsRefreshKey}
      />
    </div>
  );
}
