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
              { value: 'conversation', label: 'Meet the Guest' },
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

  test('FilterBar supports embedded variant without nested card box and single-row tablet layout for one filter', () => {
    const html = renderToStaticMarkup(
      <FilterBar
        variant="embedded"
        search={{
          value: '',
          onChange: () => {},
          placeholder: 'Search by unit title or slug...',
        }}
        filters={[
          {
            id: 'unit-status',
            label: 'Status',
            value: 'all',
            options: [{ value: 'all', label: 'All statuses' }],
            onChange: () => {},
          },
        ]}
        onReset={() => {}}
        hasActiveFilters
      />,
    );

    expect(html).toContain('border-b border-border pb-4');
    expect(html).not.toContain('rounded-[var(--radius-card)]');
    expect(html).toContain('sm:flex-row sm:flex-wrap sm:items-end');
    expect(html).toContain('sm:w-48');
    expect(html).toContain('w-full sm:w-auto');
  });

  test('FilterBar uses two-column grid on tablet when multiple filters are present', () => {
    const html = renderToStaticMarkup(
      <FilterBar
        search={{
          value: '',
          onChange: () => {},
        }}
        filters={[
          {
            id: 'role',
            label: 'Role',
            value: 'all',
            options: [{ value: 'all', label: 'All roles' }],
            onChange: () => {},
          },
          {
            id: 'status',
            label: 'Status',
            value: 'all',
            options: [{ value: 'all', label: 'All statuses' }],
            onChange: () => {},
          },
        ]}
      />,
    );

    expect(html).toContain(
      'rounded-[var(--radius-card)] border border-border bg-card p-4',
    );
    expect(html).toContain('sm:grid-cols-2');
    expect(html).toContain('grid grid-cols-1 items-end gap-3');
  });

  test('FilterBar uses a two-tier symmetric grid for dense multi-filter panels', () => {
    const html = renderToStaticMarkup(
      <FilterBar
        variant="embedded"
        search={{
          value: '',
          onChange: () => {},
          placeholder: 'Student, unit, scenario',
        }}
        filters={[
          {
            id: 'student',
            label: 'Student',
            value: 'all',
            options: [{ value: 'all', label: 'All' }],
            onChange: () => {},
          },
          {
            id: 'unit',
            label: 'Unit',
            value: 'all',
            options: [{ value: 'all', label: 'All' }],
            onChange: () => {},
          },
          {
            id: 'scenario',
            label: 'Scenario',
            value: 'all',
            options: [{ value: 'all', label: 'All' }],
            onChange: () => {},
          },
          {
            id: 'activity',
            label: 'Activity',
            value: 'all',
            options: [{ value: 'all', label: 'All' }],
            onChange: () => {},
          },
        ]}
        extraFilters={<div data-testid="date-slot">Date field</div>}
        helperText={<p>UTC helper note</p>}
        onReset={() => {}}
        hasActiveFilters
        actions={<button type="button">Columns</button>}
      />,
    );

    expect(html).toContain('border-b border-border pb-4');
    expect(html).toContain('sm:grid-cols-2 xl:grid-cols-4');
    expect(html).toContain('data-testid="date-slot"');
    expect(html).toContain('UTC helper note');
    expect(html).toContain('Columns');
  });
});
