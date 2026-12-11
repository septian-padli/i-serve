'use client';

import * as React from 'react';
import Link from 'next/link';
import { Globe, ShieldCheck } from 'lucide-react';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import { PageHeader, SectionCard, StatusBadge } from '@/components/patterns';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { getLecturerCopy } from './copy';

export function LecturerSettings() {
  const { profile, locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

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
                  asChild
                  className="min-h-11 flex-1 sm:min-h-9 sm:flex-none"
                  variant={locale === 'en' ? 'default' : 'outline'}
                  size="sm"
                >
                  <Link
                    href={localeHref('/admin/settings', 'en')}
                    aria-current={locale === 'en' ? 'true' : undefined}
                  >
                    English (EN)
                  </Link>
                </Button>
                <Button
                  asChild
                  className="min-h-11 flex-1 sm:min-h-9 sm:flex-none"
                  variant={locale === 'id' ? 'default' : 'outline'}
                  size="sm"
                >
                  <Link
                    href={localeHref('/admin/settings', 'id')}
                    aria-current={locale === 'id' ? 'true' : undefined}
                  >
                    Bahasa Indonesia (ID)
                  </Link>
                </Button>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.settings.languageHelper}
            </p>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title={copy.settings.securityTitle}
        description={copy.settings.securityDescription}
        actions={
          <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
        }
      >
        <div className="space-y-4">
          <Alert variant="info" title={copy.settings.passwordNoticeTitle}>
            <p className="text-sm leading-relaxed">
              {copy.settings.passwordNoticeBody}
            </p>
          </Alert>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              id="settings-profile-name"
              label={copy.settings.nameLabel}
            >
              {(fieldProps) => (
                <Input {...fieldProps} disabled value={profile.name} readOnly />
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
                  disabled
                  value=""
                  readOnly
                  placeholder="••••••••"
                />
              )}
            </FormField>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button type="button" variant="outline" disabled>
              {copy.settings.saveProfileDisabled}
            </Button>
            <Button type="button" variant="outline" disabled>
              {copy.settings.savePasswordDisabled}
            </Button>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            {copy.settings.signOutNote}
          </p>
        </div>
      </SectionCard>
    </div>
  );
}
