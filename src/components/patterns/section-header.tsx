import * as React from 'react';
import { cn } from '@/lib/ui/cn';
import { Heading, Text } from '@/components/ui/typography';

export interface SectionHeaderProps {
  id?: string;
  title?: string;
  description?: string;
  eyebrow?: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
  headingLevel?: 'h2' | 'h3';
  divider?: boolean;
  className?: string;
}

/**
 * Single heading anatomy for page sections and cards: optional eyebrow, title
 * with description below, badge and actions aligned to the end of the row.
 */
export function SectionHeader({
  id,
  title,
  description,
  eyebrow,
  badge,
  actions,
  headingLevel = 'h2',
  divider = false,
  className,
}: SectionHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between',
        divider && 'border-b border-border pb-4',
        className,
      )}
    >
      <div className="min-w-0 space-y-1.5">
        {eyebrow ? (
          <Text role="label" as="p">
            {eyebrow}
          </Text>
        ) : null}
        {title ? (
          <Heading
            id={id}
            as={headingLevel}
            role={headingLevel === 'h2' ? 'section' : 'subsection'}
            className="text-balance"
          >
            {title}
          </Heading>
        ) : null}
        {description ? (
          <Text role="supporting" className="max-w-prose">
            {description}
          </Text>
        ) : null}
      </div>
      {badge || actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          {badge}
          {actions}
        </div>
      ) : null}
    </div>
  );
}
