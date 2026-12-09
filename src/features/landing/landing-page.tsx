import * as React from 'react';
import Link from 'next/link';
import { BookOpen, Check, Mic, MessageSquare, Volume2 } from 'lucide-react';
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

export function LandingPage({
  locale = 'en',
  loginHref = '/login',
  registerHref = '/register',
  className,
}: LandingPageProps) {
  const copy = getLandingCopy(locale);
  const uiCopy = getUiCopy(locale);

  return (
    <div className={cn('space-y-12 sm:space-y-16', className)}>
      {/* Hero & content structure overview */}
      <section
        aria-labelledby="landing-hero-title"
        className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-start lg:gap-10"
      >
        <div className="space-y-5">
          <p className="text-sm font-semibold text-primary">
            {copy.hero.moduleLabel}
          </p>
          <h1
            id="landing-hero-title"
            className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl"
          >
            {copy.hero.title}
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {copy.hero.lead}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button asChild size="lg">
              <Link href={registerHref}>{copy.hero.primaryCta}</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href={loginHref}>{copy.hero.secondaryCta}</Link>
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            {copy.hero.bilingualNote}
          </p>
        </div>

        <Card className="border-border bg-card">
          <CardHeader className="pb-4">
            <div className="flex items-center gap-2 text-secondary">
              <BookOpen className="size-4 shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold tracking-wide uppercase">
                {copy.structureCard.hierarchyLabel}
              </span>
            </div>
            <CardTitle className="text-lg">
              {copy.structureCard.title}
            </CardTitle>
            <CardDescription>{copy.structureCard.subtitle}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ol className="space-y-2.5">
              {copy.structureCard.hierarchySteps.map((step) => (
                <li
                  key={step}
                  className="rounded-md border border-border bg-background px-3.5 py-2.5 text-sm font-medium text-foreground"
                >
                  {step}
                </li>
              ))}
            </ol>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {copy.structureCard.independenceNote}
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Independent speaking activities */}
      <section aria-labelledby="landing-activities-title" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <h2
            id="landing-activities-title"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            {copy.activitiesSection.title}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            {copy.activitiesSection.description}
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3 md:gap-5">
          {copy.activitiesSection.items.map((item) => {
            const Icon = ACTIVITY_ICONS[item.id];
            return (
              <Card key={item.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex size-10 items-center justify-center rounded-md bg-primary-subtle text-primary">
                      <Icon className="size-5" aria-hidden={true} />
                    </div>
                    <Badge variant="neutral">{item.tag}</Badge>
                  </div>
                  <CardTitle>{item.title}</CardTitle>
                  <CardDescription>{item.description}</CardDescription>
                </CardHeader>
                <CardContent className="pt-0">
                  <p className="border-t border-border pt-3 text-xs font-medium text-muted-foreground">
                    {item.assessmentTiming}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Role entry comparison */}
      <section aria-labelledby="landing-roles-title" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <h2
            id="landing-roles-title"
            className="text-2xl font-semibold tracking-tight text-foreground"
          >
            {copy.rolesSection.title}
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            {copy.rolesSection.description}
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          {copy.rolesSection.items.map((item) => {
            const isStudent = item.role === 'student';
            return (
              <Card key={item.role} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle>{item.title}</CardTitle>
                    <Badge variant={isStudent ? 'default' : 'secondary'}>
                      {uiCopy.roles[item.role]}
                    </Badge>
                  </div>
                  <CardDescription>{item.description}</CardDescription>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2.5 text-sm text-foreground">
                    {item.capabilities.map((capability) => (
                      <li key={capability} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 size-4 shrink-0 text-primary"
                          aria-hidden="true"
                        />
                        <span>{capability}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
                <CardFooter>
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

      {/* Research boundary & voice privacy note */}
      <section aria-labelledby="landing-scope-title">
        <Card className="border-border bg-muted/60 shadow-none">
          <CardHeader className="pb-3">
            <CardTitle id="landing-scope-title" className="text-base">
              {copy.scopeSection.title}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm leading-relaxed text-muted-foreground">
            <p>{copy.scopeSection.body}</p>
            <p className="font-medium text-foreground">
              {copy.scopeSection.privacyNote}
            </p>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
