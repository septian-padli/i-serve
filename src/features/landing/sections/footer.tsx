'use client';

import type { LandingCopy } from '../landing-copy';

export function LandingFooter({ copy }: { copy: LandingCopy }) {
  const year = new Date().getFullYear();

  return (
    <footer className="landing-footer">
      <div className="landing-wrap landing-footer__main">
        <div className="landing-footer__brand">
          <p className="landing-footer__wordmark">
            <span aria-hidden="true" className="landing-footer__mark">
              iS
            </span>
            i-serve
          </p>
          <p className="landing-footer__tagline">{copy.closing.footerNote}</p>
        </div>
        <nav
          aria-label={copy.nav.pageSectionsLabel}
          className="landing-footer__links"
        >
          {copy.closing.footerLinks.map((link) => (
            <a key={link.href} href={link.href} className="landing-nav-link">
              {link.label}
            </a>
          ))}
        </nav>
      </div>
      <div className="landing-wrap landing-footer__legal">
        <p>© {year} i-serve · Beyond the Menu</p>
        <p>{copy.closing.footerRights}</p>
        <a href="#scene-arrival" className="landing-footer__top">
          {copy.closing.footerBackToTop}
        </a>
      </div>
    </footer>
  );
}
