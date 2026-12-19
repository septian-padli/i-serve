import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/ui/cn';

export interface BrandMarkProps {
  href?: string;
  codename?: string;
  subtitle?: string;
  compact?: boolean;
  hideSubtitleOnMobile?: boolean;
  className?: string;
}

export function BrandMark({
  href = '/',
  codename = 'i-serve',
  subtitle,
  compact = false,
  hideSubtitleOnMobile = false,
  className,
}: BrandMarkProps) {
  const content = (
    <>
      <Image
        src="/assets/logo/icon-primary.webp"
        alt=""
        width={36}
        height={36}
        aria-hidden="true"
        className="size-9 shrink-0 rounded-md object-cover"
      />
      {!compact ? (
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-base font-bold leading-tight tracking-tight text-foreground">
            {codename}
          </span>
          {subtitle ? (
            <span
              className={cn(
                'truncate text-xs font-normal leading-tight text-muted-foreground',
                hideSubtitleOnMobile && 'hidden sm:block',
              )}
            >
              {subtitle}
            </span>
          ) : null}
        </span>
      ) : null}
    </>
  );

  return (
    <Link
      href={href}
      aria-label={compact ? codename : undefined}
      className={cn(
        'inline-flex min-h-11 min-w-0 items-center gap-2.5 rounded-md px-1 py-1',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        compact && 'min-w-11 justify-center',
        className,
      )}
    >
      {content}
    </Link>
  );
}
