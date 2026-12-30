/**
 * D's independent acceptance tests against the frozen Lecturer XLSX contract.
 *
 * Fixtures and expected values live in `helpers/xlsx-acceptance-fixtures.ts`
 * and are derived independently from B's renderer fixtures. Workbook output is
 * parsed by `helpers/xlsx-reader.ts`, which shares no code with the renderer.
 */
import { describe, expect, test } from 'bun:test';
import {
  LECTURER_XLSX_BULK_SHEET_NAMES,
  expectedLecturerXlsxSheetNames,
} from '../../src/features/results/lecturer-xlsx-types';
import { renderLecturerXlsxWorkbook } from '../../src/features/results/lecturer-xlsx-workbook';
import {
  ACCEPTANCE_EXPECTED,
  buildBulkAcceptanceInput,
  buildDetailInput,
  buildPendingOnlyInput,
  buildReleasedFormulaRiskInput,
} from './helpers/xlsx-acceptance-fixtures';
import {
  excelSerialToIsoDate,
  findFormulaAndHyperlinkCells,
  listPackagePaths,
  parseWorkbook,
  readChartParts,
  unzipPackage,
  type ParsedWorkbook,
} from './helpers/xlsx-reader';

const ACTIVITY_LABEL_PATTERNS = {
  conversation: /conversation|meet the guest/i,
  activity: /activities|catch the point/i,
  vocab_focus: /vocab|language boost/i,
} as const;

function isActivity(value: string, activity: string): boolean {
  const pattern =
    ACTIVITY_LABEL_PATTERNS[activity as keyof typeof ACTIVITY_LABEL_PATTERNS];
  return pattern ? pattern.test(value) : value === activity;
}

type Sheet = ParsedWorkbook['sheets'][number];

