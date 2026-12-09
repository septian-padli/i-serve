import type { components } from '@/contracts/generated/api-types';

export type RichTextNode = components['schemas']['RichTextNode'];
export type RichTextDocument = components['schemas']['Material'];
export type RichTextMark = NonNullable<RichTextNode['marks']>[number];
export type RichTextMarkType = RichTextMark['type'];

/**
 * Validates that external link hrefs strictly use the https protocol per
 * RichTextNode schema security requirements.
 */
export function isSafeHttpsHref(
  href: string | undefined | null,
): href is string {
  if (!href) {
    return false;
  }
  const trimmed = href.trim();
  if (!trimmed) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function createEmptyMaterialDocument(): RichTextDocument {
  return {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: '' }],
      },
    ],
  };
}

export function extractPlainText(node: RichTextNode | undefined): string {
  if (!node) {
    return '';
  }
  if (node.type === 'text') {
    return node.text ?? '';
  }
  if (node.type === 'hardBreak') {
    return '\n';
  }
  if (!node.content || node.content.length === 0) {
    return '';
  }
  return node.content.map(extractPlainText).join('');
}
