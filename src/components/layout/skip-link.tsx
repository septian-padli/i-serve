import { cn } from '@/lib/ui/cn';

export interface SkipLinkProps {
  href?: string;
  label: string;
  className?: string;
}

export function SkipLink({
  href = '#main-content',
  label,
  className,
}: SkipLinkProps) {
  return (
    <a
      href={href}
      className={cn(
        'sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50',
        'focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-[var(--shadow-surface)]',
        className,
      )}
    >
      {label}
    </a>
  );
}
