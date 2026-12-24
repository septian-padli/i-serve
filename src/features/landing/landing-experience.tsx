import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { SkipLink } from '@/components/layout/skip-link';
import { getLandingCopy } from './landing-copy';
import {
  ActivitiesSection,
  HeroSection,
  LandingFooter,
  LandingHeader,
  StartSection,
} from './sections';
import './landing.css';

export interface LandingExperienceProps {
  locale: UiLocale;
  loginHref: string;
  registerHref: string;
  enHref: string;
  idHref: string;
  dashboardHref?: string | null;
  className?: string;
}

/**
 * Compact public landing: introduction, activity overview and a three-step
 * start. Pure server composition — no scroll choreography, WebGL or previews.
 */
export function LandingExperience({
  locale,
  loginHref,
  registerHref,
  enHref,
  idHref,
  dashboardHref = null,
  className,
}: LandingExperienceProps) {
  const copy = getLandingCopy(locale);
  const uiCopy = getUiCopy(locale);

  return (
    <div lang={locale} className={cn('landing-root flex flex-col', className)}>
      <SkipLink label={copy.nav.skipToContent} />

      <LandingHeader
        copy={copy}
        uiCopy={uiCopy}
        locale={locale}
        loginHref={loginHref}
        registerHref={registerHref}
        dashboardHref={dashboardHref}
        idHref={idHref}
        enHref={enHref}
      />

      <main id="main-content" tabIndex={-1} className="relative outline-none">
        <HeroSection
          copy={copy}
          loginHref={loginHref}
          registerHref={registerHref}
          dashboardHref={dashboardHref}
        />
        <div className="landing-night" data-landing-environment="night">
          <ActivitiesSection copy={copy} />
          <StartSection
            copy={copy}
            loginHref={loginHref}
            registerHref={registerHref}
            dashboardHref={dashboardHref}
          />
        </div>
      </main>

      <LandingFooter copy={copy} locale={locale} />
    </div>
  );
}
