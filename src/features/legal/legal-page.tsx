'use client';

import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { PublicShell } from '@/components/layout/public-shell';
import { RichTextContent } from '@/components/patterns';
import type { RichTextDocument } from '@/components/patterns/rich-text-types';
import { Button } from '@/components/ui/button';
import { Heading, Text } from '@/components/ui/typography';
import { localeHref } from '@/features/application/locale';
import type { UiLocale } from '@/lib/ui/types';
import {
  collectRichTextHeadings,
  formatLegalUpdatedAt,
  isRichTextDocumentEmpty,
} from './legal-content';
import { getLegalCopy, type LegalDocumentId } from './legal-copy';

export interface LegalPageProps {
  document: LegalDocumentId;
  locale: UiLocale;
  content: RichTextDocument | null;
  updatedAt: string | null;
  loginHref?: string;
  registerHref?: string;
}

function LegalEmptyIllustration({ label }: { label: string }) {
  return (
    <svg
      viewBox="0 0 320 200"
      role="img"
      aria-label={label}
      className="mx-auto h-auto w-full max-w-[280px] text-primary"
    >
      <rect
        x="64"
        y="28"
        width="192"
        height="144"
        rx="18"
        className="fill-muted/50 stroke-border"
        strokeWidth="2"
      />
      <rect
        x="88"
        y="48"
        width="112"
        height="14"
        rx="7"
        fill="currentColor"
        opacity="0.2"
      />
      <rect
        x="88"
        y="76"
        width="144"
        height="8"
        rx="4"
        fill="currentColor"
        opacity="0.16"
      />
      <rect
        x="88"
        y="96"
        width="128"
        height="8"
        rx="4"
        fill="currentColor"
        opacity="0.16"
      />
      <rect
        x="88"
        y="116"
        width="96"
        height="8"
        rx="4"
        fill="currentColor"
        opacity="0.16"
      />
      <path
        d="M196 142c12 0 22 10 22 22h-44c0-12 10-22 22-22Z"
        fill="currentColor"
        opacity="0.12"
      />
      <circle cx="230" cy="64" r="16" fill="currentColor" opacity="0.14" />
      <path
        d="M230 54v20M220 64h20"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.7"
      />
      <circle cx="82" cy="138" r="8" fill="currentColor" opacity="0.18" />
      <circle cx="256" cy="124" r="6" fill="currentColor" opacity="0.22" />
    </svg>
  );
}

export function LegalPage({
  document,
  locale,
  content,
  updatedAt,
  loginHref,
  registerHref,
}: LegalPageProps) {
  const copy = getLegalCopy(locale, document);
  const isEmpty = isRichTextDocumentEmpty(content);
  const headings = isEmpty ? [] : collectRichTextHeadings(content);

  return (
    <PublicShell
      locale={locale}
      localeHrefBuilder={(nextLocale) => localeHref(copy.path, nextLocale)}
      loginHref={loginHref ?? localeHref('/login', locale)}
      registerHref={registerHref ?? localeHref('/register', locale)}
      className="application-surface"
    >
      <article className="mx-auto w-full max-w-3xl space-y-10 py-2 sm:py-4">
        <header className="space-y-4">
          <Text role="label" as="p">
            {copy.eyebrow}
          </Text>

          <Heading as="h1" role="page" className="text-balance">
            {copy.titleLead}{' '}
            <em className="italic font-normal">{copy.titleAccent}</em>
          </Heading>

          <Text role="supporting" className="max-w-2xl text-pretty">
            {copy.description}
          </Text>

          {updatedAt ? (
            <Text role="caption" as="p">
              {copy.updatedLabel}:{' '}
              <time
                dateTime={updatedAt}
                className="font-medium text-foreground"
              >
                {formatLegalUpdatedAt(updatedAt, locale)}
              </time>
            </Text>
          ) : null}
        </header>

        {content && !isEmpty ? (
          <>
            {headings.length > 0 ? (
              <nav
                aria-label={copy.tocLabel}
                className="border-y border-border py-4"
              >
                <Text role="label" as="p" className="mb-3">
                  {copy.tocLabel}
                </Text>
                <ul className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  {headings.map((heading) => (
                    <li key={heading.id}>
                      <a
                        href={`#${heading.id}`}
                        className="inline-flex min-h-8 items-center text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      >
                        {heading.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}

            <RichTextContent
              document={content}
              headingIds={headings.map((heading) => heading.id)}
              locale={locale}
              baseHeadingLevel={2}
            />
          </>
        ) : (
          <section
            aria-labelledby="legal-empty-title"
            className="rounded-[24px] border border-border bg-card px-6 py-10 text-center sm:px-10 sm:py-14"
          >
            <LegalEmptyIllustration label={copy.emptyTitle} />
            <Heading
              id="legal-empty-title"
              as="h2"
              role="card"
              className="mt-6 text-foreground"
            >
              {copy.emptyTitle}
            </Heading>
            <Text
              role="body"
              className="mx-auto mt-2 max-w-md text-pretty text-muted-foreground"
            >
              {copy.emptyDescription}
            </Text>
          </section>
        )}

        <footer className="flex flex-col gap-4 border-t border-border pt-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <Text role="label" as="p">
              {copy.relatedLabel}
            </Text>
            <Link
              href={localeHref(copy.relatedHref, locale)}
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:text-primary-hover hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-9"
            >
              {copy.relatedTitle}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href={localeHref('/', locale)}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              {copy.backHomeLabel}
            </Link>
          </Button>
        </footer>
      </article>
    </PublicShell>
  );
}
