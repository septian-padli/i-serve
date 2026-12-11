'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { ArrowRight, Check } from 'lucide-react';
import type { LandingCopy } from '../landing-copy';
import { MagneticLink, SectionHeading } from './shared';

export function RolesSection({
  copy,
  loginHref,
  registerHref,
}: {
  copy: LandingCopy;
  loginHref: string;
  registerHref: string;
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
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] lg:items-end">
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

        <div className="landing-roles__grid">
          <article className="landing-role landing-role--student">
            <span className="landing-role__badge">
              {copy.roles.student.badge}
            </span>
            <h3 className="landing-h3">{copy.roles.student.title}</h3>
            <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
              {copy.roles.student.description}
            </p>
            <ul>
              {copy.roles.student.points.map((point) => (
                <li key={point}>
                  <Check aria-hidden="true" className="size-4" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2">
              <MagneticLink href={registerHref} className="w-full sm:w-auto">
                {copy.roles.student.ctaLabel}
                <ArrowRight aria-hidden="true" className="size-4" />
              </MagneticLink>
            </div>
          </article>

          <article className="landing-role landing-role--lecturer">
            <span className="landing-role__badge">
              {copy.roles.lecturer.badge}
            </span>
            <h3 className="landing-h3">{copy.roles.lecturer.title}</h3>
            <p className="text-sm leading-relaxed text-[var(--ink-soft)]">
              {copy.roles.lecturer.description}
            </p>
            <ul>
              {copy.roles.lecturer.points.map((point) => (
                <li key={point}>
                  <Check aria-hidden="true" className="size-4" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <div className="mt-2">
              <Button
                asChild
                variant="editorialOutline"
                size="editorial"
                className="w-full sm:w-auto"
              >
                <Link href={loginHref}>{copy.roles.lecturer.ctaLabel}</Link>
              </Button>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
