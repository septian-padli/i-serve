import * as React from 'react';
import { cn } from '@/lib/ui/cn';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/components/ui/card';

export interface SectionCardProps {
  id?: string;
  title?: string;
  description?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  headingLevel?: 'h2' | 'h3';
  titleId?: string;
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}

/**
 * Shared content container for learning sections, forms, and monitoring blocks.
 */
export function SectionCard({
  id,
  title,
  description,
  badge,
  actions,
  footer,
  headingLevel = 'h2',
  titleId,
  className,
  contentClassName,
  children,
}: SectionCardProps) {
  const generatedHeadingId = React.useId();
  const headingId = titleId ?? generatedHeadingId;
  const HeadingTag = headingLevel;
  const hasHeader = Boolean(title || description || badge || actions);

  return (
    <Card
      id={id}
      role={title ? 'group' : undefined}
      aria-labelledby={title ? headingId : undefined}
      className={cn('overflow-hidden rounded-xl shadow-none', className)}
    >
      {hasHeader ? (
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              {title ? (
                <HeadingTag
                  id={headingId}
                  className={cn(
                    'text-balance font-semibold leading-tight tracking-tight text-card-foreground',
                    headingLevel === 'h2' ? 'text-xl sm:text-2xl' : 'text-xl',
                  )}
                >
                  {title}
                </HeadingTag>
              ) : null}
              {badge}
            </div>
            {description ? (
              <CardDescription className="max-w-prose text-sm leading-relaxed">
                {description}
              </CardDescription>
            ) : null}
          </div>
          {actions ? (
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          ) : null}
        </CardHeader>
      ) : null}

      <CardContent
        className={cn(!hasHeader && 'pt-4 sm:pt-6', contentClassName)}
      >
        {children}
      </CardContent>

      {footer ? (
        <CardFooter className="justify-between">{footer}</CardFooter>
      ) : null}
    </Card>
  );
}
