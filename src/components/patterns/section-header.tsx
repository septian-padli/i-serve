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
        'flex flex-col gap-1.5',
        divider && 'border-b border-border pb-4',
        className,
      )}
    >
      {eyebrow ? (
        <Text role="label" as="p">
          {eyebrow}
        </Text>
      ) : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1 space-y-1.5">
          {title || badge ? (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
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
              {badge}
            </div>
          ) : null}
          {description ? (
            <Text role="supporting" className="max-w-prose">
              {description}
            </Text>
          ) : null}
        </div>
        {actions ? (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:max-w-[50%] sm:shrink-0 sm:justify-end lg:max-w-none">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}
