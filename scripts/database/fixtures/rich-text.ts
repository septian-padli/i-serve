import type { Material, RichTextNode } from '../../../src/contracts/dto';

/**
 * Rich-text builders and shared constants for the content fixtures.
 *
 * They live outside `seed-content.ts` so that per-unit fixture modules can
 * import them without a runtime import cycle (the registry imports the
 * fixtures, the fixtures import only this leaf module).
 */

export const DEVELOPMENT_NOTES =
  'Development seed fixture for local catalog and activity flows. ' +
  'Not researcher-approved academic content; do not use for research data.';

const text = (value: string): RichTextNode => ({ type: 'text', text: value });

export const paragraph = (value: string): RichTextNode => ({
  type: 'paragraph',
  content: [text(value)],
});

export const heading = (level: 2 | 3, value: string): RichTextNode => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
});

export const bulletList = (items: readonly string[]): RichTextNode => ({
  type: 'bulletList',
  content: items.map((item) => ({
    type: 'listItem',
    content: [paragraph(item)],
  })),
});

export const orderedList = (items: readonly string[]): RichTextNode => ({
  type: 'orderedList',
  content: items.map((item) => ({
    type: 'listItem',
    content: [paragraph(item)],
  })),
});

export const blockquote = (value: string): RichTextNode => ({
  type: 'blockquote',
  content: [paragraph(value)],
});

export const table = (
  header: readonly string[],
  rows: ReadonlyArray<readonly string[]>,
): RichTextNode => ({
  type: 'table',
  content: [
    {
      type: 'tableRow',
      content: header.map((cell) => ({
        type: 'tableHeader',
        content: [paragraph(cell)],
      })),
    },
    ...rows.map((row) => ({
      type: 'tableRow' as const,
      content: row.map((cell) => ({
        type: 'tableCell' as const,
        content: [paragraph(cell)],
      })),
    })),
  ],
});

export const materialDoc = (content: RichTextNode[]): Material => ({
  type: 'doc',
  content,
});
