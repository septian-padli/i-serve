'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Moon, Sun } from 'lucide-react';
import { toast } from 'sonner';
import type { SignInMethods } from '@/contracts/dto/sign-in-methods';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  identityClient,
} from '@/features/identity/api-client';
import {
  PageHeader,
  SectionCard,
  StatusBadge,
  type PageHeaderProps,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { SegmentedSwitch } from '@/components/ui/segmented-switch';
import { getSharedSettingsCopy } from './settings-copy';
import { SignInMethodsCard } from './sign-in-methods-card';
import {
  signInMethodsClient,
  signInMethodsProblemCopy,
} from './sign-in-methods-client';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TIME_ZONE_LABELS, TIME_ZONES, toTimeZone } from '@/lib/time-zone';
import { CACHE_CLEAR_EVENT } from '@/lib/query/protected-query-provider';

export interface AccountSettingsViewProps {
  /** Route of this settings page, used to rebuild locale switch links. */
  settingsPath: string;
  breadcrumbs: NonNullable<PageHeaderProps['breadcrumbs']>;
  breadcrumbLabel?: string;
  description?: string;
  /**
   * When true, Google-only accounts set their initial password inside the
   * profile/password modal rather than inline inside SignInMethodsCard.
   */
  allowSetPasswordInDialog?: boolean;
  /** Optional role-specific section rendered after Sign-in methods. */
  extraSection?: React.ReactNode;
}

/**
 * Canonical account settings surface shared by Student and Lecturer routes:
 * Account & preferences (summary + EN/ID and Dark/Light segmented switches),
 * Profile and password (inline display name + password modal), and Sign-in methods.
 */
