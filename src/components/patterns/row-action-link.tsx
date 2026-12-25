import * as React from 'react';
import Link from 'next/link';
import { Eye } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { Button } from '@/components/ui/button';

export interface RowActionLinkProps {
  href: string;
  /** Accessible name (`aria-label`) and default hover tooltip. */
  label: string;
  /** Optional explicit tooltip text when different from `label`. */
  tooltip?: string;
  /** Optional visible pill label; defaults to icon-only button when omitted. */
  visibleLabel?: string;
  icon?: React.ReactNode;
  className?: string;
  /** Set false for dynamic, data-sensitive destinations that should fetch on click only. */
  prefetch?: boolean;
}

/**
 * Row action link used across DataTable action columns and summary rows when a
 * single navigation action is available. Defaults to icon-only unless `visibleLabel` is set.
 */
export function RowActionLink({
  href,
  label,
  tooltip,
  visibleLabel,
  icon,
  className,
  prefetch,
}: RowActionLinkProps) {
  if (visibleLabel) {
    return (
      <Button
        asChild
        variant="outline"
        size="sm"
        className={cn(
          'h-8 gap-1.5 px-3 text-xs font-medium text-foreground',
          className,
        )}
      >
        <Link
          href={href}
          prefetch={prefetch}
          aria-label={label}
          title={tooltip ?? label}
        >
          {icon ?? <Eye aria-hidden="true" />}
          <span>{visibleLabel}</span>
        </Link>
      </Button>
    );
  }

  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      className={cn(
        'text-muted-foreground hover:text-foreground md:size-9',
        className,
      )}
    >
      <Link
        href={href}
        prefetch={prefetch}
        aria-label={label}
        title={tooltip ?? label}
      >
        {icon ?? <Eye aria-hidden="true" />}
      </Link>
    </Button>
  );
}
