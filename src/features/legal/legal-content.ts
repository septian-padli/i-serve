import {
  extractPlainText,
  type RichTextDocument,
  type RichTextNode,
} from '@/components/patterns/rich-text-types';
import type {
  LegalDocumentId,
  LegalDocumentLocale,
  LegalDocumentLocaleAdmin,
} from '@/contracts/dto/legal';

export const LEGAL_DOCUMENT_IDS: readonly LegalDocumentId[] = [
  'privacy',
  'terms',
];

export const LEGAL_DOCUMENT_LOCALES: readonly LegalDocumentLocale[] = [
  'en',
  'id',
];

export function isLegalDocumentId(value: string): value is LegalDocumentId {
  return (LEGAL_DOCUMENT_IDS as readonly string[]).includes(value);
}

export function isLegalDocumentLocale(
  value: string,
): value is LegalDocumentLocale {
  return (LEGAL_DOCUMENT_LOCALES as readonly string[]).includes(value);
}

function nodeHasContent(node: RichTextNode): boolean {
  switch (node.type) {
    case 'text':
      return (node.text ?? '').trim().length > 0;
    case 'hardBreak':
      return false;
    case 'doc':
    case 'paragraph':
    case 'heading':
    case 'bulletList':
    case 'orderedList':
    case 'listItem':
    case 'blockquote':
    case 'table':
    case 'tableRow':
    case 'tableCell':
    case 'tableHeader':
      return (node.content ?? []).some(nodeHasContent);
    default:
      return true;
  }
}

export function isRichTextDocumentEmpty(
  document: RichTextDocument | null | undefined,
): boolean {
  if (!document) return true;
  return !(document.content ?? []).some(nodeHasContent);
}

export function containsImageNode(node: RichTextNode): boolean {
  if (node.type === 'image') return true;
  return (node.content ?? []).some(containsImageNode);
}

export function formatLegalUpdatedAt(
  value: string,
  locale: LegalDocumentLocale,
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === 'id' ? 'id-ID' : 'en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(date);
}

export interface LegalHeading {
  id: string;
  title: string;
  level: number;
}

function slugifyHeading(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function collectRichTextHeadings(
  document: RichTextDocument | null | undefined,
): LegalHeading[] {
  const headings: LegalHeading[] = [];
  const usedIds = new Set<string>(['main-content']);

  const visit = (node: RichTextNode) => {
    for (const child of node.content ?? []) {
      visit(child);
    }
    if (node.type !== 'heading') return;
    const title = extractPlainText(node).trim();
    if (!title) return;
    const base = slugifyHeading(title) || `section-${headings.length + 1}`;
    let id = base;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${base}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    headings.push({
      id,
      title,
      level: node.attrs?.level ?? 1,
    });
  };

  if (document) visit(document);
  return headings;
}

export interface LegalDocumentLocales {
  en: LegalDocumentLocaleAdmin | null;
  id: LegalDocumentLocaleAdmin | null;
}

/**
 * Active locale wins; otherwise fall back to the other locale. A locale holding
 * only an empty editor document is treated as absent.
 */
export function resolveLegalDocumentContent(
  locales: LegalDocumentLocales,
  locale: LegalDocumentLocale,
): LegalDocumentLocaleAdmin | null {
  const otherLocale: LegalDocumentLocale = locale === 'en' ? 'id' : 'en';
  const active = locales[locale];
  if (active && !isRichTextDocumentEmpty(active.content)) return active;
  const other = locales[otherLocale];
  if (other && !isRichTextDocumentEmpty(other.content)) return other;
  return null;
}
