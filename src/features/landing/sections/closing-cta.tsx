import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/typography';
import type { LandingCopy } from '../landing-copy';
import { VoiceOrbScene } from '../illustrations/voice-orb-scene';
import '../finale.css';

export interface ClosingCtaProps {
  copy: LandingCopy;
  loginHref: string;
  registerHref: string;
  dashboardHref?: string | null;
}

/**
 * Closing call to action for the Getting Started section. Authentication-aware:
 * signed-in visitors get their role dashboard, visitors get registration and
 * sign-in. The luminous orb is a static decorative companion, never a control.
 */
export function ClosingCta({
  copy,
  loginHref,
  registerHref,
  dashboardHref = null,
}: ClosingCtaProps) {
  const { start } = copy;

  return (
    <div className="landing-finale" data-landing-finale>
      <div className="landing-finale__copy">
        <h3 className="landing-display landing-display--xl landing-finale__title">
          {start.closing.titleLead} <em>{start.closing.titleAccent}</em>
        </h3>
        <Text role="supporting" className="landing-finale__description">
          {start.closing.description}
        </Text>
        <div className="landing-finale__actions">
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
        <Text role="caption" className="landing-finale__privacy">
          {start.privacyNote}
        </Text>
      </div>
      <div className="landing-finale__art">
        <VoiceOrbScene />
      </div>
    </div>
  );
}
