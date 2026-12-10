import type { UiLocale } from '@/lib/ui/types';
import { LandingExperience } from './landing-experience';

export interface LandingPageProps {
  locale?: UiLocale;
  loginHref?: string;
  registerHref?: string;
  enHref?: string;
  idHref?: string;
  className?: string;
}

export function LandingPage({
  locale = 'en',
  loginHref = '/login',
  registerHref = '/register',
  enHref = '/?locale=en',
  idHref = '/?locale=id',
  className,
}: LandingPageProps) {
  return (
    <LandingExperience
      locale={locale}
      loginHref={loginHref}
      registerHref={registerHref}
      enHref={enHref}
      idHref={idHref}
      className={className}
    />
  );
}
