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
  icon?: React.ReactNode;
  className?: string;
}

/**
 * Icon-only row action link used across DataTable action columns and summary
 * rows when a single navigation action is available.
 */
export function RowActionLink({
  href,
  label,
  tooltip,
  icon,
  className,
}: RowActionLinkProps) {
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
      <Link href={href} aria-label={label} title={tooltip ?? label}>
        {icon ?? <Eye aria-hidden="true" />}
      </Link>
    </Button>
  );
}
