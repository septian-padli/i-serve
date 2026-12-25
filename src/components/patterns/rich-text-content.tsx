import * as React from 'react';
import { ExternalLink, ImageIcon } from 'lucide-react';
import { cn } from '@/lib/ui/cn';
import { getUiCopy } from '@/lib/ui/i18n';
import type { UiLocale } from '@/lib/ui/types';
import { HorizontalOverflowTrack } from './horizontal-overflow-track';
import {
  isSafeHttpsHref,
  type RichTextDocument,
  type RichTextMark,
  type RichTextNode,
} from './rich-text-types';

export interface RichTextContentProps {
  document: RichTextDocument | RichTextNode | null | undefined;
  emptyFallback?: React.ReactNode;
  resolveAssetUrl?: (assetId: string) => string | null;
  baseHeadingLevel?: 2 | 3;
  locale?: UiLocale;
  /** Optional ids assigned to heading nodes in render order. */
  headingIds?: readonly string[];
  className?: string;
}

function isSafeRenderableAssetUrl(
  url: string | null | undefined,
): url is string {
  if (!url) {
    return false;
  }
  if (url.startsWith('/') && !url.startsWith('//')) {
    return true;
  }
  if (url.startsWith('blob:')) {
    return true;
  }
  return isSafeHttpsHref(url);
}

function applyMarks(
  text: string,
  marks: readonly RichTextMark[] | undefined,
  externalLinkCue: string,
  keyPrefix: string,
): React.ReactNode {
  if (!marks || marks.length === 0) {
    return text;
  }

  return marks.reduce<React.ReactNode>((acc, mark, idx) => {
    const key = `${keyPrefix}-m-${idx}`;
    switch (mark.type) {
      case 'bold':
        return <strong key={key}>{acc}</strong>;
      case 'italic':
        return <em key={key}>{acc}</em>;
      case 'underline':
        return (
          <u key={key} className="underline underline-offset-2">
            {acc}
          </u>
        );
      case 'strike':
        return <s key={key}>{acc}</s>;
      case 'code':
        return <code key={key}>{acc}</code>;
      case 'link': {
        const href = mark.attrs?.href;
        if (!isSafeHttpsHref(href)) {
          return acc;
        }
        return (
          <a
            key={key}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1"
          >
            <span>{acc}</span>
            <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only">({externalLinkCue})</span>
          </a>
        );
      }
      default:
        return acc;
    }
  }, text);
}

