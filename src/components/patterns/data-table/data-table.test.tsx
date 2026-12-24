import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { DataTable, type DataTableColumn } from './index';

interface Row {
  id: string;
  name: string;
  count: number;
}

const rows: Row[] = [
  { id: 'a', name: 'Alpha', count: 2 },
  { id: 'b', name: 'Beta', count: 1 },
];

const columns: DataTableColumn<Row>[] = [
  {
    id: 'name',
    header: 'Name',
    isRowHeader: true,
    enableSorting: true,
    sortKey: 'name',
    cell: (row) => row.name,
  },
  {
    id: 'count',
    header: 'Count',
    align: 'right',
    enableSorting: true,
    sortKey: 'count',
    cell: (row) => row.count,
  },
];

describe('shared TanStack DataTable', () => {
  test('renders server-paginated rows, sortable headers and offset controls', () => {
    const html = renderToStaticMarkup(
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        caption="Example table"
        sorting={{
          sort: 'name',
          direction: 'asc',
          onChange: () => undefined,
        }}
        pagination={{
          mode: 'server',
          page: 1,
          pageSize: 10,
          totalItems: 25,
          onPageChange: () => undefined,
          onPageSizeChange: () => undefined,
        }}
      />,
    );
    expect(html).toContain('Example table');
    expect(html).toContain('Alpha');
    expect(html).toContain('aria-sort="ascending"');
    expect(html).toContain('Page 1 of 3');
    expect(html).toContain('25 items');
    expect(html).toContain('Rows per page');
    expect(html).toContain('Name, sorted ascending');
  });

  test('renders loading, error and empty states inside the table wrapper', () => {
    const loading = renderToStaticMarkup(
      <DataTable
        columns={columns}
        rows={[]}
        getRowKey={(row) => row.id}
        caption="Loading table"
        state="loading"
      />,
    );
    expect(loading).toContain('Loading records...');

    const error = renderToStaticMarkup(
      <DataTable
        columns={columns}
        rows={[]}
        getRowKey={(row) => row.id}
        caption="Error table"
        state="error"
        errorState={<p>Custom error</p>}
      />,
    );
    expect(error).toContain('Custom error');

    const empty = renderToStaticMarkup(
      <DataTable
        columns={columns}
        rows={[]}
        getRowKey={(row) => row.id}
        caption="Empty table"
        emptyState={<p>Nothing matches</p>}
      />,
    );
    expect(empty).toContain('Nothing matches');
  });

  test('keeps row selection disabled by default and enables it explicitly', () => {
    const base = renderToStaticMarkup(
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        caption="Plain table"
      />,
    );
    expect(base).not.toContain('Select row');

    const selectable = renderToStaticMarkup(
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        caption="Selectable table"
        selection={{
          enabled: true,
          getRowId: (row) => row.id,
        }}
      />,
    );
    expect(selectable).toContain('Select row');
    expect(selectable).toContain('Select all rows on this page');
  });

  test('renders expandable row controls without exposing editor content until opened', () => {
    const html = renderToStaticMarkup(
      <DataTable
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        caption="Editable table"
        variant="editable"
        expansion={{
          renderExpandedRow: (row) => <p>Editor for {row.name}</p>,
        }}
      />,
    );
    expect(html).toContain('Expand row');
    expect(html).not.toContain('Editor for Alpha');
    expect(html).not.toContain('data-expanded-for');
  });

  test('client pagination renders only the requested page size and page count', () => {
    const manyRows = Array.from({ length: 12 }, (_, index) => ({
      id: `row-${index + 1}`,
      name: `Row ${index + 1}`,
      count: index + 1,
    }));
    const html = renderToStaticMarkup(
      <DataTable
        columns={columns}
        rows={manyRows}
        getRowKey={(row) => row.id}
        caption="Paginated table"
        pagination={{ mode: 'client', initialPageSize: 10 }}
      />,
    );
    expect(html).toContain('Row 1');
    expect(html).toContain('Row 10');
    expect(html).not.toContain('Row 11');
    expect(html).toContain('Page 1 of 2');
  });
});
