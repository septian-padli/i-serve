import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SectionHeader } from './section-header';

describe('SectionHeader', () => {
  test('renders badge inline with title before description, separate from actions', () => {
    const html = renderToStaticMarkup(
      <SectionHeader
        title="Managed learning units"
        description="Filter units by keyword or publication status."
        badge={<Badge variant="neutral">2 units</Badge>}
        actions={<Button type="button">Create</Button>}
      />,
    );

    const titlePos = html.indexOf('Managed learning units');
    const badgePos = html.indexOf('2 units');
    const descPos = html.indexOf('Filter units by keyword');
    const actionPos = html.indexOf('Create');

    expect(titlePos).toBeGreaterThan(-1);
    expect(badgePos).toBeGreaterThan(titlePos);
    expect(descPos).toBeGreaterThan(badgePos);
    expect(actionPos).toBeGreaterThan(descPos);
  });

  test('omits actions wrapper when only badge is provided', () => {
    const html = renderToStaticMarkup(
      <SectionHeader
        title="Managed learning units"
        description="Filter units by keyword or publication status."
        badge={<Badge variant="neutral">2 units</Badge>}
      />,
    );

    expect(html).toContain('2 units');
    expect(html).not.toContain('sm:justify-end');
  });
});
