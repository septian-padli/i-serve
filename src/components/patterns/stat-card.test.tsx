import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MetricGrid } from './stat-card';

describe('MetricGrid', () => {
  test('supports 5-column responsive layout and semantic warning/success tones', () => {
    const html = renderToStaticMarkup(
      <MetricGrid
        columns={5}
        items={[
          {
            label: 'Questions',
            value: '20',
            tone: 'conversation',
            className: 'col-span-2 sm:col-span-4 lg:col-span-1',
          },
          { label: 'No audio', value: '1', tone: 'warning' },
          { label: 'Awaiting approval', value: '0', tone: 'default' },
          { label: 'Approved', value: '19', tone: 'success' },
          { label: 'Needs attention', value: '0', tone: 'default' },
        ]}
      />,
    );

    expect(html).toContain('grid-cols-2 sm:grid-cols-4 lg:grid-cols-5');
    expect(html).toContain('col-span-2 sm:col-span-4 lg:col-span-1');
    expect(html).toContain('bg-warning-subtle');
    expect(html).toContain('bg-success-subtle');
  });
});
