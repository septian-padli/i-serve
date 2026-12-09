'use client';

import * as React from 'react';
import Link from 'next/link';
import { localeHref } from '@/features/application/locale';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  DemoNotice,
  PageHeader,
  SectionCard,
  StatusBadge,
} from '@/components/patterns';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { getLecturerCopy } from './copy';
import { LecturerRouteStrip } from './shared';

export function LecturerSettings() {
  const { profile, locale } = useProtectedSession();
  const copy = getLecturerCopy(locale);

  return (
    <div className="space-y-6">
      <LecturerRouteStrip locale={locale} />

      <PageHeader
        title={copy.settings.title}
        description={copy.settings.description}
        breadcrumbs={[
          { label: copy.nav.dashboard, href: localeHref('/admin', locale) },
          { label: copy.nav.settings },
        ]}
        breadcrumbLabel={copy.nav.workspaceNavLabel}
        status={<Badge variant="secondary">{profile.role}</Badge>}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title={copy.settings.profileTitle}
          description={copy.settings.profileDescription}
        >
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.nameLabel}
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {profile.name}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.emailLabel}
              </dt>
              <dd className="mt-1 text-sm text-foreground">{profile.email}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.roleLabel}
              </dt>
              <dd className="mt-1">
                <Badge variant="secondary">
                  {locale === 'id' ? 'Dosen' : 'Lecturer'}
                </Badge>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.statusLabel}
              </dt>
              <dd className="mt-1">
                <StatusBadge status={profile.status} locale={locale} />
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-muted-foreground">
                {copy.settings.slugLabel}
              </dt>
              <dd className="mt-1 text-xs text-muted-foreground">
                {profile.slug}
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard
          title={copy.settings.preferencesTitle}
          description={copy.settings.preferencesDescription}
        >
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                {copy.settings.languageLabel}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  asChild
                  variant={locale === 'en' ? 'default' : 'outline'}
                  size="sm"
                >
                  <Link href={localeHref('/admin/settings', 'en')}>
                    English (EN)
                  </Link>
                </Button>
                <Button
                  asChild
                  variant={locale === 'id' ? 'default' : 'outline'}
                  size="sm"
                >
                  <Link href={localeHref('/admin/settings', 'id')}>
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
      >
        <div className="space-y-6">
          <DemoNotice
            variant="unavailable"
            title={copy.settings.passwordNoticeTitle}
            description={copy.settings.passwordNoticeBody}
            locale={locale}
          />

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

          <div className="flex flex-wrap items-center gap-3">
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
