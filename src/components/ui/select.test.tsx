import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { FilterBar } from '@/components/patterns/filter-bar';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select';

describe('Select UI component', () => {
  test('renders custom combobox trigger and hides Radix bubble select', () => {
    const html = renderToStaticMarkup(
      <Select value="completed" disabled>
        <SelectTrigger
          id="status-select"
          aria-describedby="status-help"
          aria-invalid="true"
        >
          <SelectValue placeholder="Choose status" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="completed">Assessed (completed)</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>,
    );

    expect(html).toContain('role="combobox"');
    expect(html).toContain('id="status-select"');
    expect(html).toContain('aria-describedby="status-help"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('data-slot="select-trigger"');
    expect(html).toContain('<select aria-hidden="true" tabindex="-1"');
  });

  test('renders placeholder when no value is selected', () => {
    const html = renderToStaticMarkup(
      <Select>
        <SelectTrigger id="empty-select">
          <SelectValue placeholder="Select an option" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value="one">One</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>,
    );

    expect(html).toContain('Select an option');
    expect(html).toContain('data-placeholder=""');
  });

  test('FilterBar binds labels to custom SelectTrigger controls and renders selected label', () => {
    const html = renderToStaticMarkup(
      <FilterBar
        filters={[
          {
            id: 'activity-type',
            label: 'Activity type',
            value: 'all',
            options: [
              { value: 'all', label: 'All' },
              { value: 'conversation', label: 'AI Conversation' },
            ],
            onChange: () => {},
          },
          {
            id: 'outcome-status',
            label: 'Outcome status',
            value: 'completed',
            options: [
              { value: 'all', label: 'All statuses' },
              { value: 'completed', label: 'Assessed (completed)' },
            ],
            onChange: () => {},
          },
        ]}
      />,
    );

    for (const filterId of ['activity-type', 'outcome-status']) {
      const controlId = html.match(
        new RegExp(`id="([^"]+-filter-${filterId})"`),
      )?.[1];
      expect(controlId).toBeDefined();
      expect(html).toContain(`for="${controlId}"`);
    }
    expect(html).toContain('All');
    expect(html).toContain('Assessed (completed)');
    expect(html).toContain('role="combobox"');
  });
});
