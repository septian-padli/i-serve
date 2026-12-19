import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { RichTextContent } from './rich-text-content';
import type { RichTextDocument } from './rich-text-types';

describe('RichTextContent', () => {
  test('wraps tables in a scrollable HorizontalOverflowTrack region with overflow cues', () => {
    const doc: RichTextDocument = {
      type: 'doc',
      content: [
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableHeader',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'No.' }],
                    },
                  ],
                },
                {
                  type: 'tableHeader',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Vocabulary' }],
                    },
                  ],
                },
                {
                  type: 'tableHeader',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Meaning' }],
                    },
                  ],
                },
              ],
            },
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: '1' }],
                    },
                  ],
                },
                {
                  type: 'tableCell',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Complaint' }],
                    },
                  ],
                },
                {
                  type: 'tableCell',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Keluhan' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const html = renderToStaticMarkup(
      <RichTextContent document={doc} locale="en" />,
    );

    expect(html).toContain('rich-text-prose min-w-0 w-full');
    expect(html).toContain('rich-text-table-frame');
    expect(html).toContain('role="region"');
    expect(html).toContain('overflow-x-auto overscroll-x-contain');
    expect(html).toContain('bg-gradient-to-r from-card');
    expect(html).toContain('bg-gradient-to-l from-card');
  });
});
