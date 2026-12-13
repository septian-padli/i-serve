'use client';

import * as React from 'react';
import Link from 'next/link';
import useEmblaCarousel from 'embla-carousel-react';
import Autoplay from 'embla-carousel-autoplay';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
} from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import type { UiLocale } from '@/lib/ui/types';
import { localeHref } from '@/features/application/locale';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { IconButton } from '@/components/ui/icon-button';
import { Heading, Text } from '@/components/ui/typography';
import type { StudentDashboardCopy } from './student-dashboard-copy';
import {
  normalizeBannerCustomHref,
  type StudentBannerSlide,
  type StudentBannerTone,
} from './types';

export type { StudentBannerSlide, StudentBannerTone } from './types';

const BANNER_TONE_CLASSES: Record<
  StudentBannerTone,
  {
    surface: string;
    slotBorder: string;
    badgeVariant: NonNullable<BadgeProps['variant']>;
  }
> = {
  fuchsia: {
    surface:
      'bg-[linear-gradient(115deg,var(--primary-subtle)_0%,var(--card)_68%)]',
    slotBorder: 'border-[var(--brand-fuchsia-line)] text-accent-foreground',
    badgeVariant: 'default',
  },
  conversation: {
    surface:
      'bg-[linear-gradient(115deg,var(--activity-conversation-soft)_0%,var(--card)_68%)]',
    slotBorder:
      'border-[var(--activity-conversation-line)] text-[var(--activity-conversation-ink)]',
    badgeVariant: 'conversation',
  },
  'ai-activity': {
    surface:
      'bg-[linear-gradient(115deg,var(--activity-ai-soft)_0%,var(--card)_68%)]',
    slotBorder:
      'border-[var(--activity-ai-line)] text-[var(--activity-ai-ink)]',
    badgeVariant: 'ai-activity',
  },
  'vocab-focus': {
    surface:
      'bg-[linear-gradient(115deg,var(--activity-vocab-soft)_0%,var(--card)_68%)]',
    slotBorder:
      'border-[var(--activity-vocab-line)] text-[var(--activity-vocab-ink)]',
    badgeVariant: 'vocab-focus',
  },
};

export interface StudentBannerCarouselProps {
  locale: UiLocale;
  copy: StudentDashboardCopy['student'];
  slides?: readonly StudentBannerSlide[];
  canOpenLearning?: boolean;
  /** Autoplay interval in milliseconds; defaults to 5000ms. */
  autoplayDelayMs?: number;
  className?: string;
}

/**
 * 4:1 student dashboard banner carousel powered by Embla.
 * Renders editorial 4:1 placeholders today and swaps directly to `<img>`
 * when `imageSrc` is supplied on a slide.
 */
