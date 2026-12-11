import * as React from 'react';
import { cn } from '@/lib/ui/cn';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from '@/components/ui/card';
import { SectionHeader } from './section-header';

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
  const hasHeader = Boolean(title || description || badge || actions);

  return (
    <Card
      id={id}
      role={title ? 'group' : undefined}
      aria-labelledby={title ? headingId : undefined}
      className={cn('overflow-hidden rounded-xl shadow-none', className)}
    >
      {hasHeader ? (
        <CardHeader>
          <SectionHeader
            id={headingId}
            title={title}
            description={description}
            badge={badge}
            actions={actions}
            headingLevel={headingLevel}
          />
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
