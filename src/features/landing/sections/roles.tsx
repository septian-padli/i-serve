'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ArrowRight, Check } from 'lucide-react';
import type { LandingCopy } from '../landing-copy';
import { MagneticLink, SectionHeading } from './shared';

type RoleCopy = LandingCopy['roles']['student'];

function RolePanel({
  variant,
  role,
  cta,
}: {
  variant: 'student' | 'lecturer';
  role: RoleCopy;
  cta: ReactNode;
}) {
  return (
    <article
      className={`landing-role landing-role--${variant}`}
      data-reveal-item
    >
      <span className="landing-role__badge">{role.badge}</span>
      <h3 className="landing-h3">{role.title}</h3>
      <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
        {role.description}
      </p>
      <ul>
        {role.points.map((point) => (
          <li key={point}>
            <Check aria-hidden="true" className="size-4" />
            <span>{point}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2">{cta}</div>
    </article>
  );
}

export function RolesSection({
  copy,
  loginHref,
  registerHref,
  dashboardHref = null,
}: {
  copy: LandingCopy;
  loginHref: string;
  registerHref: string;
  dashboardHref?: string | null;
}) {
  return (
    <section
      id="scene-roles"
      data-scene="roles"
      data-polarity="light"
      aria-labelledby="scene-roles-title"
      className="landing-section"
    >
      <div className="landing-wrap">
        <div
          className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-end"
          data-reveal
        >
          <SectionHeading
            id="scene-roles-title"
            titleLead={copy.roles.titleLead}
            titleAccent={copy.roles.titleAccent}
          />
          <div className="flex flex-col gap-3 lg:pb-2">
            <p className="landing-lead">{copy.roles.description}</p>
            <p className="landing-note">{copy.roles.roleSeparationNote}</p>
          </div>
        </div>

        <div
          className="landing-roles__grid"
          data-reveal-group
          data-reveal-stagger="0.14"
        >
          <RolePanel
            variant="student"
            role={copy.roles.student}
            cta={
              dashboardHref ? (
                <MagneticLink href={dashboardHref} className="w-full sm:w-auto">
                  {copy.nav.dashboardCta}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </MagneticLink>
              ) : (
                <MagneticLink href={registerHref} className="w-full sm:w-auto">
                  {copy.roles.student.ctaLabel}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </MagneticLink>
              )
            }
          />

          <RolePanel
            variant="lecturer"
            role={copy.roles.lecturer}
            cta={
              dashboardHref ? (
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto"
                >
                  <Link href={dashboardHref}>{copy.nav.dashboardCta}</Link>
                </Button>
              ) : (
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="w-full sm:w-auto"
                >
                  <Link href={loginHref}>{copy.roles.lecturer.ctaLabel}</Link>
                </Button>
              )
            }
          />
        </div>
      </div>
    </section>
  );
}
