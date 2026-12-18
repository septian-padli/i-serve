import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { Heading, Text } from '@/components/ui/typography';
import type { BreadcrumbItem } from '@/lib/ui/types';

export interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  breadcrumbs?: readonly BreadcrumbItem[];
  breadcrumbLabel?: string;
  backLink?: { label: string; href: string };
  status?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  breadcrumbs,
  breadcrumbLabel = 'Breadcrumb',
  backLink,
  status,
  actions,
  className,
}: PageHeaderProps) {
  const hasTopNav = Boolean(
    backLink || (breadcrumbs && breadcrumbs.length > 0),
  );

  return (
    <div className={cn('border-b border-border pb-5', className)}>
      {hasTopNav ? (
        <div className="mb-1 sm:mb-1.5">
          {backLink ? (
            <div className="-mt-3 sm:-mt-2">
              <Link
                href={backLink.href}
                className={cn(
                  '-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-9',
                  breadcrumbs && breadcrumbs.length > 0 && 'sm:hidden',
                )}
              >
                <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
                <span>{backLink.label}</span>
              </Link>
            </div>
          ) : null}

          {breadcrumbs && breadcrumbs.length > 0 ? (
            <nav
              aria-label={breadcrumbLabel}
              className={cn(
                '-mb-2.5 sm:-mb-1.5',
                !backLink && '-mt-3 sm:-mt-2',
                backLink && 'hidden sm:block',
              )}
            >
              <ol className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
                {breadcrumbs.map((crumb, index) => {
                  const isLast = index === breadcrumbs.length - 1;
                  return (
                    <li
                      key={`${crumb.label}-${index}`}
                      className="inline-flex min-w-0 max-w-full items-center gap-1.5"
                    >
                      {index > 0 ? (
                        <ChevronRight
                          className="size-3.5 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                      ) : null}
                      {crumb.href && !isLast ? (
                        <Link
                          href={crumb.href}
                          className={cn(
                            'inline-flex min-h-11 min-w-11 items-center justify-start rounded-sm px-1 py-0.5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-8 sm:min-w-0',
                            index === 0 && '-ml-1',
                          )}
                        >
                          <span className="truncate">{crumb.label}</span>
                        </Link>
                      ) : (
                        <span
                          aria-current={isLast ? 'page' : undefined}
                          className={cn(
                            'inline-flex min-h-11 min-w-0 items-center py-0.5 sm:min-h-8',
                            isLast && 'text-foreground',
                          )}
                        >
                          <span className="truncate">{crumb.label}</span>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
            </nav>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <Heading role="page" as="h1" className="text-balance">
              {title}
            </Heading>
            {status}
          </div>

          {description ? (
            <Text role="supporting" className="mt-2">
              {description}
            </Text>
          ) : null}
        </div>
        {actions ? (
          <div className="flex w-full flex-wrap items-center gap-2.5 sm:w-auto sm:max-w-[50%] sm:shrink-0 sm:justify-end lg:max-w-none">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}
