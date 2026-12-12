import * as React from 'react';
import { cn } from '@/lib/ui/cn';

export type ContainerSize = 'content' | 'wide' | 'full';

const containerSizeClasses: Record<ContainerSize, string> = {
  content: 'max-w-[var(--container-content)]',
  wide: 'max-w-[var(--container-wide)]',
  full: '',
};

export interface ContainerProps extends React.HTMLAttributes<HTMLElement> {
  size?: ContainerSize;
  as?: 'div' | 'main' | 'header' | 'footer' | 'nav' | 'section';
}

/**
 * Shared page-width container: centered, full-width with inline gutters.
 * `content` (72rem) for reading layouts, `wide` (80rem) for data-dense pages,
 * `full` for edge-to-edge surfaces.
 */
export function Container({
  size = 'content',
  as: Tag = 'div',
  className,
  children,
  ...props
}: ContainerProps) {
  return (
    <Tag
      {...props}
      className={cn(
        'mx-auto w-full px-[var(--gutter-inline)]',
        containerSizeClasses[size],
        className,
      )}
    >
      {children}
    </Tag>
  );
}