export function AccountSettingsView({
  settingsPath,
  breadcrumbs,
  breadcrumbLabel,
  description,
  allowSetPasswordInDialog = true,
  extraSection,
}: AccountSettingsViewProps) {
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
  const uiCopy = getUiCopy(locale);
  const sharedRoot = getSharedSettingsCopy(locale);
  const copy = sharedRoot.workspace;
  const sharedCopy = sharedRoot.signInMethods;

  const etagRef = React.useRef<string | null>(null);
  const passwordFormId = React.useId();
  const [signInMethods, setSignInMethods] =
    React.useState<SignInMethods | null>(null);

  const [displayName, setDisplayName] = React.useState(profile.name);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const [profilePending, setProfilePending] = React.useState(false);

  const [localePending, setLocalePending] = React.useState<UiLocale | null>(
    null,
  );
  const [timeZonePending, setTimeZonePending] = React.useState(false);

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
      : allowSetPasswordInDialog && signInMethods.canSetPassword
        ? 'set'
        : null
    : allowSetPasswordInDialog
      ? null
      : 'change';

  const googleOnlyWithoutInlineSet =
    !allowSetPasswordInDialog &&
    signInMethods !== null &&
    !signInMethods.hasPassword;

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
      toast.success(copy.appearanceSaved);
    }
    appearanceNotifiedRef.current = {
      saved: appearanceSaved,
      error: appearanceError,
    };
  }, [appearanceError, appearanceSaved, copy.appearanceSaved]);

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
      setNameError(copy.nameRequired);
      return;
    }
    if (trimmed.length < 2) {
      setNameError(copy.nameTooShort);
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
      toast.success(copy.profileSavedFeedback);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiProblemError && error.status === 412) {
        const refreshed = await identityClient.getMe().catch(() => null);
        if (refreshed) {
          etagRef.current = refreshed.etag;
          updateProfile(refreshed.data);
          setDisplayName(refreshed.data.name);
        }
        toast.error(copy.staleProfileError);
      } else {
        toast.error(
          error instanceof ApiProblemError
            ? error.message
            : copy.profileSaveError,
        );
      }
    } finally {
      setProfilePending(false);
    }
  };

  const handleTimeZoneChange = async (nextZone: string) => {
    if (nextZone === profile.preferredTimeZone) return;
    setTimeZonePending(true);
    try {
      const etag = await ensureEtag();
      const updated = await identityClient.updateMe(
        { preferredTimeZone: toTimeZone(nextZone) },
        etag,
      );
      etagRef.current = updated.etag;
      updateProfile(updated.data);
      // Cached day-bucketed lists were computed for the previous zone.
      window.dispatchEvent(new CustomEvent(CACHE_CLEAR_EVENT));
      toast.success(copy.timeZoneSavedFeedback);
      router.refresh();
    } catch (error) {
      if (error instanceof ApiProblemError && error.status === 412) {
        const refreshed = await identityClient.getMe().catch(() => null);
        if (refreshed) {
          etagRef.current = refreshed.etag;
          updateProfile(refreshed.data);
          setDisplayName(refreshed.data.name);
        }
        toast.error(copy.staleProfileError);
      } else {
        toast.error(
          error instanceof ApiProblemError
            ? error.message
            : copy.timeZoneSaveError,
        );
      }
    } finally {
      setTimeZonePending(false);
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
      toast.success(copy.localeSavedFeedback);
      router.push(localeHref(settingsPath, nextLocale));
      router.refresh();
    } catch (error) {
      if (error instanceof ApiProblemError && error.status === 412) {
        const refreshed = await identityClient.getMe().catch(() => null);
        if (refreshed) {
          etagRef.current = refreshed.etag;
          updateProfile(refreshed.data);
          setDisplayName(refreshed.data.name);
        }
        toast.error(copy.staleProfileError);
      } else {
        toast.error(
          error instanceof ApiProblemError
            ? error.message
            : copy.localeSaveError,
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
      toast.error(copy.currentPasswordRequired);
      return;
    }
    if (newPassword.length < 8) {
      toast.error(
        isSetMode ? sharedCopy.setPasswordMinLength : copy.newPasswordMinLength,
      );
      return;
    }
    if (newPassword.length > 128) {
      toast.error(sharedCopy.setPasswordMaxLength);
      return;
    }
    if (!isSetMode && newPassword === currentPassword) {
      toast.error(copy.newPasswordSameAsCurrent);
      return;
    }
    if (confirmPassword !== newPassword) {
      toast.error(
        isSetMode
          ? sharedCopy.setPasswordMismatch
          : copy.confirmPasswordMismatch,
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
      toast.success(copy.passwordSavedFeedback);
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
          toast.error(copy.passwordInvalidCurrent);
        } else {
          toast.error(error.message || copy.passwordSaveError);
        }
      } else {
        toast.error(copy.passwordSaveError);
      }
    } finally {
      setPasswordPending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={copy.title}
        description={description ?? sharedRoot.description}
        breadcrumbs={breadcrumbs}
        breadcrumbLabel={breadcrumbLabel}
      />

      <SectionCard
        title={copy.accountPreferencesTitle}
        description={copy.accountPreferencesDescription}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">{uiCopy.roles[profile.role]}</Badge>
            <StatusBadge
              status={profile.status === 'active' ? 'active' : 'inactive'}
              label={uiCopy.statuses[profile.status]}
              locale={locale}
            />
          </div>
        }
      >
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="min-w-0 space-y-0.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.nameLabel}
            </dt>
            <dd className="font-semibold leading-snug break-words text-foreground">
              {profile.name}
            </dd>
          </div>
          <div className="min-w-0 space-y-0.5">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.emailLabel}
            </dt>
            <dd className="font-medium leading-snug break-words text-foreground">
              {profile.email}
            </dd>
          </div>
          <div className="min-w-0 space-y-0.5 sm:col-span-2 lg:col-span-1">
            <dt className="text-xs font-medium text-muted-foreground">
              {copy.slugLabel}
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
                  {copy.languageLabel}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.languageHelper}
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
                    ariaLabel: 'English (EN)',
                    title: 'English (EN)',
                  },
                  {
                    value: 'id',
                    label: 'ID',
                    ariaLabel: 'Bahasa Indonesia (ID)',
                    title: 'Bahasa Indonesia (ID)',
                  },
                ]}
              />
            </div>
          </div>
          <div className="py-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <p
                  id="settings-time-zone-label"
                  className="text-sm font-medium leading-snug text-foreground"
                >
                  {copy.timeZoneLabel}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.timeZoneHelper}
                </p>
              </div>
              <Select
                value={profile.preferredTimeZone}
                onValueChange={(nextZone) =>
                  void handleTimeZoneChange(nextZone)
                }
                disabled={timeZonePending}
              >
                <SelectTrigger
                  size="sm"
                  className="w-28 shrink-0"
                  aria-labelledby="settings-time-zone-label"
                  aria-busy={timeZonePending}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  {TIME_ZONES.map((zone) => (
                    <SelectItem key={zone} value={zone}>
                      {TIME_ZONE_LABELS[zone]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="pt-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0 space-y-0.5">
                <p
                  id="settings-appearance-label"
                  className="text-sm font-medium leading-snug text-foreground"
                >
                  {copy.appearanceLabel}
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {copy.appearanceDescription}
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
                    ariaLabel: copy.darkModeOption,
                    title: copy.darkModeOption,
                  },
                  {
                    value: 'light',
                    label: <Sun className="size-4" aria-hidden="true" />,
                    ariaLabel: copy.lightModeOption,
                    title: copy.lightModeOption,
                  },
                ]}
              />
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title={copy.securityTitle}
        description={copy.securityDescription}
      >
        <div className="divide-y divide-border">
          <form
            onSubmit={(event) => void handleProfileSubmit(event)}
            noValidate
            className="space-y-3 pb-5"
          >
            <FormField
              id="settings-profile-name"
              label={copy.nameLabel}
              description={copy.editProfileDescription}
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
                    {copy.saveProfileAction}
                  </Button>
                </div>
              )}
            </FormField>
          </form>

          <div className="pt-5">
            {googleOnlyWithoutInlineSet ? (
              <div className="min-w-0 space-y-0.5">
                <h3 className="text-sm font-semibold text-foreground">
                  {sharedCopy.changePasswordUnavailableTitle}
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {sharedCopy.changePasswordUnavailableBody}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-sm font-semibold text-foreground">
                    {passwordMode === 'set'
                      ? sharedCopy.setPasswordTitle
                      : copy.changePasswordTitle}
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {passwordMode === 'set'
                      ? sharedCopy.setPasswordDescription
                      : copy.changePasswordDescription}
                  </p>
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
                    : copy.changePasswordTitle}
                </Button>
              </div>
            )}
          </div>
        </div>
      </SectionCard>

      <Dialog
        open={passwordDialogOpen}
        locale={locale}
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
            : copy.changePasswordTitle
        }
        description={
          passwordMode === 'set'
            ? sharedCopy.setPasswordDescription
            : copy.changePasswordDescription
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
              {copy.cancelAction}
            </Button>
            <Button
              type="submit"
              form={passwordFormId}
              loading={passwordPending}
            >
              {passwordMode === 'set'
                ? sharedCopy.setPasswordAction
                : copy.savePasswordAction}
            </Button>
          </>
        }
      >
        <form
          id={passwordFormId}
          onSubmit={(event) => void handlePasswordSubmit(event)}
          noValidate
          className="space-y-4"
        >
          {passwordMode === 'change' ? (
            <FormField
              id="settings-current-password"
              label={copy.currentPasswordLabel}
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
                : copy.newPasswordLabel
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
                : copy.confirmPasswordLabel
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
            label={copy.showPasswordsLabel}
            className="items-center px-0"
          />
        </form>
      </Dialog>

      <SignInMethodsCard
        locale={locale}
        onMethodsChange={setSignInMethods}
        showSetPassword={!allowSetPasswordInDialog}
        refreshKey={methodsRefreshKey}
      />

      {extraSection}
    </div>
  );
}
