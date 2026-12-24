import { describe, expect, test } from 'bun:test';
import { LogOut } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from './button';

describe('Button loading state', () => {
  test('renders spinner and inline label without stacking children when loadingLabel is omitted', () => {
    const html = renderToStaticMarkup(
      <Button loading>
        <LogOut aria-hidden="true" />
        <span>Keluar</span>
      </Button>,
    );

    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('data-button-spinner=""');
    expect(html).toContain('[&amp;&gt;svg:not([data-button-spinner])]:hidden');
    expect(html).toContain('<span>Keluar</span>');
    // Children must stay direct flex items, not wrapped inside an extra <span>.
    expect(html).not.toContain('</svg><span><svg');
  });

  test('replaces children with spinner and loadingLabel when loadingLabel is provided', () => {
    const html = renderToStaticMarkup(
      <Button loading loadingLabel="Memproses...">
        <LogOut aria-hidden="true" />
        <span>Keluar</span>
      </Button>,
    );

    expect(html).toContain('data-button-spinner=""');
    expect(html).toContain('<span>Memproses...</span>');
    expect(html).not.toContain('Keluar');
    expect(html).not.toContain('lucide-log-out');
  });

  test('renders only spinner for icon-sized buttons when loading without loadingLabel', () => {
    const html = renderToStaticMarkup(
      <Button size="icon" loading aria-label="Keluar">
        <LogOut aria-hidden="true" />
      </Button>,
    );

    expect(html).toContain('data-button-spinner=""');
    expect(html).not.toContain('lucide-log-out');
  });
});
