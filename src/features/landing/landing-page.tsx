import type { UiLocale } from '@/lib/ui/types';
import { LandingExperience } from './landing-experience';

export interface LandingPageProps {
  locale?: UiLocale;
  loginHref?: string;
  registerHref?: string;
  enHref?: string;
  idHref?: string;
  dashboardHref?: string | null;
  className?: string;
}

export function LandingPage({
  locale = 'en',
  loginHref = '/login',
  registerHref = '/register',
  enHref = '/?locale=en',
  idHref = '/?locale=id',
  dashboardHref = null,
  className,
}: LandingPageProps) {
  return (
    <LandingExperience
      locale={locale}
      loginHref={loginHref}
      registerHref={registerHref}
      enHref={enHref}
      idHref={idHref}
      dashboardHref={dashboardHref}
      className={className}
    />
  );
}
