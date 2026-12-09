import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Check,
  Languages,
  Mic,
  MessageSquare,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { getLandingCopy, type LandingActivitySummary } from './landing-copy';

export interface LandingPageProps {
  locale?: UiLocale;
  loginHref?: string;
  registerHref?: string;
  className?: string;
}

const ACTIVITY_ICONS: Record<
  LandingActivitySummary['id'],
  React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>
> = {
  conversation: MessageSquare,
  activity: Mic,
  vocab_focus: Volume2,
};

interface SectionHeadingProps {
  index: string;
  title: string;
  description: string;
  id: string;
}

function SectionHeading({
  index,
  title,
  description,
  id,
}: SectionHeadingProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-6">
      <p
        aria-hidden="true"
        className="text-xs font-semibold tracking-wide text-secondary uppercase sm:pt-1.5"
      >
        {index}
      </p>
      <div className="max-w-2xl space-y-2">
        <h2
          id={id}
          className="text-2xl font-semibold tracking-tight text-foreground"
        >
          {title}
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
          {description}
        </p>
      </div>
    </div>
  );
}

export function LandingPage({
  locale = 'en',
  loginHref = '/login',
  registerHref = '/register',
  className,
}: LandingPageProps) {
  const copy = getLandingCopy(locale);
  const uiCopy = getUiCopy(locale);

  return (
    <div className={cn('space-y-14 sm:space-y-20', className)}>
      <section
        aria-labelledby="landing-hero-title"
        className="grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-center lg:gap-14"
      >
        <div className="min-w-0 space-y-6">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="h-px w-10 bg-primary" />
            <p className="text-sm font-semibold text-primary">
              {copy.hero.moduleLabel}
            </p>
          </div>
          <h1
            id="landing-hero-title"
            className="max-w-2xl text-4xl font-bold leading-[1.08] tracking-tight text-foreground sm:text-5xl"
          >
            {copy.hero.title}
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {copy.hero.lead}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button asChild size="lg">
              <Link href={registerHref}>
                {copy.hero.primaryCta}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href={loginHref}>{copy.hero.secondaryCta}</Link>
            </Button>
          </div>
          <p className="flex max-w-xl items-start gap-2 text-sm leading-relaxed text-muted-foreground">
            <Languages
              className="mt-0.5 size-4 shrink-0 text-secondary"
              aria-hidden="true"
            />
            <span>{copy.hero.bilingualNote}</span>
          </p>
        </div>

        <aside
          aria-labelledby="landing-structure-title"
          className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-7"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-secondary uppercase">
              <BookOpen className="size-4" aria-hidden="true" />
              <span>{copy.structureCard.hierarchyLabel}</span>
            </p>
            <Badge variant="info">{copy.hero.foundationBadge}</Badge>
          </div>
          <h2
            id="landing-structure-title"
            className="mt-3 text-xl font-semibold tracking-tight text-foreground"
          >
            {copy.structureCard.title}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            {copy.structureCard.subtitle}
          </p>
          <ol className="mt-5 space-y-0">
            {copy.structureCard.hierarchySteps.map((step, index) => {
              const isLast =
                index === copy.structureCard.hierarchySteps.length - 1;
              return (
                <li key={step} className="relative flex gap-3 pb-4 last:pb-0">
                  {isLast ? null : (
                    <span
                      aria-hidden="true"
                      className="absolute left-[15px] top-8 h-[calc(100%-1.25rem)] w-px bg-border"
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-background text-xs font-semibold text-secondary"
                  >
                    {index + 1}
                  </span>
                  <span className="pt-1.5 text-sm font-medium leading-snug text-foreground">
                    {step}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="mt-5 space-y-2 border-t border-border pt-4">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.structureCard.independenceNote}
            </p>
            <p className="text-xs font-medium leading-relaxed text-foreground">
              {copy.hero.foundationNote}
            </p>
          </div>
        </aside>
      </section>

      <section aria-labelledby="landing-activities-title" className="space-y-6">
        <SectionHeading
          id="landing-activities-title"
          index="01"
          title={copy.activitiesSection.title}
          description={copy.activitiesSection.description}
        />
        <div className="grid gap-4 md:grid-cols-3 md:gap-5">
          {copy.activitiesSection.items.map((item) => {
            const Icon = ACTIVITY_ICONS[item.id];
            return (
              <Card key={item.id} className="flex flex-col">
                <CardHeader className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex size-10 items-center justify-center rounded-md bg-primary-subtle text-primary">
                      <Icon className="size-5" aria-hidden={true} />
                    </span>
                    <Badge variant="neutral">{item.tag}</Badge>
                  </div>
                  <CardTitle>{item.title}</CardTitle>
                  <CardDescription className="leading-relaxed">
                    {item.description}
                  </CardDescription>
                </CardHeader>
                <CardContent className="mt-auto pt-0">
                  <p className="border-t border-border pt-3 text-xs font-medium leading-relaxed text-muted-foreground">
                    {item.assessmentTiming}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="landing-roles-title" className="space-y-6">
        <SectionHeading
          id="landing-roles-title"
          index="02"
          title={copy.rolesSection.title}
          description={copy.rolesSection.description}
        />
        <div className="grid gap-5 md:grid-cols-2">
          {copy.rolesSection.items.map((item) => {
            const isStudent = item.role === 'student';
            return (
              <Card
                key={item.role}
                className={cn(
                  'flex flex-col border-t-2',
                  isStudent ? 'border-t-primary' : 'border-t-secondary',
                )}
              >
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>{item.title}</CardTitle>
                    <Badge variant={isStudent ? 'default' : 'secondary'}>
                      {uiCopy.roles[item.role]}
                    </Badge>
                  </div>
                  <CardDescription className="leading-relaxed">
                    {item.description}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2.5 text-sm text-foreground">
                    {item.capabilities.map((capability) => (
                      <li key={capability} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span className="leading-relaxed">{capability}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter className="mt-auto">
                  <Button
                    asChild
                    variant={isStudent ? 'default' : 'outline'}
                    className="w-full sm:w-auto"
                  >
                    <Link href={isStudent ? registerHref : loginHref}>
                      {item.ctaLabel}
                    </Link>
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="landing-scope-title" className="space-y-6">
        <SectionHeading
          id="landing-scope-title"
          index="03"
          title={copy.scopeSection.title}
          description={copy.scopeSection.body}
        />
        <Card className="border-border bg-info-subtle shadow-none">
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:gap-4 sm:p-6">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md border border-blue-200 bg-card text-info">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground">
                {copy.scopeSection.privacyLabel}
              </h3>
              <p className="text-sm leading-relaxed text-info-subtle-foreground">
                {copy.scopeSection.privacyNote}
              </p>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
