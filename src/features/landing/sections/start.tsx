import Link from 'next/link';

import { SectionHeader } from '@/components/patterns/section-header';
import { Button } from '@/components/ui/button';
import { Heading, Text } from '@/components/ui/typography';
import type { LandingCopy } from '../landing-copy';

export function StartSection({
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
  const { start } = copy;

  return (
    <section
      id="start"
      data-landing-section="start"
      aria-labelledby="landing-start-title"
      className="landing-section"
    >
      <div className="landing-wrap">
        <SectionHeader
          id="landing-start-title"
          eyebrow={start.eyebrow}
          title={start.title}
          description={start.description}
          className="mb-8"
        />

        <ol className="grid gap-5 sm:grid-cols-3 sm:gap-6 sm:border-t sm:border-line-strong sm:pt-6">
          {start.steps.map((step) => (
            <li
              key={step.step}
              className="flex flex-col gap-2 border-l border-line-strong pl-4 sm:border-l-0 sm:pl-0"
            >
              <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-brand-fuchsia-line bg-brand-fuchsia-wash text-sm font-semibold text-brand-fuchsia-deep">
                {step.step}
              </span>
              <Heading as="h3" role="subsection" className="mt-1 text-balance">
                {step.title}
              </Heading>
              <Text role="supporting" className="max-w-[42ch]">
                {step.detail}
              </Text>
            </li>
          ))}
        </ol>

        <div className="mt-10 flex flex-col gap-5 rounded-2xl border border-line-strong bg-brand-fuchsia-wash p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-3">
            {dashboardHref ? (
              <Button asChild size="lg">
                <Link href={dashboardHref}>{copy.nav.dashboardCta}</Link>
              </Button>
            ) : (
              <>
                <Button asChild size="lg">
                  <Link href={registerHref}>{start.primaryCta}</Link>
                </Button>
                <Button asChild variant="outline" size="lg">
                  <Link href={loginHref}>{start.secondaryCta}</Link>
                </Button>
              </>
            )}
          </div>
          <Text role="caption" className="max-w-[60ch]">
            {start.privacyNote}
          </Text>
        </div>
      </div>
    </section>
  );
}
