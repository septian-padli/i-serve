'use client';

import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { AccountSettingsView } from '@/features/settings/account-settings-view';
import { ResearchConsentSection } from '@/features/privacy/research-consent-section';
import { SectionCard } from '@/components/patterns';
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
      description={copy.settings.description}
      allowSetPasswordInDialog={false}
      extraSection={
        <div className="space-y-4">
          <SectionCard
            title={copy.settings.audioPrivacyTitle}
            description={copy.settings.audioPrivacyDescription}
          >
            <div className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
              <p className="text-sm font-medium text-foreground">
                {copy.settings.audioPrivacyBody}
              </p>
              <p>{copy.settings.audioPrivacyDetail}</p>
            </div>
          </SectionCard>
          <ResearchConsentSection locale={locale} />
        </div>
      }
    />
  );
}