function renderNode(
  node: RichTextNode,
  key: string,
  options: {
    baseHeadingLevel: 2 | 3;
    resolveAssetUrl?: (assetId: string) => string | null;
    externalLinkCue: string;
    assetPlaceholderLabel: string;
    tableLabel: string;
    headingIds?: readonly string[];
    headingCursor: { value: number };
  },
): React.ReactNode {
  const children = node.content?.map((child, index) =>
    renderNode(child, `${key}-${index}`, options),
  );

  switch (node.type) {
    case 'doc':
      return <React.Fragment key={key}>{children}</React.Fragment>;

    case 'paragraph':
      return (
        <p key={key}>{children && children.length > 0 ? children : '\u00A0'}</p>
      );

    case 'text':
      return (
        <React.Fragment key={key}>
          {applyMarks(
            node.text ?? '',
            node.marks,
            options.externalLinkCue,
            key,
          )}
        </React.Fragment>
      );

    case 'heading': {
      let headingId: string | undefined;
      if (options.headingIds) {
        headingId = options.headingIds[options.headingCursor.value];
        options.headingCursor.value += 1;
      }
      const requested = node.attrs?.level ?? 1;
      const mappedLevel = Math.min(
        6,
        Math.max(2, options.baseHeadingLevel + requested - 1),
      ) as 2 | 3 | 4 | 5 | 6;
      const HeadingTag = `h${mappedLevel}` as const;
      return (
        <HeadingTag
          key={key}
          id={headingId}
          className={headingId ? 'scroll-mt-24' : undefined}
        >
          {children}
        </HeadingTag>
      );
    }

    case 'bulletList':
      return <ul key={key}>{children}</ul>;

    case 'orderedList':
      return (
        <ol key={key} start={node.attrs?.start}>
          {children}
        </ol>
      );

    case 'listItem':
      return <li key={key}>{children}</li>;

    case 'blockquote':
      return <blockquote key={key}>{children}</blockquote>;

    case 'hardBreak':
      return <br key={key} />;

    case 'horizontalRule':
      return <hr key={key} />;

    case 'table': {
      const rowNodes = node.content ?? [];
      const firstRow = rowNodes[0];
      const firstRowHasHeader =
        firstRow?.type === 'tableRow' &&
        (firstRow.content ?? []).some((cell) => cell.type === 'tableHeader');
      const rows = children ?? [];
      const headerRows = firstRowHasHeader ? rows.slice(0, 1) : [];
      const bodyRows = firstRowHasHeader ? rows.slice(1) : rows;
      return (
        <HorizontalOverflowTrack
          key={key}
          role="region"
          ariaLabel={options.tableLabel}
          tabIndex={0}
          className="rich-text-table-frame my-4 bg-card shadow-none"
          scrollerClassName="p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <table className="w-full border-collapse text-left text-sm">
            {headerRows.length > 0 ? <thead>{headerRows}</thead> : null}
            <tbody>{bodyRows}</tbody>
          </table>
        </HorizontalOverflowTrack>
      );
    }

    case 'tableRow':
      return (
        <tr key={key} className="border-b border-border last:border-b-0">
          {children}
        </tr>
      );

    case 'tableHeader':
      return (
        <th
          key={key}
          scope="col"
          colSpan={node.attrs?.colspan}
          rowSpan={node.attrs?.rowspan}
          className="border-r border-border bg-muted/60 px-3 py-2 font-semibold text-foreground last:border-r-0"
        >
          {children}
        </th>
      );

    case 'tableCell':
      return (
        <td
          key={key}
          colSpan={node.attrs?.colspan}
          rowSpan={node.attrs?.rowspan}
          className="border-r border-border px-3 py-2 text-foreground last:border-r-0"
        >
          {children}
        </td>
      );

    case 'image': {
      const assetId = node.attrs?.assetId ?? '';
      const alt = node.attrs?.alt ?? '';
      const title = node.attrs?.title;
      const resolvedUrl = assetId ? options.resolveAssetUrl?.(assetId) : null;

      if (isSafeRenderableAssetUrl(resolvedUrl)) {
        return (
          <figure key={key} className="my-4 space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={resolvedUrl}
              alt={alt}
              title={title}
              className="max-h-96 max-w-full rounded-md border border-border object-contain"
            />
            {title ? (
              <figcaption className="text-xs text-muted-foreground">
                {title}
              </figcaption>
            ) : null}
          </figure>
        );
      }

      return (
        <figure
          key={key}
          className="my-4 flex items-start gap-3 rounded-md border border-dashed border-input bg-muted/40 p-4"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-card text-muted-foreground">
            <ImageIcon className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {options.assetPlaceholderLabel}
            </p>
            <p className="text-sm font-medium text-foreground">
              {alt || title || assetId || 'Image'}
            </p>
            {title && alt ? (
              <figcaption className="text-xs text-muted-foreground">
                {title}
              </figcaption>
            ) : null}
          </div>
        </figure>
      );
    }

    default:
      return children ? (
        <React.Fragment key={key}>{children}</React.Fragment>
      ) : null;
  }
}

/**
 * Safely renders canonical Material / RichTextNode JSON without dangerous HTML
 * injection, enforcing https-only external links and responsive table scrolling.
 */
export function RichTextContent({
  document,
  emptyFallback,
  resolveAssetUrl,
  baseHeadingLevel = 2,
  locale = 'en',
  headingIds,
  className,
}: RichTextContentProps) {
  const copy = getUiCopy(locale).patterns.richText;
  const contentNodes = document?.content ?? [];
  const headingCursor = { value: 0 };

  if (!document || contentNodes.length === 0) {
    return (
      <div className={cn('text-sm text-muted-foreground', className)}>
        {emptyFallback ?? <p>{copy.emptyContent}</p>}
      </div>
    );
  }

  return (
    <div className={cn('rich-text-prose min-w-0 w-full', className)}>
      {contentNodes.map((node, index) =>
        renderNode(node, `rt-${index}`, {
          baseHeadingLevel,
          resolveAssetUrl,
          externalLinkCue: copy.externalLinkCue,
          assetPlaceholderLabel: copy.assetPlaceholderLabel,
          tableLabel: copy.blockTypes.table,
          headingIds,
          headingCursor,
        }),
      )}
    </div>
  );
}
