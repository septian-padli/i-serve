import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { getLecturerCopy } from './copy';
import {
  LecturerXlsxExportMenu,
  XlsxExportMenuView,
  lecturerXlsxFailureMessage,
} from './xlsx-export-menu';
import type { LecturerXlsxFailureKind } from '@/features/results/lecturer-xlsx-download';

const FAILURE_KINDS: LecturerXlsxFailureKind[] = [
  'unauthorized',
  'forbidden',
  'policy_unavailable',
  'not_found',
  'payload_too_large',
  'validation',
  'empty',
  'network',
  'unexpected',
];

describe('LecturerXlsxExportMenu', () => {
  test('renders one accessible menu trigger with page-specific label in both locales', () => {
    const en = getLecturerCopy('en').xlsxExport;
    const enHtml = renderToStaticMarkup(
      <LecturerXlsxExportMenu
        request={{ scope: 'bulk', query: { unitSlug: 'unit-a' } }}
        triggerLabel={en.exportDataLabel}
        copy={en}
      />,
    );
    expect(enHtml).toContain('Export Data');
    expect(enHtml).toContain('<button');
    expect(enHtml).toContain('aria-haspopup="menu"');
    expect(enHtml).toContain('aria-expanded="false"');
    expect(enHtml).toContain('type="button"');
    expect(enHtml).not.toContain('disabled=""');
    expect(enHtml).not.toContain('tabindex="-1"');
    expect(enHtml).not.toContain('Export CSV');

    const id = getLecturerCopy('id').xlsxExport;
    const idHtml = renderToStaticMarkup(
      <LecturerXlsxExportMenu
        request={{ scope: 'detail', sessionSlug: 'ses-current' }}
        triggerLabel={id.downloadReportLabel}
        copy={id}
      />,
    );
    expect(idHtml).toContain('Unduh Laporan');
    expect(idHtml).toContain('aria-haspopup="menu"');
    expect(idHtml).not.toContain('Ekspor CSV');
  });

  test('shows localized loading state while preventing duplicate downloads', () => {
    for (const locale of ['en', 'id'] as const) {
      const copy = getLecturerCopy(locale).xlsxExport;
      const html = renderToStaticMarkup(
        <XlsxExportMenuView
          triggerLabel={copy.exportDataLabel}
          copy={copy}
          status="exporting"
          message={null}
          onDownload={() => {}}
        />,
      );
      expect(html).toContain('aria-busy="true"');
      expect(html).toContain('disabled=""');
      expect(html).toContain(copy.preparingLabel);
      expect(html).not.toContain(copy.exportDataLabel);
    }
  });

  test('uses full-width mobile trigger that shrinks on small screens and above', () => {
    const copy = getLecturerCopy('en').xlsxExport;
    const html = renderToStaticMarkup(
      <XlsxExportMenuView
        triggerLabel={copy.exportDataLabel}
        copy={copy}
        status="idle"
        message={null}
        onDownload={() => {}}
      />,
    );
    expect(html).toContain(
      'flex w-full flex-col items-stretch gap-1.5 sm:w-auto sm:items-end',
    );
    expect(html).toContain('w-full sm:w-auto');
  });

  test('renders failure messages with alert semantics and localized limit guidance', () => {
    for (const locale of ['en', 'id'] as const) {
      const copy = getLecturerCopy(locale).xlsxExport;
      const message = lecturerXlsxFailureMessage('payload_too_large', copy);
      const html = renderToStaticMarkup(
        <XlsxExportMenuView
          triggerLabel={copy.exportDataLabel}
          copy={copy}
          status="error"
          message={message}
          onDownload={() => {}}
        />,
      );
      expect(html).toContain('role="alert"');
      expect(html).toContain('1500');
      expect(html).toContain(message);
    }
    const en = getLecturerCopy('en').xlsxExport;
    expect(lecturerXlsxFailureMessage('payload_too_large', en)).toContain(
      'Narrow the date, unit, activity, or other filters',
    );
    const id = getLecturerCopy('id').xlsxExport;
    expect(lecturerXlsxFailureMessage('payload_too_large', id)).toContain(
      'Persempit',
    );
  });

  test('renders honest unavailable state for capability denial', () => {
    for (const locale of ['en', 'id'] as const) {
      const copy = getLecturerCopy(locale).xlsxExport;
      for (const kind of ['forbidden', 'policy_unavailable'] as const) {
        const message = lecturerXlsxFailureMessage(kind, copy);
        const html = renderToStaticMarkup(
          <XlsxExportMenuView
            triggerLabel={copy.downloadReportLabel}
            copy={copy}
            status="unavailable"
            message={message}
            onDownload={() => {}}
          />,
        );
        expect(html).toContain('role="status"');
        expect(html).toContain(message);
        expect(html).not.toContain('role="alert"');
      }
    }
    const en = getLecturerCopy('en').xlsxExport;
    expect(lecturerXlsxFailureMessage('forbidden', en)).toContain(
      'unavailable',
    );
    expect(lecturerXlsxFailureMessage('policy_unavailable', en)).toContain(
      'not enabled',
    );
  });

  test('localizes every failure kind in English and Indonesian', () => {
    const en = getLecturerCopy('en').xlsxExport;
    const id = getLecturerCopy('id').xlsxExport;
    for (const kind of FAILURE_KINDS) {
      const enMessage = lecturerXlsxFailureMessage(kind, en);
      const idMessage = lecturerXlsxFailureMessage(kind, id);
      expect(enMessage.length).toBeGreaterThan(0);
      expect(idMessage.length).toBeGreaterThan(0);
      expect(enMessage).not.toBe(idMessage);
      expect(enMessage).not.toContain('{limit}');
      expect(idMessage).not.toContain('{limit}');
    }
  });
  test('uses scope-neutral validation copy for bulk and detail requests', () => {
    const en = getLecturerCopy('en').xlsxExport;
    const id = getLecturerCopy('id').xlsxExport;
    const enMessage = lecturerXlsxFailureMessage('validation', en);
    const idMessage = lecturerXlsxFailureMessage('validation', id);
    expect(enMessage).toContain('export request');
    expect(enMessage).toContain('session');
    expect(enMessage).toContain('filters');
    expect(enMessage).not.toContain('The current filters are invalid');
    expect(idMessage).toContain('Permintaan ekspor');
    expect(idMessage).toContain('sesi');
    expect(idMessage).toContain('filter');
    expect(idMessage).not.toContain('Filter saat ini tidak valid');
  });
});