function norm(value: string): string {
  return value
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findHeaderRow(
  sheet: Sheet,
  required: string[],
): {
  headerIndex: number;
  headers: string[];
} {
  for (let index = 0; index < sheet.rows.length; index += 1) {
    const headers = sheet.rows[index]!.map(norm);
    const matchesAll = required.every((needle) =>
      headers.some((header) => header.includes(needle)),
    );
    if (matchesAll) return { headerIndex: index, headers };
  }
  throw new Error(
    `Header row not found in "${sheet.name}" for ${JSON.stringify(required)}. Rows: ${JSON.stringify(sheet.rows.slice(0, 5))}`,
  );
}

interface Table {
  sheet: Sheet;
  headers: string[];
  rows: string[][];
}

function tableOf(sheet: Sheet, required: string[]): Table {
  const { headerIndex, headers } = findHeaderRow(sheet, required);
  const rows = sheet.rows
    .slice(headerIndex + 1)
    .filter((row) => row.some((cell) => (cell ?? '').trim() !== ''));
  return { sheet, headers, rows };
}

function col(table: Table, pattern: RegExp): number {
  const index = table.headers.findIndex((header) => pattern.test(header));
  if (index < 0) {
    throw new Error(
      `Column ${pattern} not found in ${table.sheet.name}. Headers: ${JSON.stringify(table.headers)}`,
    );
  }
  return index;
}

function cell(row: string[], index: number): string {
  return (row[index] ?? '').trim();
}

function columnCells(table: Table, pattern: RegExp): string[] {
  const index = col(table, pattern);
  return table.rows.map((row) => cell(row, index));
}

function findRow(
  table: Table,
  predicate: (value: (pattern: RegExp) => string) => boolean,
): string[] {
  const row = table.rows.find((candidate) =>
    predicate((pattern) => cell(candidate, col(table, pattern))),
  );
  if (!row) {
    throw new Error(
      `No matching row in ${table.sheet.name}. Headers: ${JSON.stringify(table.headers)}`,
    );
  }
  return row;
}

function sheetByName(parsed: ParsedWorkbook, name: string): Sheet {
  const sheet = parsed.sheets.find((candidate) => candidate.name === name);
  if (!sheet) {
    throw new Error(
      `Sheet "${name}" missing. Present: ${JSON.stringify(parsed.sheetNames)}`,
    );
  }
  return sheet;
}

function numeric(cellValue: string): number | null {
  if (cellValue.trim() === '') return null;
  const parsed = Number(cellValue);
  return Number.isFinite(parsed) ? parsed : null;
}

function render(input: Parameters<typeof renderLecturerXlsxWorkbook>[0]) {
  const output = renderLecturerXlsxWorkbook(input);
  const pkg = unzipPackage(output.bytes);
  const parsed = parseWorkbook(output.bytes);
  return { output, pkg, parsed };
}

describe('frozen sheet contract', () => {
  test('bulk always names six sheets in fixed order even for one activity', () => {
    expect([...LECTURER_XLSX_BULK_SHEET_NAMES]).toEqual([
      '01 Overview',
      '02 Student Summary',
      '03 Sessions',
      '04 Dimensions',
      '05 Responses',
      '06 Speech Metrics',
    ]);
    expect(expectedLecturerXlsxSheetNames('bulk', 'conversation')).toEqual([
      ...LECTURER_XLSX_BULK_SHEET_NAMES,
    ]);
  });

  test('detail sheet lists reuse builders in consecutive numbering', () => {
    expect(expectedLecturerXlsxSheetNames('detail', 'conversation')).toEqual([
      '01 Session Summary',
      '02 Dimensions',
      '03 Speech Metrics',
    ]);
    expect(expectedLecturerXlsxSheetNames('detail', 'activity')).toEqual([
      '01 Session Summary',
      '02 Dimensions',
      '03 Responses',
      '04 Speech Metrics',
    ]);
    expect(expectedLecturerXlsxSheetNames('detail', 'vocab_focus')).toEqual([
      '01 Session Summary',
      '02 Responses',
      '03 Speech Metrics',
    ]);
  });
});

describe('bulk workbook structure and package safety', () => {
  const { output, pkg, parsed } = render(buildBulkAcceptanceInput());

  test('writes exactly six sheets in contract order', () => {
    expect(output.sheetNames).toEqual([...LECTURER_XLSX_BULK_SHEET_NAMES]);
    expect(parsed.sheetNames).toEqual([...LECTURER_XLSX_BULK_SHEET_NAMES]);
  });

  test('contains no macros, external links or formulas', () => {
    const paths = listPackagePaths(pkg);
    expect(paths.some((path) => path.includes('vbaProject'))).toBe(false);
    expect(paths.some((path) => path.includes('externalLink'))).toBe(false);
    expect(findFormulaAndHyperlinkCells(pkg, parsed)).toEqual([]);
    for (const path of paths) {
      if (!path.endsWith('.rels')) continue;
      const rels = Buffer.from(pkg.files.get(path)!).toString('utf8');
      expect(rels).not.toContain('TargetMode="External"');
    }
  });

  test('01 Overview carries metric definitions and denominators', () => {
    const overview = sheetByName(parsed, '01 Overview');
    const text = overview.rows
      .flatMap((row) => row.map((value) => value ?? ''))
      .join(' ')
      .toLowerCase();
    expect(text).toContain('mean');
    expect(text).toContain('median');
    expect(text).toContain('sample');
    expect(text).toContain('denominator');
  });

  test('native charts appear for mean by activity and CEFR counts when data exist', () => {
    const charts = readChartParts(pkg);
    expect(charts.length).toBeGreaterThanOrEqual(2);
    const titles = charts
      .flatMap((chart) => chart.titleTexts)
      .join(' ')
      .toLowerCase();
    expect(titles).toContain('mean');
    expect(titles).toContain('cefr');
    for (const chart of charts) {
      expect(chart.references.length).toBeGreaterThan(0);
      for (const reference of chart.references) {
        expect(reference).toMatch(/^'?01 Overview'?!/);
      }
    }
  });

  test('pending-only cohort omits charts instead of charting zeroes', () => {
    const pending = render(buildPendingOnlyInput());
    expect(pending.output.sheetNames).toEqual([
      ...LECTURER_XLSX_BULK_SHEET_NAMES,
    ]);
    expect(readChartParts(pending.pkg)).toEqual([]);
    const overview = sheetByName(pending.parsed, '01 Overview');
    const rowsText = overview.rows.flat().join(' ');
    expect(rowsText).toContain('activity');
  });
});

describe('independent raw-to-sheet row counts', () => {
  const { parsed } = render(buildBulkAcceptanceInput());

  test('03 Sessions has one row per eligible session', () => {
    const table = tableOf(sheetByName(parsed, '03 Sessions'), [
      'session ref',
      'participant ref',
      'activity',
    ]);
    expect(table.rows.length).toBe(ACCEPTANCE_EXPECTED.sessionRows);
  });

  test('02 Student Summary has one row per participant x activity', () => {
    const table = tableOf(sheetByName(parsed, '02 Student Summary'), [
      'participant ref',
      'activity',
    ]);
    expect(table.rows.length).toBe(ACCEPTANCE_EXPECTED.studentSummaryRows);
  });

  test('04 Dimensions has one row per stored criterion without invented rows', () => {
    const table = tableOf(sheetByName(parsed, '04 Dimensions'), [
      'session ref',
      'criterion',
    ]);
    expect(table.rows.length).toBe(ACCEPTANCE_EXPECTED.dimensionRows);
    expect(table.rows.some((row) => /vocab/i.test(row.join(' ')))).toBe(false);
  });

  test('05 Responses has one row per submission/attempt plus placeholders', () => {
    const table = tableOf(sheetByName(parsed, '05 Responses'), [
      'session ref',
      'position',
      'response',
    ]);
    expect(table.rows.length).toBe(ACCEPTANCE_EXPECTED.responseRows);
  });

  test('06 Speech Metrics has one row per distinct stored measurement', () => {
    const table = tableOf(sheetByName(parsed, '06 Speech Metrics'), [
      'session ref',
      'source type',
    ]);
    expect(table.rows.length).toBe(ACCEPTANCE_EXPECTED.speechRows);
  });
});

describe('redaction, zeros, booleans and blank handling', () => {
  const unreleased = render(buildBulkAcceptanceInput());
  const released = render(
    buildBulkAcceptanceInput({
      releaseStudentName: true,
      releaseQuestionText: true,
    }),
  );

  test('student name and question text stay blank unless released', () => {
    const sessions = tableOf(sheetByName(unreleased.parsed, '03 Sessions'), [
      'session ref',
      'participant ref',
    ]);
    const session = findRow(
      sessions,
      (get) => get(/session ref/) === 'sref-conv-1',
    );
    const nameColumn = col(sessions, /(student|participant).*name|^name$/);
    expect(cell(session, nameColumn)).toBe('');

    const responses = tableOf(sheetByName(unreleased.parsed, '05 Responses'), [
      'session ref',
      'position',
    ]);
    expect(
      columnCells(responses, /question/).every((value) => value === ''),
    ).toBe(true);

    const releasedSessions = tableOf(
      sheetByName(released.parsed, '03 Sessions'),
      ['session ref', 'participant ref'],
    );
    const releasedSession = findRow(
      releasedSessions,
      (get) => get(/session ref/) === 'sref-conv-1',
    );
    expect(
      cell(
        releasedSession,
        col(releasedSessions, /(student|participant).*name|^name$/),
      ),
    ).toBe('Ayu Lestari');

    const releasedResponses = tableOf(
      sheetByName(released.parsed, '05 Responses'),
      ['session ref', 'position'],
    );
    expect(
      columnCells(releasedResponses, /question/).some(
        (value) => value === 'The guest wants a late checkout.',
      ),
    ).toBe(true);
  });

  test('preserves numeric zero and Boolean false while blanks stay blank', () => {
    const sessions = tableOf(sheetByName(unreleased.parsed, '03 Sessions'), [
      'session ref',
      'participant ref',
    ]);
    const zeroSession = findRow(
      sessions,
      (get) => get(/session ref/) === 'sref-act-1',
    );
    expect(numeric(cell(zeroSession, col(sessions, /final score/)))).toBe(0);

    const withheld = findRow(
      sessions,
      (get) => get(/session ref/) === 'sref-act-2',
    );
    expect(cell(withheld, col(sessions, /final score/))).toBe('');
    expect(cell(withheld, col(sessions, /cefr/))).toBe('');

    const negativeDuration = findRow(
      sessions,
      (get) => get(/session ref/) === 'sref-act-3',
    );
    expect(cell(negativeDuration, col(sessions, /duration/))).toBe('');

    const responses = tableOf(sheetByName(unreleased.parsed, '05 Responses'), [
      'session ref',
      'position',
    ]);
    const booleanRow = findRow(
      responses,
      (get) =>
        get(/session ref/) === 'sref-act-1' &&
        get(/position/) === '1' &&
        get(/submission/) === '1',
    );
    const booleanIndex = col(responses, /boolean/);
    expect(normalizeBoolean(cell(booleanRow, booleanIndex))).toBe(false);
    expect(cell(booleanRow, col(responses, /comprehension/))).toBe('correct');

    const audioRow = findRow(
      responses,
      (get) => get(/session ref/) === 'sref-act-1' && get(/position/) === '2',
    );
    expect(cell(audioRow, col(responses, /comprehension/))).toBe('');

    const insufficient = tableOf(
      sheetByName(unreleased.parsed, '06 Speech Metrics'),
      ['session ref', 'source type'],
    );
    const insufficientRow = findRow(
      insufficient,
      (get) =>
        get(/session ref/) === 'sref-conv-1' && get(/status/) !== 'valid',
    );
    expect(cell(insufficientRow, col(insufficient, /accuracy/))).toBe('');
    expect(cell(insufficientRow, col(insufficient, /pronunciation/))).toBe('');
  });

  test('keeps accepted audio separate from comprehension and marks placeholders', () => {
    const responses = tableOf(sheetByName(unreleased.parsed, '05 Responses'), [
      'session ref',
      'position',
    ]);
    const placeholders = responses.rows.filter(
      (row) =>
        cell(row, col(responses, /session ref/)) === 'sref-act-1' &&
        cell(row, col(responses, /submission/)) === '',
    );
    expect(placeholders.length).toBe(
      ACCEPTANCE_EXPECTED.catchPointBoolean.unansweredPlaceholders,
    );
    for (const row of placeholders) {
      expect(cell(row, col(responses, /comprehension/))).toBe('');
    }
  });

  test('uses stored selected vocab result, not best attempt', () => {
    const responses = tableOf(sheetByName(unreleased.parsed, '05 Responses'), [
      'session ref',
      'position',
    ]);
    const rows = responses.rows.filter(
      (row) =>
        cell(row, col(responses, /session ref/)) === 'sref-vocab-1' &&
        cell(row, col(responses, /position/)) === '3',
    );
    expect(rows.length).toBe(2);
    const selectedIndex = col(responses, /selected/);
    const scoreIndex = col(responses, /item score/);
    const selectedRow = rows.find(
      (row) => normalizeBoolean(cell(row, selectedIndex)) === true,
    );
    expect(selectedRow).toBeTruthy();
    expect(numeric(cell(selectedRow!, scoreIndex))).toBe(0);
    const finalStatusIndex = col(responses, /(final|item).*status/);
    expect(cell(selectedRow!, finalStatusIndex).toLowerCase()).toContain(
      'failed',
    );
  });
});

describe('student summary expected aggregates from independent fixture', () => {
  const { parsed } = render(
    buildBulkAcceptanceInput({ releaseStudentName: true }),
  );

  test('P1 conversation aggregates two released sessions', () => {
    const table = tableOf(sheetByName(parsed, '02 Student Summary'), [
      'participant ref',
      'activity',
    ]);
    const row = findRow(
      table,
      (get) =>
        get(/participant ref/) === 'pref-p1' &&
        isActivity(get(/activity/), 'conversation'),
    );
    const expected = ACCEPTANCE_EXPECTED.p1ConversationSummary;
    expect(numeric(cell(row, col(table, /scored.*(n|count)|score.*n/)))).toBe(
      expected.scoredN,
    );
    expect(numeric(cell(row, col(table, /\bmean\b/)))).toBe(expected.mean);
    expect(numeric(cell(row, col(table, /median/)))).toBe(expected.median);
    expect(numeric(cell(row, col(table, /\bmin\b/)))).toBe(expected.min);
    expect(numeric(cell(row, col(table, /\bmax\b/)))).toBe(expected.max);
    const sd = numeric(
      cell(row, col(table, /(sample )?sd|standard deviation/)),
    );
    expect(sd).toBeCloseTo(expected.sampleSd, 4);
    expect(
      numeric(cell(row, col(table, /total.*duration|duration.*total/))),
    ).toBe(expected.totalDurationSeconds);
    expect(
      numeric(
        cell(
          row,
          col(table, /(average|avg|mean).*duration|duration.*(average|avg)/),
        ),
      ),
    ).toBe(expected.averageDurationSeconds);
    const dates = row
      .map((value) => excelSerialToIsoDate(value ?? '') ?? value ?? '')
      .join(' ');
    expect(dates).toContain('2026-12-01');
    expect(dates).toContain('2026-12-09');
    expect(cell(row, col(table, /student name|^name$/))).toBe('Ayu Lestari');
  });

  test('mixed rubric/formula contexts blank score stats and mark Mixed (not pooled)', () => {
    const base = buildBulkAcceptanceInput({ releaseStudentName: true });
    const mixed = {
      ...base,
      dataset: {
        ...base.dataset,
        sessions: base.dataset.sessions.map((session) =>
          session.sessionRef === 'sref-conv-3'
            ? {
                ...session,
                rubricVersion: 3,
                formulaKey: 'conv-weighted-v2',
              }
            : session,
        ),
      },
    };
    const rendered = render(mixed);
    const table = tableOf(sheetByName(rendered.parsed, '02 Student Summary'), [
      'participant ref',
      'activity',
    ]);
    const row = findRow(
      table,
      (get) =>
        get(/participant ref/) === 'pref-p1' &&
        isActivity(get(/activity/), 'conversation'),
    );
    expect(numeric(cell(row, col(table, /^sessions$/)))).toBe(2);
    expect(numeric(cell(row, col(table, /scored.*(n|count)|score.*n/)))).toBe(
      2,
    );
    expect(cell(row, col(table, /score scale/))).toBe('Mixed (not pooled)');
    for (const pattern of [
      /\bmean\b/,
      /median/,
      /\bmin\b/,
      /\bmax\b/,
      /(sample )?sd|standard deviation/,
    ]) {
      expect(cell(row, col(table, pattern))).toBe('');
    }
    expect(
      numeric(cell(row, col(table, /total.*duration|duration.*total/))),
    ).toBe(500);
    expect(
      numeric(
        cell(
          row,
          col(table, /(average|avg|mean).*duration|duration.*(average|avg)/),
        ),
      ),
    ).toBe(250);
  });
});

describe('formula-like text is never rendered as a spreadsheet formula', () => {
  test('formula-like names, titles, feedback and questions stay inert text', () => {
    const { pkg, parsed } = render(buildReleasedFormulaRiskInput());
    expect(findFormulaAndHyperlinkCells(pkg, parsed)).toEqual([]);
    const paths = listPackagePaths(pkg);
    expect(paths.some((path) => path.includes('vbaProject'))).toBe(false);

    const allValues = parsed.sheets.flatMap((sheet) =>
      sheet.rows.flatMap((row) => row.map((value) => value ?? '')),
    );
    const strip = (value: string) => value.replace(/^'/, '');
    expect(allValues.some((value) => strip(value) === '=1+1')).toBe(true);
    expect(allValues.some((value) => strip(value) === '@SUM(A1:A2)')).toBe(
      true,
    );
    expect(allValues.some((value) => strip(value) === '@SUM(1,2)')).toBe(true);
    for (const sheet of parsed.sheets) {
      expect(sheet.rawXml).not.toContain('<f>');
      expect(sheet.rawXml).not.toContain('<hyperlink');
    }
  });
});

describe('detail workbooks reuse builders with consecutive numbering', () => {
  for (const activityType of [
    'conversation',
    'activity',
    'vocab_focus',
  ] as const) {
    test(`${activityType} detail writes contract sheets and original feedback`, () => {
      const { output, pkg, parsed } = render(
        buildDetailInput(activityType, {
          releaseStudentName: true,
          releaseQuestionText: true,
        }),
      );
      const expected = expectedLecturerXlsxSheetNames('detail', activityType);
      expect(output.sheetNames).toEqual(expected);
      expect(parsed.sheetNames).toEqual(expected);
      expect(findFormulaAndHyperlinkCells(pkg, parsed)).toEqual([]);

      const summary = sheetByName(parsed, '01 Session Summary');
      const vertical = summary.rows.flatMap((row) =>
        row.map((value) => excelSerialToIsoDate(value ?? '') ?? value ?? ''),
      );
      const joined = vertical.join(' | ');
      expect(joined).toContain(
        activityType === 'vocab_focus' ? 'Budi Santoso' : 'Ayu Lestari',
      );
      expect(joined).toContain(
        activityType === 'activity'
          ? '=HYPERLINK("http://evil.example","click")'
          : 'Front Office',
      );
      expect(joined).toContain(
        activityType === 'conversation'
          ? '2026-12-01'
          : activityType === 'activity'
            ? '2026-12-02'
            : '2026-12-03',
      );

      if (activityType === 'conversation') {
        expect(joined).toContain(
          'Clear greeting. "Good morning" delivered naturally.',
        );
        const dimensions = tableOf(sheetByName(parsed, '02 Dimensions'), [
          'criterion',
        ]);
        expect(dimensions.rows.length).toBe(3);
        const speech = tableOf(sheetByName(parsed, '03 Speech Metrics'), [
          'source type',
        ]);
        expect(speech.rows.length).toBe(3);
      } else if (activityType === 'activity') {
        expect(joined).toContain('Tidak ada jawaban benar pada soal objektif.');
        const dimensions = tableOf(sheetByName(parsed, '02 Dimensions'), [
          'criterion',
        ]);
        expect(dimensions.rows.length).toBe(1);
        const responses = tableOf(sheetByName(parsed, '03 Responses'), [
          'position',
        ]);
        expect(responses.rows.length).toBe(6);
        const speech = tableOf(sheetByName(parsed, '04 Speech Metrics'), [
          'source type',
        ]);
        expect(speech.rows.length).toBe(1);
      } else {
        expect(joined).toContain('All chosen words pronounced accurately.');
        const responses = tableOf(sheetByName(parsed, '02 Responses'), [
          'position',
        ]);
        expect(responses.rows.length).toBe(7);
        const speech = tableOf(sheetByName(parsed, '03 Speech Metrics'), [
          'source type',
        ]);
        expect(speech.rows.length).toBe(3);
      }
    });
  }
});

function normalizeBoolean(value: string): boolean | null {
  const lowered = value.trim().toLowerCase();
  if (lowered === 'true' || lowered === '1' || lowered === 'yes') return true;
  if (lowered === 'false' || lowered === '0' || lowered === 'no') return false;
  return null;
}
