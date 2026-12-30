import { describe, expect, test } from 'bun:test';
import { LECTURER_XLSX_MIME } from './lecturer-xlsx-types';
import {
  buildLecturerXlsxUrl,
  classifyLecturerXlsxFailure,
  downloadLecturerXlsx,
  lecturerXlsxFilename,
  saveXlsxBlob,
  type LecturerXlsxBulkQuery,
  type LecturerXlsxFailureKind,
  type LecturerXlsxFetch,
} from './lecturer-xlsx-download';
const XLSX_BYTES = new Uint8Array([
  0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00,
]);
function xlsxBuffer(): ArrayBuffer {
  const copy = new ArrayBuffer(XLSX_BYTES.byteLength);
  new Uint8Array(copy).set(XLSX_BYTES);
  return copy;
}
function xlsxResponse(
  bytes: ArrayBuffer = xlsxBuffer(),
  headers: Record<string, string> = {},
): Response {
  return new Response(bytes, {
    status: 200,
    headers: {
      'content-type': LECTURER_XLSX_MIME,
      'content-disposition':
        'attachment; filename="i-serve-lecturer-export-20261230T224600Z.xlsx"',
      ...headers,
    },
  });
}

function problemResponse(status: number, code?: string): Response {
  const body = code
    ? JSON.stringify({ title: 'Failed', status, code, detail: 'server detail' })
    : 'plain failure';
  return new Response(body, {
    status,
    headers: {
      'content-type': code
        ? 'application/problem+json'
        : 'text/plain; charset=utf-8',
    },
  });
}

function recordingFetch(response: Response) {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fetchImpl: LecturerXlsxFetch = async (input, init) => {
    calls.push({ url: String(input), init });
    return response;
  };
  return { fetchImpl, calls };
}

describe('lecturer xlsx request urls', () => {
  test('bulk url sends active filters and sorting without pagination limits', () => {
    const query: LecturerXlsxBulkQuery = {
      unitSlug: 'unit-a',
      scenarioSlug: 'scenario-b',
      activityType: 'activity',
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-31T17:00:00.000Z',
      interactionStatus: 'finished',
      assessmentStatus: 'completed',
      studentSlug: 'usr-demo-student',
      search: '  Rina  ',
      sort: 'studentName',
      direction: 'asc',
    };
    const parsed = new URL(
      buildLecturerXlsxUrl({ scope: 'bulk', query }),
      'http://localhost',
    );
    expect(parsed.pathname).toBe('/api/v1/results/export/xlsx');
    expect(parsed.searchParams.get('unitSlug')).toBe('unit-a');
    expect(parsed.searchParams.get('scenarioSlug')).toBe('scenario-b');
    expect(parsed.searchParams.get('activityType')).toBe('activity');
    expect(parsed.searchParams.get('from')).toBe('2026-12-01T00:00:00.000Z');
    expect(parsed.searchParams.get('to')).toBe('2026-12-31T17:00:00.000Z');
    expect(parsed.searchParams.get('interactionStatus')).toBe('finished');
    expect(parsed.searchParams.get('assessmentStatus')).toBe('completed');
    expect(parsed.searchParams.get('studentSlug')).toBe('usr-demo-student');
    expect(parsed.searchParams.get('search')).toBe('Rina');
    expect(parsed.searchParams.get('sort')).toBe('studentName');
    expect(parsed.searchParams.get('direction')).toBe('asc');
    expect(parsed.searchParams.has('page')).toBe(false);
    expect(parsed.searchParams.has('pageSize')).toBe(false);
  });

  test('bulk url stays bare with no active filters', () => {
    expect(buildLecturerXlsxUrl({ scope: 'bulk' })).toBe(
      '/api/v1/results/export/xlsx',
    );
    expect(buildLecturerXlsxUrl({ scope: 'bulk', query: {} })).toBe(
      '/api/v1/results/export/xlsx',
    );
  });

  test('detail url binds only the encoded authorized session slug', () => {
    expect(
      buildLecturerXlsxUrl({ scope: 'detail', sessionSlug: 'ses/abc 1' }),
    ).toBe('/api/v1/results/ses%2Fabc%201/export/xlsx');
  });
});