export function StudentBannerCarousel({
  locale,
  copy,
  slides: customSlides,
  canOpenLearning = true,
  autoplayDelayMs = 5000,
  className,
}: StudentBannerCarouselProps) {
  const slides = customSlides ?? copy.bannerSlides;

  const autoplayPlugin = React.useMemo(
    () =>
      Autoplay({
        delay: autoplayDelayMs,
        playOnInit: false,
        stopOnInteraction: false,
        stopOnMouseEnter: true,
        stopOnFocusIn: true,
      }),
    [autoplayDelayMs],
  );

  const [emblaRef, emblaApi] = useEmblaCarousel(
    { loop: slides.length > 1, align: 'start' },
    slides.length > 1 ? [autoplayPlugin] : [],
  );

  const [selectedIndex, setSelectedIndex] = React.useState(0);

  React.useEffect(() => {
    if (!emblaApi) {
      return;
    }
    const handleSelect = () => {
      setSelectedIndex(emblaApi.selectedScrollSnap());
    };
    handleSelect();
    emblaApi.on('select', handleSelect);
    emblaApi.on('reInit', handleSelect);
    return () => {
      emblaApi.off('select', handleSelect);
      emblaApi.off('reInit', handleSelect);
    };
  }, [emblaApi]);

  React.useEffect(() => {
    if (!emblaApi || slides.length <= 1) {
      return;
    }
    const autoplay = emblaApi.plugins()?.autoplay;
    if (!autoplay) {
      return;
    }

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotionPreference = () => {
      if (mediaQuery.matches) {
        autoplay.stop();
      } else {
        autoplay.play();
      }
    };

    syncMotionPreference();
    mediaQuery.addEventListener('change', syncMotionPreference);
    return () => {
      mediaQuery.removeEventListener('change', syncMotionPreference);
      autoplay.stop();
    };
  }, [emblaApi, slides.length]);

  if (slides.length === 0) {
    return null;
  }

  const hasMultipleSlides = slides.length > 1;

  return (
    <section
      aria-roledescription="carousel"
      aria-label={copy.bannerRegionLabel}
      aria-live="off"
      className={cn('relative', className)}
    >
      <Card
        variant="feature"
        className="group relative overflow-hidden border-border bg-card"
      >
        <div ref={emblaRef} className="overflow-hidden">
          <div className="flex">
            {slides.map((slide, index) => {
              const toneStyle = BANNER_TONE_CLASSES[slide.tone];
              const action = slide.action;
              let resolvedAction:
                | { href: string; external: boolean; openInNewTab: boolean }
                | undefined;

              if (action?.kind === 'route') {
                if (action.route !== '/app/learning' || canOpenLearning) {
                  resolvedAction = {
                    href: localeHref(action.route, locale),
                    external: false,
                    openInNewTab: false,
                  };
                }
              } else if (action?.kind === 'custom') {
                const safeHref = normalizeBannerCustomHref(action.href);
                if (safeHref) {
                  const isInternalPath = safeHref.startsWith('/');
                  resolvedAction = {
                    href: safeHref,
                    external: !isInternalPath,
                    openInNewTab: Boolean(action.openInNewTab),
                  };
                }
              }

              return (
                <div
                  key={slide.id}
                  role="group"
                  aria-roledescription="slide"
                  className="min-w-0 flex-[0_0_100%]"
                >
                  <div className="relative grid h-full min-h-[204px] w-full overflow-hidden sm:min-h-[220px] lg:min-h-0 lg:aspect-[4/1]">
                    {slide.image ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={slide.image.src}
                          alt={slide.image.alt}
                          width={slide.image.width}
                          height={slide.image.height}
                          loading={index === 0 ? 'eager' : 'lazy'}
                          decoding="async"
                          className="absolute inset-0 size-full object-cover"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-[linear-gradient(90deg,var(--card)_0%,color-mix(in_srgb,var(--card)_92%,transparent)_42%,color-mix(in_srgb,var(--card)_58%,transparent)_72%,color-mix(in_srgb,var(--card)_22%,transparent)_100%)] [[data-appearance='dark']_&]:bg-[linear-gradient(90deg,var(--card)_0%,color-mix(in_srgb,var(--card)_94%,transparent)_40%,color-mix(in_srgb,var(--card)_88%,transparent)_70%,color-mix(in_srgb,var(--card)_80%,transparent)_100%)]"
                        />
                      </>
                    ) : (
                      <div
                        aria-hidden="true"
                        className={cn('absolute inset-0', toneStyle.surface)}
                      />
                    )}

                    <div className="relative flex items-center justify-between gap-6 px-6 pt-5 pb-11 sm:px-14 sm:pt-6 sm:pb-12">
                      <div className="min-w-0 max-w-2xl space-y-2">
                        {slide.badgeLabel?.trim() ? (
                          <Badge variant={toneStyle.badgeVariant} size="sm">
                            {slide.badgeLabel.trim()}
                          </Badge>
                        ) : null}
                        <Heading
                          as="p"
                          role="section"
                          className="text-balance text-lg leading-snug sm:text-2xl"
                        >
                          {slide.title}
                        </Heading>
                        <Text
                          role="supporting"
                          className="line-clamp-2 text-xs sm:text-sm"
                        >
                          {slide.description}
                        </Text>
                        {resolvedAction && slide.action ? (
                          <div className="pt-1">
                            <Button asChild size="sm">
                              {resolvedAction.external ||
                              resolvedAction.openInNewTab ? (
                                <a
                                  href={resolvedAction.href}
                                  target={
                                    resolvedAction.openInNewTab
                                      ? '_blank'
                                      : undefined
                                  }
                                  rel={
                                    resolvedAction.openInNewTab
                                      ? 'noopener noreferrer'
                                      : undefined
                                  }
                                >
                                  <span>{slide.action.label}</span>
                                  <ArrowRight
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </a>
                              ) : (
                                <Link href={resolvedAction.href}>
                                  <span>{slide.action.label}</span>
                                  <ArrowRight
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                </Link>
                              )}
                            </Button>
                          </div>
                        ) : null}
                      </div>

                      {slide.image ? null : (
                        <div
                          aria-hidden="true"
                          className={cn(
                            'hidden md:flex shrink-0 flex-col items-center justify-center gap-2 rounded-lg border border-dashed bg-card/65 px-6 py-5 text-center w-64 h-[74%]',
                            toneStyle.slotBorder,
                          )}
                        >
                          <ImageIcon className="size-6 opacity-80" />
                          <span className="text-xs font-medium text-foreground/80">
                            {copy.bannerPlaceholderImageLabel}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {hasMultipleSlides ? (
          <>
            <IconButton
              label={copy.bannerPrevAction}
              variant="outline"
              size="sm"
              onClick={() => emblaApi?.scrollPrev()}
              icon={<ChevronLeft aria-hidden="true" />}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 bg-card/90 shadow-[var(--shadow-surface)] backdrop-blur-xs hover:bg-card sm:left-3"
            />
            <IconButton
              label={copy.bannerNextAction}
              variant="outline"
              size="sm"
              onClick={() => emblaApi?.scrollNext()}
              icon={<ChevronRight aria-hidden="true" />}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-card/90 shadow-[var(--shadow-surface)] backdrop-blur-xs hover:bg-card sm:right-3"
            />

            <div className="absolute bottom-2.5 left-12 flex items-center gap-1.5 sm:bottom-3.5 sm:left-14">
              {slides.map((slide, index) => {
                const isSelected = index === selectedIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    aria-label={copy.bannerSlideLabel(index + 1, slides.length)}
                    aria-current={isSelected ? 'true' : undefined}
                    onClick={() => emblaApi?.scrollTo(index)}
                    className="flex h-6 cursor-pointer items-center justify-center rounded-full px-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'block h-1.5 rounded-full transition-all duration-200',
                        isSelected
                          ? 'w-5 bg-primary'
                          : 'w-1.5 bg-foreground/25 hover:bg-foreground/45',
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </>
        ) : null}
      </Card>
    </section>
  );
}
