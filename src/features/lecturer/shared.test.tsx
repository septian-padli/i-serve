import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReadinessPanel } from './shared';

describe('ReadinessPanel', () => {
  test('renders Ready to publish directly as title without status badge', () => {
    const html = renderToStaticMarkup(
      <ReadinessPanel
        report={{ ready: true, issues: [] }}
        locale="en"
        isPublished={false}
        hasDraft={true}
      />,
    );

    expect(html).toContain('>Ready to publish<');
    expect(html).toContain('All publishing requirements are met.');
    expect(html).not.toContain('Publication readiness checks');
    expect(html).not.toContain('rounded-full');
  });

  test('switches title cleanly to published state when published without draft', () => {
    const html = renderToStaticMarkup(
      <ReadinessPanel
        report={{ ready: true, issues: [] }}
        locale="id"
        isPublished={true}
        hasDraft={false}
      />,
    );

    expect(html).toContain('>Sudah diterbitkan<');
    expect(html).toContain('Aktif dan tersedia untuk mahasiswa.');
    expect(html).not.toContain('Pemeriksaan kesiapan publikasi');
  });

  test('uses blocked title without badge when readiness issues exist', () => {
    const html = renderToStaticMarkup(
      <ReadinessPanel
        report={{
          ready: false,
          issues: [{ code: 'MISSING_DRAFT', path: 'draft', blocking: true }],
        }}
        locale="en"
      />,
    );

    expect(html).toContain('Blocked by readiness requirements');
    expect(html).not.toContain('Publication readiness checks');
  });
});
