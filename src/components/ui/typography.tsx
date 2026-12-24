import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '@/lib/ui/cn';

/**
 * Typography roles: one source of truth for headings and text across the app.
 * Display/page/section use Fraunces (font-display); subsection/card stay DM Sans.
 */
export const headingVariants = cva('text-foreground', {
  variants: {
    role: {
      display:
        'font-display text-[clamp(2.5rem,6vw,4.5rem)] leading-[0.95] tracking-[-0.02em]',
      page: 'font-display text-[clamp(1.75rem,2.6vw,2.25rem)] leading-[1.08] tracking-[-0.015em]',
      section:
        'font-display text-[1.25rem] leading-tight tracking-[-0.01em] sm:text-[1.5rem]',
      subsection: 'text-lg font-semibold leading-snug tracking-tight',
      card: 'text-base font-semibold leading-snug',
    },
  },
  defaultVariants: {
    role: 'section',
  },
});

export type HeadingRole = NonNullable<
  VariantProps<typeof headingVariants>['role']
>;

export const textVariants = cva('', {
  variants: {
    role: {
      body: 'text-sm leading-relaxed text-foreground sm:text-base',
      supporting: 'text-sm leading-relaxed text-muted-foreground sm:text-base',
      label:
        'text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground',
      caption: 'text-xs leading-relaxed text-muted-foreground',
      metric:
        'text-2xl font-semibold leading-none tracking-tight text-foreground',
      emphasis: 'text-sm font-semibold text-foreground',
    },
  },
  defaultVariants: {
    role: 'body',
  },
});

export type TextRole = NonNullable<VariantProps<typeof textVariants>['role']>;

const HEADING_DEFAULT_AS: Record<HeadingRole, React.ElementType> = {
  display: 'h2',
  page: 'h2',
  section: 'h2',
  subsection: 'h3',
  card: 'h3',
};

export interface HeadingProps extends VariantProps<typeof headingVariants> {
  as?: React.ElementType;
  className?: string;
  children?: React.ReactNode;
  id?: string;
}

export function Heading({
  as,
  role = 'section',
  className,
  children,
  id,
}: HeadingProps) {
  const Tag = as ?? HEADING_DEFAULT_AS[role ?? 'section'];
  return (
    <Tag id={id} className={cn(headingVariants({ role }), className)}>
      {children}
    </Tag>
  );
}

export interface TextProps extends VariantProps<typeof textVariants> {
  as?: React.ElementType;
  className?: string;
  children?: React.ReactNode;
  id?: string;
}

export function Text({
  as = 'p',
  role = 'body',
  className,
  children,
  id,
}: TextProps) {
  const Tag = as;
  return (
    <Tag id={id} className={cn(textVariants({ role }), className)}>
      {children}
    </Tag>
  );
}
