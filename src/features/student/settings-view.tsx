'use client';

import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { AccountSettingsView } from '@/features/settings/account-settings-view';
import { getStudentUiCopy } from './student-copy';

export function StudentSettingsView() {
  const { locale } = useProtectedSession();
  const copy = getStudentUiCopy(locale);

  return (
    <AccountSettingsView
      settingsPath="/app/settings"
      breadcrumbs={[
        { label: copy.nav.home, href: localeHref('/app', locale) },
        { label: copy.nav.settings },
      ]}
    />
  );
}
