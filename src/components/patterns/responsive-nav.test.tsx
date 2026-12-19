import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildStudentNavItems } from '@/lib/ui/navigation';
import { ResponsiveNav } from './responsive-nav';

describe('ResponsiveNav', () => {
  test('bottom variant shows visible label only for the active item and sr-only labels for inactive items', () => {
    const items = buildStudentNavItems('id');
    const html = renderToStaticMarkup(
      <ResponsiveNav
        variant="bottom"
        items={items}
        pathname="/app"
        locale="id"
      />,
    );

    expect(html).toContain('aria-current="page"');
    expect(html).toContain('<span class="max-w-full truncate">Beranda</span>');
    expect(html).toContain('title="Pembelajaran"');
    expect(html).toContain('<span class="sr-only">Pembelajaran</span>');
    expect(html).toContain('title="Riwayat"');
    expect(html).toContain('<span class="sr-only">Riwayat</span>');
    expect(html).not.toContain(
      '<span class="max-w-full truncate">Pembelajaran</span>',
    );
    expect(html).not.toContain(
      '<span class="max-w-full truncate">Riwayat</span>',
    );
  });

  test('bottom variant keeps disabled items icon-only with sr-only labels', () => {
    const items = buildStudentNavItems('id', {
      availableRoutes: ['/app'],
      showUnavailable: true,
    });
    const html = renderToStaticMarkup(
      <ResponsiveNav
        variant="bottom"
        items={items}
        pathname="/app"
        locale="id"
      />,
    );

    expect(html).toContain('<span class="max-w-full truncate">Beranda</span>');
    expect(html).toContain('<span class="sr-only">Pembelajaran</span>');
    expect(html).toContain('<span class="sr-only">Riwayat</span>');
    expect(html).not.toContain(
      '<span class="max-w-full truncate">Pembelajaran</span>',
    );
  });

  test('horizontal variant keeps labels visible for all items', () => {
    const items = buildStudentNavItems('id');
    const html = renderToStaticMarkup(
      <ResponsiveNav
        variant="horizontal"
        items={items}
        pathname="/app"
        locale="id"
      />,
    );

    expect(html).toContain('<span>Beranda</span>');
    expect(html).toContain('<span>Pembelajaran</span>');
    expect(html).toContain('<span>Riwayat</span>');
  });
});