describe('lecturer xlsx filenames', () => {
  test('uses safe xlsx disposition names and scope fallbacks', () => {
    expect(
      lecturerXlsxFilename(
        'bulk',
        'attachment; filename="i-serve-lecturer-export-20261230T224600Z.xlsx"',
      ),
    ).toBe('i-serve-lecturer-export-20261230T224600Z.xlsx');
    expect(
      lecturerXlsxFilename(
        'detail',
        'attachment; filename=i-serve-session-summary-20261230T224600Z.xlsx',
      ),
    ).toBe('i-serve-session-summary-20261230T224600Z.xlsx');
    expect(lecturerXlsxFilename('bulk', null)).toBe(
      'i-serve-lecturer-export.xlsx',
    );
    expect(lecturerXlsxFilename('detail', null)).toBe(
      'i-serve-session-summary.xlsx',
    );
    expect(
      lecturerXlsxFilename('bulk', 'attachment; filename="../evil.html"'),
    ).toBe('i-serve-lecturer-export.xlsx');
    expect(
      lecturerXlsxFilename('bulk', 'attachment; filename="report.txt"'),
    ).toBe('i-serve-lecturer-export.xlsx');
  });
});

describe('downloadLecturerXlsx', () => {
  test('downloads a validated xlsx for filtered bulk export', async () => {
    const { fetchImpl, calls } = recordingFetch(xlsxResponse());
    const saved: Array<{ blob: Blob; filename: string }> = [];
    const outcome = await downloadLecturerXlsx({
      request: {
        scope: 'bulk',
        query: {
          unitSlug: 'unit-a',
          activityType: 'activity',
          sort: 'activityType',
        },
      },
      fetchImpl,
      save: (blob, filename) => saved.push({ blob, filename }),
    });
    expect(outcome).toEqual({
      ok: true,
      filename: 'i-serve-lecturer-export-20261230T224600Z.xlsx',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain('/api/v1/results/export/xlsx?');
    expect(calls[0]!.url).toContain('unitSlug=unit-a');
    expect(calls[0]!.url).not.toContain('page=');
    expect(calls[0]!.init?.cache).toBe('no-store');
    expect(calls[0]!.init?.credentials).toBe('same-origin');
    expect(saved).toHaveLength(1);
    expect(saved[0]!.filename).toBe(
      'i-serve-lecturer-export-20261230T224600Z.xlsx',
    );
    expect(saved[0]!.blob.type).toBe(LECTURER_XLSX_MIME);
    const savedBytes = new Uint8Array(await saved[0]!.blob.arrayBuffer());
    expect(savedBytes).toEqual(XLSX_BYTES);
  });

  test('downloads detail xlsx for the authorized current session', async () => {
    const { fetchImpl, calls } = recordingFetch(
      xlsxResponse(undefined, { 'content-disposition': '' }),
    );
    const saved: string[] = [];
    const outcome = await downloadLecturerXlsx({
      request: { scope: 'detail', sessionSlug: 'ses-current' },
      fetchImpl,
      save: (_blob, filename) => saved.push(filename),
    });
    expect(calls[0]!.url).toBe('/api/v1/results/ses-current/export/xlsx');
    expect(outcome).toEqual({
      ok: true,
      filename: 'i-serve-session-summary.xlsx',
    });
    expect(saved).toEqual(['i-serve-session-summary.xlsx']);
  });

  test('never saves JSON, HTML or forged content as xlsx', async () => {
    const cases: Array<Response> = [
      new Response(JSON.stringify({ error: 'nope' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
      new Response('<html><body>Login</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      }),
      // Declares the xlsx MIME but the bytes are HTML, not a ZIP archive.
      new Response('<html><body>Login</body></html>', {
        status: 200,
        headers: { 'content-type': LECTURER_XLSX_MIME },
      }),
      // Declares xlsx MIME but body is empty.
      new Response(new ArrayBuffer(0), {
        status: 200,
        headers: { 'content-type': LECTURER_XLSX_MIME },
      }),
      new Response(null, { status: 204 }),
    ];
    for (const response of cases) {
      const { fetchImpl } = recordingFetch(response);
      let saved = false;
      const outcome = await downloadLecturerXlsx({
        request: { scope: 'bulk' },
        fetchImpl,
        save: () => {
          saved = true;
        },
      });
      expect(saved).toBe(false);
      expect(outcome.ok).toBe(false);
    }
  });

  test('maps policy, authorization, limit, validation and server failures', async () => {
    const cases: Array<[Response, LecturerXlsxFailureKind]> = [
      [problemResponse(401, 'UNAUTHENTICATED'), 'unauthorized'],
      [problemResponse(403, 'PERMISSION_DENIED'), 'forbidden'],
      [problemResponse(403, 'ACCOUNT_INACTIVE'), 'forbidden'],
      [problemResponse(503, 'EXPORT_POLICY_REQUIRED'), 'policy_unavailable'],
      [problemResponse(404, 'RESOURCE_NOT_FOUND'), 'not_found'],
      [problemResponse(413, 'PAYLOAD_TOO_LARGE'), 'payload_too_large'],
      [problemResponse(422, 'VALIDATION_FAILED'), 'validation'],
      [problemResponse(400), 'validation'],
      [problemResponse(503, 'TECHNICAL_FAILURE'), 'unexpected'],
      [problemResponse(500, 'INTERNAL_ERROR'), 'unexpected'],
    ];
    for (const [response, kind] of cases) {
      const { fetchImpl } = recordingFetch(response);
      let saved = false;
      const outcome = await downloadLecturerXlsx({
        request: { scope: 'bulk' },
        fetchImpl,
        save: () => {
          saved = true;
        },
      });
      expect(saved).toBe(false);
      expect(outcome).toEqual({ ok: false, kind });
    }
  });

  test('reports network failures without saving', async () => {
    const fetchImpl: LecturerXlsxFetch = async () => {
      throw new TypeError('offline');
    };
    let saved = false;
    const outcome = await downloadLecturerXlsx({
      request: { scope: 'bulk' },
      fetchImpl,
      save: () => {
        saved = true;
      },
    });
    expect(saved).toBe(false);
    expect(outcome).toEqual({ ok: false, kind: 'network' });
  });

  test('classifies statuses independent of response bodies', () => {
    expect(classifyLecturerXlsxFailure(413, null)).toBe('payload_too_large');
    expect(classifyLecturerXlsxFailure(503, 'EXPORT_POLICY_REQUIRED')).toBe(
      'policy_unavailable',
    );
    expect(classifyLecturerXlsxFailure(503, null)).toBe('unexpected');
  });
});

describe('saveXlsxBlob', () => {
  test('clicks a temporary download anchor and always revokes the blob url', () => {
    const originalDocumentDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      'document',
    );
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    const anchor = {
      href: '',
      download: '',
      rel: '',
      style: {} as Record<string, string>,
      click: () => {},
      remove: () => {
        removed = true;
      },
    };
    let removed = false;
    let appended = false;
    let createdBlob: Blob | MediaSource | null = null;
    let revokedUrl: string | null = null;
    URL.createObjectURL = (blob) => {
      createdBlob = blob;
      return 'blob:xlsx-test';
    };
    URL.revokeObjectURL = (url) => {
      revokedUrl = String(url);
    };
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        createElement: (tag: string) => {
          expect(tag).toBe('a');
          return anchor;
        },
        body: {
          appendChild: (node: unknown) => {
            appended = node === anchor;
            return node;
          },
        },
      },
    });
    try {
      saveXlsxBlob(
        new Blob([XLSX_BYTES], { type: LECTURER_XLSX_MIME }),
        'report.xlsx',
      );
      expect(createdBlob).toBeInstanceOf(Blob);
      expect(anchor.href).toBe('blob:xlsx-test');
      expect(anchor.download).toBe('report.xlsx');
      expect(anchor.rel).toBe('noopener');
      expect(appended).toBe(true);
      expect(removed).toBe(true);
      expect(String(revokedUrl)).toBe('blob:xlsx-test');

      removed = false;
      revokedUrl = null;
      anchor.click = () => {
        throw new Error('download blocked');
      };
      expect(() =>
        saveXlsxBlob(
          new Blob([XLSX_BYTES], { type: LECTURER_XLSX_MIME }),
          'report.xlsx',
        ),
      ).toThrow('download blocked');
      expect(removed).toBe(true);
      expect(String(revokedUrl)).toBe('blob:xlsx-test');
    } finally {
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      if (originalDocumentDescriptor) {
        Object.defineProperty(
          globalThis,
          'document',
          originalDocumentDescriptor,
        );
      } else {
        Reflect.deleteProperty(globalThis, 'document');
      }
    }
  });
});
