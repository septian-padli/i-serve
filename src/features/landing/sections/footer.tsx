import Image from 'next/image';
import Link from 'next/link';
import type { UiLocale } from '@/lib/ui/types';
import type { LandingCopy } from '../landing-copy';

export function LandingFooter({
  copy,
  locale = 'en',
}: {
  copy: LandingCopy;
  locale?: UiLocale;
}) {
  const year = new Date().getFullYear();
  const { footer } = copy;

  return (
    <footer className="landing-footer landing-night">
      <div className="landing-wrap landing-footer__main">
        <div className="landing-footer__brand">
          <p className="landing-footer__wordmark">
            <Image
              src="/assets/logo/icon-primary.webp"
              alt=""
              width={32}
              height={32}
              aria-hidden="true"
              className="landing-footer__mark"
            />
            i-serve
          </p>
          <p className="landing-footer__tagline">{footer.tagline}</p>
        </div>
        <nav
          aria-label={copy.nav.pageSectionsLabel}
          className="landing-footer__links"
        >
          {footer.links.map((link) => (
            <a key={link.href} href={link.href} className="landing-nav-link">
              {link.label}
            </a>
          ))}
        </nav>
      </div>
      <div className="landing-wrap landing-footer__legal">
        <div className="landing-footer__legal-group">
          <p className="landing-footer__legal-copy">
            © {year} i-serve · {footer.rights}
          </p>
          <nav
            aria-label={footer.legalNavLabel}
            className="landing-footer__legal-links"
          >
            {footer.legalLinks.map((link) => (
              <Link
                key={link.href}
                href={`${link.href}?locale=${locale}`}
                className="landing-footer__legal-link inline-flex min-h-11 items-center sm:min-h-8"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
        <a
          href="#hero"
          className="landing-footer__top inline-flex min-h-11 items-center"
        >
          <span aria-hidden="true" className="landing-footer__top-arrow">
            ↑
          </span>
          {footer.backToTop}
        </a>
      </div>
    </footer>
  );
}
