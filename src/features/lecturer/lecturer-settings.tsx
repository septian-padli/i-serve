'use client';

import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { LegalDocumentsCard } from '@/features/legal/legal-documents-card';
import { AccountSettingsView } from '@/features/settings/account-settings-view';
import { getLecturerCopy } from './copy';

export function LecturerSettings() {
  const { locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  return (
    <AccountSettingsView
      settingsPath="/admin/settings"
      breadcrumbs={[
        { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
        { label: copy.nav.settings },
      ]}
      breadcrumbLabel={copy.nav.workspaceNavLabel}
      description={copy.settings.description}
      allowSetPasswordInDialog
      extraSection={<LegalDocumentsCard locale={locale} />}
    />
  );
}
