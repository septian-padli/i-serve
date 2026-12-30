import { describe, expect, test } from 'bun:test';
import { unzipSync, strFromU8 } from 'fflate';
import { renderLecturerXlsxWorkbook } from '../../src/features/results/lecturer-xlsx-workbook';
import {
  buildLecturerXlsxFixtureBulkInput,
  buildLecturerXlsxFixtureDetailInput,
} from '../../src/features/results/lecturer-xlsx-fixtures';

interface ParsedCell {
  ref: string;
  s: number | null;
  t: string;
  value: string | number | boolean | null;
}

interface ParsedSheet {
  cells: Map<string, ParsedCell>;
  rows: Map<number, Map<string, ParsedCell>>;
  maxRow: number;
}

function decodeXml(value: string): string {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

function parseSheetXml(xml: string): ParsedSheet {
  const cells = new Map<string, ParsedCell>();
  const rows = new Map<number, Map<string, ParsedCell>>();
  let maxRow = 0;
  const cellPattern =
    /<c r="([A-Z]+)([0-9]+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
  let match: RegExpExecArray | null;
  while ((match = cellPattern.exec(xml)) !== null) {
    const col = match[1];
    const rowNumber = Number(match[2]);
    const ref = `${col}${rowNumber}`;
    const attrs = match[3];
    const body = match[4] ?? '';
    const styleMatch = / s="([0-9]+)"/.exec(attrs);
    const typeMatch = / t="([^"]+)"/.exec(attrs);
    const type = typeMatch ? typeMatch[1] : 'n';
    let value: string | number | boolean | null = null;
    if (type === 'inlineStr') {
      const textMatch = /<t[^>]*>([\s\S]*?)<\/t>/.exec(body);
      value = textMatch ? decodeXml(textMatch[1]) : '';
    } else if (type === 'b') {
      const valueMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
      value = valueMatch ? valueMatch[1] === '1' : null;
    } else {
      const valueMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
      if (valueMatch) {
        const parsed = Number(valueMatch[1]);
        value = Number.isFinite(parsed) ? parsed : valueMatch[1];
      }
    }
    const cell: ParsedCell = {
      ref,
      s: styleMatch ? Number(styleMatch[1]) : null,
      t: type,
      value,
    };
    cells.set(ref, cell);
    if (!rows.has(rowNumber)) rows.set(rowNumber, new Map());
    rows.get(rowNumber)!.set(col, cell);
    maxRow = Math.max(maxRow, rowNumber);
  }
  return { cells, rows, maxRow };
}

function unzipParts(bytes: Uint8Array): Map<string, string> {
  const files = unzipSync(bytes);
  const parts = new Map<string, string>();
  for (const [name, data] of Object.entries(files)) {
    parts.set(name, strFromU8(data));
  }
  return parts;
}

function sheetPart(parts: Map<string, string>, index: number): string {
  const xml = parts.get(`xl/worksheets/sheet${index}.xml`);
  if (!xml) throw new Error(`Missing sheet${index}.xml`);
  return xml;
}

function workbookSheetNames(parts: Map<string, string>): string[] {
  const workbook = parts.get('xl/workbook.xml');
  if (!workbook) throw new Error('Missing workbook.xml');
  const names: string[] = [];
  const pattern = /<sheet name="([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(workbook)) !== null) {
    names.push(decodeXml(match[1]));
  }
  return names;
}

function findHeaderRow(
  sheet: ParsedSheet,
  required: Record<string, string>,
): number {
  for (let row = 1; row <= sheet.maxRow; row += 1) {
    const rowCells = sheet.rows.get(row);
    if (!rowCells) continue;
    const matches = Object.entries(required).every(
      ([col, expected]) => rowCells.get(col)?.value === expected,
    );
    if (matches) return row;
  }
  throw new Error(`Header not found: ${JSON.stringify(required)}`);
}

function columnOf(
  sheet: ParsedSheet,
  headerRow: number,
  header: string,
): string {
  const rowCells = sheet.rows.get(headerRow);
  if (!rowCells) throw new Error(`Missing header row ${headerRow}`);
  for (const [col, cell] of rowCells) {
    if (cell.value === header) return col;
  }
  throw new Error(`Column not found: ${header}`);
}

function tableDataRows(sheet: ParsedSheet, headerRow: number): number[] {
  const rows: number[] = [];
  for (let row = headerRow + 1; row <= sheet.maxRow; row += 1) {
    const first = sheet.rows.get(row)?.get('A');
    if (!first || first.value === null || first.value === undefined) break;
    rows.push(row);
  }
  return rows;
}

function cellValue(
  sheet: ParsedSheet,
  row: number,
  col: string,
): string | number | boolean | null {
  return sheet.rows.get(row)?.get(col)?.value ?? null;
}

function rowMatching(
  sheet: ParsedSheet,
  headerRow: number,
  col: string,
  expected: string,
  extraCol?: string,
  extraExpected?: string,
): number {
  for (const row of tableDataRows(sheet, headerRow)) {
    if (
      cellValue(sheet, row, col) === expected &&
      (extraCol === undefined ||
        cellValue(sheet, row, extraCol) === extraExpected)
    ) {
      return row;
    }
  }
  throw new Error(`Data row not found for ${expected}`);
}

function renderFixtureBulk(
  overrides: Parameters<typeof buildLecturerXlsxFixtureBulkInput>[0] = {},
) {
  return renderLecturerXlsxWorkbook(
    buildLecturerXlsxFixtureBulkInput(overrides),
  );
}

describe('lecturer XLSX workbook renderer', () => {
  test('bulk renders six ordered sheets, safe formatting, frozen headers, filters and charts', () => {
    const output = renderFixtureBulk();
    expect(output.sheetNames).toEqual([
      '01 Overview',
      '02 Student Summary',
      '03 Sessions',
      '04 Dimensions',
      '05 Responses',
      '06 Speech Metrics',
    ]);
    const parts = unzipParts(output.bytes);
    expect(workbookSheetNames(parts)).toEqual(output.sheetNames);
    expect(parts.has('xl/styles.xml')).toBe(true);
    expect(parts.has('xl/charts/chart1.xml')).toBe(true);
    expect(parts.has('xl/charts/chart2.xml')).toBe(true);
    expect(parts.has('xl/drawings/drawing1.xml')).toBe(true);
    expect(parts.has('xl/drawings/_rels/drawing1.xml.rels')).toBe(true);
    expect(parts.has('xl/worksheets/_rels/sheet1.xml.rels')).toBe(true);

    for (const [name, xml] of parts) {
      expect(xml).not.toContain('<hyperlink');
      expect(xml).not.toContain('macroEnabled');
      expect(xml).not.toContain('vbaProject');
      expect(xml).not.toContain('externalLink');
      expect(name).not.toContain('..');
    }
    // Sheet XML must never contain formulas; chart formulas are c:f only.
    for (let index = 1; index <= 6; index += 1) {
      const sheetXml = sheetPart(parts, index);
      expect(sheetXml).not.toMatch(/<f>|<f /);
      expect(sheetXml).not.toContain('<mergeCell');
      const widthMatches = [
        ...sheetXml.matchAll(/<col [^>]*width="([0-9.]+)"/g),
      ];
      expect(widthMatches.length).toBeGreaterThan(0);
      for (const match of widthMatches) {
        const width = Number(match[1]);
        expect(width).toBeGreaterThanOrEqual(8);
        expect(width).toBeLessThanOrEqual(60);
      }
    }
    for (let index = 2; index <= 6; index += 1) {
      const sheetXml = sheetPart(parts, index);
      expect(sheetXml).toContain('<pane ySplit="1"');
      expect(sheetXml).toMatch(/<autoFilter ref="A1:[A-Z]+[0-9]+"\/>/);
    }
    expect(parts.get('xl/charts/chart1.xml')).toContain(
      'Mean score by activity',
    );
    expect(parts.get('xl/charts/chart1.xml')).toContain('<c:barChart>');
    expect(parts.get('xl/charts/chart1.xml')).toContain(
      '<c:f>&apos;01 Overview&apos;!$H$',
    );
    expect(parts.get('xl/charts/chart2.xml')).toContain('CEFR counts');
    expect(parts.get('_rels/.rels')).not.toContain('externalLink');
    expect(parts.get('[Content_Types].xml')).toContain(
      'application/vnd.openxmlformats-officedocument.drawingml.chart+xml',
    );
  });

  test('overview analytics match fixed expected outputs and cached chart series', () => {
    const output = renderFixtureBulk();
    const parts = unzipParts(output.bytes);
    const overview = parseSheetXml(sheetPart(parts, 1));

    const eligibleRow = findHeaderRow(overview, { A: 'Eligible sessions' });
    expect(cellValue(overview, eligibleRow, 'B')).toBe(8);
    const participantsRow = findHeaderRow(overview, {
      A: 'Unique participants',
    });
    expect(cellValue(overview, participantsRow, 'B')).toBe(3);
    const nameReleaseRow = findHeaderRow(overview, {
      A: 'Student name release',
    });
    expect(cellValue(overview, nameReleaseRow, 'B')).toBe('Released');
    const questionReleaseRow = findHeaderRow(overview, {
      A: 'Question text release',
    });
    expect(cellValue(overview, questionReleaseRow, 'B')).toBe('Released');
    const timeZoneRow = findHeaderRow(overview, { A: 'Time zone' });
    expect(cellValue(overview, timeZoneRow, 'B')).toBe(
      'Asia/Jakarta (UTC+07:00)',
    );
    const exportTimeCell = overview.rows
      .get(findHeaderRow(overview, { A: 'Exported at (Asia/Jakarta)' }))
      ?.get('B');
    expect(exportTimeCell?.t).toBe('n');
    expect(exportTimeCell?.s).toBe(19);
    expect(typeof exportTimeCell?.value).toBe('number');

    const filtersHeader = findHeaderRow(overview, {
      A: 'Filter',
      B: 'Applied value',
    });
    expect(tableDataRows(overview, filtersHeader)).toHaveLength(9);
    expect(cellValue(overview, filtersHeader + 8, 'B')).toBe('Not applied');

    const activityHeader = findHeaderRow(overview, {
      A: 'Activity',
      B: 'Sessions',
    });
    expect(tableDataRows(overview, activityHeader)).toHaveLength(3);
    const activityCol = columnOf(overview, activityHeader, 'Activity');
    const interactionFinishedCol = columnOf(
      overview,
      activityHeader,
      'Interaction: finished',
    );
    const interactionCancelledCol = columnOf(
      overview,
      activityHeader,
      'Interaction: cancelled',
    );
    const assessmentCompletedCol = columnOf(
      overview,
      activityHeader,
      'Assessment: completed',
    );
    const assessmentWithheldCol = columnOf(
      overview,
      activityHeader,
      'Assessment: withheld',
    );
    const assessmentNotRecordedCol = columnOf(
      overview,
      activityHeader,
      'Assessment: not recorded',
    );
    const averageDurationCol = columnOf(
      overview,
      activityHeader,
      'Average duration (s)',
    );
    const conversationRow = rowMatching(
      overview,
      activityHeader,
      activityCol,
      'Meet the Guest',
    );
    expect(cellValue(overview, conversationRow, 'B')).toBe(3);
    expect(cellValue(overview, conversationRow, 'C')).toBe(3);
    expect(cellValue(overview, conversationRow, interactionFinishedCol)).toBe(
      3,
    );
    expect(cellValue(overview, conversationRow, interactionCancelledCol)).toBe(
      0,
    );
    expect(cellValue(overview, conversationRow, assessmentCompletedCol)).toBe(
      2,
    );
    expect(cellValue(overview, conversationRow, assessmentWithheldCol)).toBe(1);
    expect(cellValue(overview, conversationRow, assessmentNotRecordedCol)).toBe(
      0,
    );
    expect(cellValue(overview, conversationRow, averageDurationCol)).toBe(370);

    const catchRow = rowMatching(
      overview,
      activityHeader,
      activityCol,
      'Catch the Point',
    );
    expect(cellValue(overview, catchRow, 'B')).toBe(3);
    expect(cellValue(overview, catchRow, interactionFinishedCol)).toBe(2);
    expect(cellValue(overview, catchRow, interactionCancelledCol)).toBe(1);
    expect(cellValue(overview, catchRow, assessmentCompletedCol)).toBe(2);
    expect(cellValue(overview, catchRow, assessmentNotRecordedCol)).toBe(1);
    expect(cellValue(overview, catchRow, averageDurationCol)).toBe(570);

    const vocabRow = rowMatching(
      overview,
      activityHeader,
      activityCol,
      'Language Boost',
    );
    expect(cellValue(overview, vocabRow, 'B')).toBe(2);
    expect(cellValue(overview, vocabRow, 'C')).toBe(2);
    expect(cellValue(overview, vocabRow, assessmentCompletedCol)).toBe(2);
    expect(cellValue(overview, vocabRow, averageDurationCol)).toBe(210);

    const scoreHeader = findHeaderRow(overview, {
      A: 'Activity',
      B: 'Rubric key',
    });
    const scoreRows = tableDataRows(overview, scoreHeader);
    expect(scoreRows).toHaveLength(3);
    const scoreMeanCol = columnOf(overview, scoreHeader, 'Mean');
    const scoreMedianCol = columnOf(overview, scoreHeader, 'Median');
    const scoreMinCol = columnOf(overview, scoreHeader, 'Min');
    const scoreMaxCol = columnOf(overview, scoreHeader, 'Max');
    const scoreSdCol = columnOf(overview, scoreHeader, 'Sample SD');
    const scoreScaleCol = columnOf(overview, scoreHeader, 'Score scale');
    expect(
      scoreRows.map((row) => cellValue(overview, row, scoreMeanCol)),
    ).toEqual([77.25, 74, 82.5]);
    expect(
      scoreRows.map((row) => cellValue(overview, row, scoreMedianCol)),
    ).toEqual([77.25, 74, 82.5]);
    expect(
      scoreRows.map((row) => cellValue(overview, row, scoreMinCol)),
    ).toEqual([72, 68, 75]);
    expect(
      scoreRows.map((row) => cellValue(overview, row, scoreMaxCol)),
    ).toEqual([82.5, 80, 90]);
    expect(
      scoreRows.map((row) => cellValue(overview, row, scoreSdCol)),
    ).toEqual([7.424621, 8.485281, 10.606602]);
    expect(
      scoreRows.map((row) => cellValue(overview, row, scoreScaleCol)),
    ).toEqual(['0–100', '0–100', 'Not recorded']);

    const cefrHeader = findHeaderRow(overview, { A: 'CEFR level' });
    expect(tableDataRows(overview, cefrHeader)).toHaveLength(7);
    const b1Row = rowMatching(overview, cefrHeader, 'A', 'B1');
    expect(cellValue(overview, b1Row, 'B')).toBe(1);
    expect(cellValue(overview, b1Row, 'C')).toBe(2);
    expect(cellValue(overview, b1Row, 'D')).toBe(0);
    expect(cellValue(overview, b1Row, 'E')).toBe(3);
    const totalRow = rowMatching(overview, cefrHeader, 'A', 'Total');
    expect(cellValue(overview, totalRow, 'B')).toBe(2);
    expect(cellValue(overview, totalRow, 'C')).toBe(2);
    expect(cellValue(overview, totalRow, 'D')).toBe(0);
    expect(cellValue(overview, totalRow, 'E')).toBe(4);

    const dimensionHeader = findHeaderRow(overview, {
      A: 'Activity',
      B: 'Criterion key',
    });
    const dimensionRows = tableDataRows(overview, dimensionHeader);
    expect(dimensionRows).toHaveLength(5);
    const dimensionKeyCol = columnOf(
      overview,
      dimensionHeader,
      'Criterion key',
    );
    const dimensionNCol = columnOf(overview, dimensionHeader, 'Rated N');
    const dimensionMeanCol = columnOf(overview, dimensionHeader, 'Mean rating');
    const pronunciationRow = rowMatching(
      overview,
      dimensionHeader,
      dimensionKeyCol,
      'pronunciation',
    );
    expect(cellValue(overview, pronunciationRow, dimensionNCol)).toBe(2);
    expect(cellValue(overview, pronunciationRow, dimensionMeanCol)).toBe(4.5);
    expect(
      cellValue(
        overview,
        rowMatching(overview, dimensionHeader, dimensionKeyCol, 'vocabulary'),
        dimensionMeanCol,
      ),
    ).toBe(3.5);
    expect(
      cellValue(
        overview,
        rowMatching(overview, dimensionHeader, dimensionKeyCol, 'interaction'),
        dimensionNCol,
      ),
    ).toBe(1);

    const comprehensionHeader = findHeaderRow(overview, {
      A: 'Activity',
      B: 'Accepted Boolean correct',
    });
    expect(tableDataRows(overview, comprehensionHeader)).toHaveLength(1);
    const comprehensionRow = comprehensionHeader + 1;
    expect(cellValue(overview, comprehensionRow, 'B')).toBe(4);
    expect(cellValue(overview, comprehensionRow, 'C')).toBe(3);
    expect(cellValue(overview, comprehensionRow, 'D')).toBe(7);
    expect(cellValue(overview, comprehensionRow, 'E')).toBe(0.571429);

    const vocabHeader = findHeaderRow(overview, {
      A: 'Activity',
      B: 'Graded items N',
    });
    expect(tableDataRows(overview, vocabHeader)).toHaveLength(1);
    const vocabDataRow = vocabHeader + 1;
    const vocabCols = Object.fromEntries(
      [
        'Graded items N',
        'Passed items N',
        'Not passed items N',
        'Item pass rate',
        'First-attempt N',
        'First-attempt passed N',
        'First-attempt pass rate',
        'Attempted items N',
        'Academic attempts',
        'Average academic attempts',
      ].map((header) => [header, columnOf(overview, vocabHeader, header)]),
    );
    expect(cellValue(overview, vocabDataRow, vocabCols['Graded items N'])).toBe(
      5,
    );
    expect(cellValue(overview, vocabDataRow, vocabCols['Passed items N'])).toBe(
      3,
    );
    expect(
      cellValue(overview, vocabDataRow, vocabCols['Not passed items N']),
    ).toBe(2);
    expect(cellValue(overview, vocabDataRow, vocabCols['Item pass rate'])).toBe(
      0.6,
    );
    expect(
      cellValue(overview, vocabDataRow, vocabCols['First-attempt pass rate']),
    ).toBe(0.4);
    expect(
      cellValue(overview, vocabDataRow, vocabCols['Average academic attempts']),
    ).toBe(1.4);

    const definitionsHeader = findHeaderRow(overview, {
      A: 'Metric',
      B: 'Definition',
    });
    expect(tableDataRows(overview, definitionsHeader).length).toBeGreaterThan(
      10,
    );

    const chart1 = parts.get('xl/charts/chart1.xml') ?? '';
    expect(chart1).toContain('Mean score by activity');
    expect(chart1).toContain('<c:ptCount val="3"/>');
    expect(chart1).toContain('<c:v>77.25</c:v>');
    expect(chart1).toContain('<c:v>74</c:v>');
    expect(chart1).toContain('<c:v>82.5</c:v>');
    expect(chart1).toContain('<c:v>Meet the Guest</c:v>');
    expect(chart1).toContain('&apos;01 Overview&apos;!$A$');
    expect(chart1).toContain('&apos;01 Overview&apos;!$H$');
    const chart2 = parts.get('xl/charts/chart2.xml') ?? '';
    expect(chart2).toContain('CEFR counts');
    expect(chart2).toContain('<c:ptCount val="6"/>');
    expect(chart2).toContain('<c:v>3</c:v>');
    expect(chart2).toContain('<c:v>A1</c:v>');
  });

  test('student summary matches fixed expected values and blanks', () => {
    const output = renderFixtureBulk();
    const parts = unzipParts(output.bytes);
    const sheet = parseSheetXml(sheetPart(parts, 2));
    const header = findHeaderRow(sheet, {
      A: 'Participant Ref',
      B: 'Student name',
      C: 'Activity',
    });
    const rows = tableDataRows(sheet, header);
    expect(rows).toHaveLength(8);
    const col = (name: string) => columnOf(sheet, header, name);
    const p1Conversation = rowMatching(
      sheet,
      header,
      'A',
      'prt_4f1c9a7b2e8d6c0a5b3f9e71',
      'C',
      'Meet the Guest',
    );
    expect(cellValue(sheet, p1Conversation, 'B')).toBe('Ayu Lestari');
    expect(cellValue(sheet, p1Conversation, col('Sessions'))).toBe(1);
    expect(cellValue(sheet, p1Conversation, col('Scored N'))).toBe(1);
    expect(cellValue(sheet, p1Conversation, col('Mean'))).toBe(82.5);
    expect(cellValue(sheet, p1Conversation, col('Median'))).toBe(82.5);
    expect(cellValue(sheet, p1Conversation, col('Sample SD'))).toBeNull();
    expect(cellValue(sheet, p1Conversation, col('Total duration (s)'))).toBe(
      420,
    );
    expect(cellValue(sheet, p1Conversation, col('Average duration (s)'))).toBe(
      420,
    );
    expect(cellValue(sheet, p1Conversation, col('Duration N'))).toBe(1);
    expect(cellValue(sheet, p1Conversation, col('Boolean correct'))).toBeNull();
    expect(
      cellValue(sheet, p1Conversation, col('Pronunciation measurements')),
    ).toBe(2);
    expect(cellValue(sheet, p1Conversation, col('Pronunciation valid'))).toBe(
      1,
    );
    expect(
      cellValue(sheet, p1Conversation, col('Pronunciation insufficient')),
    ).toBe(1);
    expect(
      cellValue(sheet, p1Conversation, col('Pronunciation technical failed')),
    ).toBe(0);
    expect(cellValue(sheet, p1Conversation, col('Item pass rate'))).toBeNull();

    const p1Vocab = rowMatching(
      sheet,
      header,
      'A',
      'prt_4f1c9a7b2e8d6c0a5b3f9e71',
      'C',
      'Language Boost',
    );
    expect(cellValue(sheet, p1Vocab, col('Score scale'))).toBe('Not recorded');
    expect(cellValue(sheet, p1Vocab, col('Mean'))).toBe(90);
    expect(cellValue(sheet, p1Vocab, col('Graded items N'))).toBe(3);
    expect(cellValue(sheet, p1Vocab, col('Passed items N'))).toBe(2);
    expect(cellValue(sheet, p1Vocab, col('Item pass rate'))).toBe(0.666667);
    expect(cellValue(sheet, p1Vocab, col('Attempted items N'))).toBe(3);
    expect(cellValue(sheet, p1Vocab, col('Average academic attempts'))).toBe(
      1.666667,
    );
    expect(cellValue(sheet, p1Vocab, col('Pronunciation measurements'))).toBe(
      6,
    );
    expect(cellValue(sheet, p1Vocab, col('Pronunciation valid'))).toBe(5);
    expect(
      cellValue(sheet, p1Vocab, col('Pronunciation technical failed')),
    ).toBe(1);

    const p2Activity = rowMatching(
      sheet,
      header,
      'A',
      'prt_7a2d8e4b1c9f3a6d0e5b2c84',
      'C',
      'Catch the Point',
    );
    expect(cellValue(sheet, p2Activity, col('Boolean correct'))).toBe(2);
    expect(cellValue(sheet, p2Activity, col('Boolean incorrect'))).toBe(2);
    expect(cellValue(sheet, p2Activity, col('Boolean N'))).toBe(4);
    expect(cellValue(sheet, p2Activity, col('Comprehension accuracy'))).toBe(
      0.5,
    );
    expect(
      cellValue(sheet, p2Activity, col('Pronunciation measurements')),
    ).toBe(2);

    const p3Activity = rowMatching(
      sheet,
      header,
      'A',
      'prt_9c3e1f6a4b7d2e8c5a0f3b92',
      'C',
      'Catch the Point',
    );
    expect(cellValue(sheet, p3Activity, col('Sessions'))).toBe(1);
    expect(cellValue(sheet, p3Activity, col('Interaction: cancelled'))).toBe(1);
    expect(cellValue(sheet, p3Activity, col('Assessment: not recorded'))).toBe(
      1,
    );
    expect(cellValue(sheet, p3Activity, col('Scored N'))).toBe(0);
    expect(cellValue(sheet, p3Activity, col('Score scale'))).toBeNull();
    expect(cellValue(sheet, p3Activity, col('Mean'))).toBeNull();
    expect(cellValue(sheet, p3Activity, col('Duration N'))).toBe(0);
    expect(cellValue(sheet, p3Activity, col('Boolean N'))).toBe(0);
    expect(
      cellValue(sheet, p3Activity, col('Comprehension accuracy')),
    ).toBeNull();
    expect(
      cellValue(sheet, p3Activity, col('Pronunciation measurements')),
    ).toBe(0);
    // Dates are numeric Excel date cells, not text.
    const firstDateCell = sheet.rows
      .get(p3Activity)
      ?.get(col('First activity date (Asia/Jakarta)'));
    expect(firstDateCell?.t).toBe('n');
    expect(firstDateCell?.s).toBe(11);
    expect(typeof firstDateCell?.value).toBe('number');
  });

  test('sessions, dimensions, responses and speech sheets preserve grain and blanks', () => {
    const output = renderFixtureBulk();
    const parts = unzipParts(output.bytes);
    const sessionsSheet = parseSheetXml(sheetPart(parts, 3));
    expect(sessionsSheet.rows.get(1)?.get('I')?.value).toBe(
      'Created at (Asia/Jakarta)',
    );
    const sessionsHeader = 1;
    const sessionsRows = tableDataRows(sessionsSheet, sessionsHeader);
    expect(sessionsRows).toHaveLength(8);
    const sessionCol = (name: string) =>
      columnOf(sessionsSheet, sessionsHeader, name);
    const s4 = rowMatching(
      sessionsSheet,
      sessionsHeader,
      sessionCol('Session Ref'),
      'rec_4d5e6f708192a3b4c5d6e7f8',
    );
    expect(cellValue(sessionsSheet, s4, sessionCol('Interaction status'))).toBe(
      'finished',
    );
    expect(cellValue(sessionsSheet, s4, sessionCol('Question count'))).toBe(5);
    expect(cellValue(sessionsSheet, s4, sessionCol('Accepted count'))).toBe(4);
    expect(cellValue(sessionsSheet, s4, sessionCol('Boolean correct'))).toBe(2);
    expect(cellValue(sessionsSheet, s4, sessionCol('Boolean incorrect'))).toBe(
      1,
    );
    expect(
      cellValue(sessionsSheet, s4, sessionCol('Academic attempts')),
    ).toBeNull();
    expect(cellValue(sessionsSheet, s4, sessionCol('Final score'))).toBe(80);
    expect(cellValue(sessionsSheet, s4, sessionCol('Estimated CEFR'))).toBe(
      'B1',
    );
    expect(cellValue(sessionsSheet, s4, sessionCol('Overall feedback'))).toBe(
      'Caught four of five points; support the last answer with the menu detail.',
    );

    const s6 = rowMatching(
      sessionsSheet,
      sessionsHeader,
      sessionCol('Session Ref'),
      'rec_60708192a3b4c5d6e7f8091a',
    );
    expect(cellValue(sessionsSheet, s6, sessionCol('Interaction status'))).toBe(
      'cancelled',
    );
    expect(
      cellValue(sessionsSheet, s6, sessionCol('Assessment status')),
    ).toBeNull();
    expect(cellValue(sessionsSheet, s6, sessionCol('Final score'))).toBeNull();

    const s7 = rowMatching(
      sessionsSheet,
      sessionsHeader,
      sessionCol('Session Ref'),
      'rec_718293a4b5c6d7e8f90a1b2c',
    );
    expect(
      cellValue(sessionsSheet, s7, sessionCol('Item status: passed')),
    ).toBe(2);
    expect(
      cellValue(sessionsSheet, s7, sessionCol('Item status: exhausted')),
    ).toBe(1);
    expect(
      cellValue(sessionsSheet, s7, sessionCol('Item status: skipped')),
    ).toBe(1);
    expect(cellValue(sessionsSheet, s7, sessionCol('Academic attempts'))).toBe(
      5,
    );
    expect(
      cellValue(sessionsSheet, s7, sessionCol('Boolean correct')),
    ).toBeNull();
    expect(cellValue(sessionsSheet, s7, sessionCol('Vocab item count'))).toBe(
      4,
    );
    const s7Cefr = sessionsSheet.rows
      .get(s7)
      ?.get(sessionCol('Estimated CEFR'));
    expect(s7Cefr?.value).toBeNull();

    const dimensionsSheet = parseSheetXml(sheetPart(parts, 4));
    const dimensionHeader = 1;
    const dimensionRows = tableDataRows(dimensionsSheet, dimensionHeader);
    expect(dimensionRows).toHaveLength(11);
    const dimCol = (name: string) =>
      columnOf(dimensionsSheet, dimensionHeader, name);
    const activities = new Set(
      dimensionRows.map((row) =>
        cellValue(dimensionsSheet, row, dimCol('Activity')),
      ),
    );
    expect(activities.has('Meet the Guest')).toBe(true);
    expect(activities.has('Catch the Point')).toBe(true);
    expect(activities.has('Language Boost')).toBe(false);
    const neRow = dimensionRows.find(
      (row) =>
        cellValue(dimensionsSheet, row, dimCol('Evidence status')) === 'ne',
    );
    expect(neRow).toBeDefined();
    expect(cellValue(dimensionsSheet, neRow!, dimCol('Rating'))).toBeNull();
    expect(
      cellValue(dimensionsSheet, neRow!, dimCol('Weighted score')),
    ).toBeNull();
    expect(
      cellValue(dimensionsSheet, neRow!, dimCol('Dimension feedback')),
    ).toBe('Insufficient evidence in this segment.');

    const responsesSheet = parseSheetXml(sheetPart(parts, 5));
    const responsesHeader = 1;
    const responseRows = tableDataRows(responsesSheet, responsesHeader);
    expect(responseRows).toHaveLength(21);
    const respCol = (name: string) =>
      columnOf(responsesSheet, responsesHeader, name);
    const placeholderRows = responseRows.filter(
      (row) =>
        cellValue(responsesSheet, row, respCol('Submission number')) === null,
    );
    expect(placeholderRows).toHaveLength(2);
    expect(
      placeholderRows.map((row) =>
        cellValue(responsesSheet, row, respCol('Reference text')),
      ),
    ).toContain('complaint');
    const acceptedAudioRows = responseRows.filter(
      (row) =>
        cellValue(responsesSheet, row, respCol('Item type')) ===
          'short_answer' &&
        cellValue(responsesSheet, row, respCol('Response status')) ===
          'accepted',
    );
    expect(acceptedAudioRows.length).toBeGreaterThan(0);
    for (const row of acceptedAudioRows) {
      expect(
        cellValue(responsesSheet, row, respCol('Comprehension result')),
      ).toBeNull();
      expect(
        cellValue(responsesSheet, row, respCol('Boolean choice')),
      ).toBeNull();
    }
    const falseBooleanRows = responseRows.filter((row) => {
      const cell = responsesSheet.rows.get(row)?.get(respCol('Boolean choice'));
      return cell?.t === 'b' && cell.value === false;
    });
    expect(falseBooleanRows.length).toBeGreaterThan(0);
    const incorrectRow = rowMatching(
      responsesSheet,
      responsesHeader,
      respCol('Session Ref'),
      'rec_5e6f708192a3b4c5d6e7f809',
      respCol('Comprehension result'),
      'incorrect',
    );
    expect(
      cellValue(responsesSheet, incorrectRow, respCol('Boolean choice')),
    ).toBe(false);
    const techRows = responseRows.filter(
      (row) =>
        cellValue(responsesSheet, row, respCol('Response status')) ===
        'technical_failed',
    );
    expect(techRows.length).toBeGreaterThan(0);
    for (const row of techRows) {
      expect(
        cellValue(responsesSheet, row, respCol('Academic attempt number')),
      ).toBeNull();
    }
    const catchAccepted = responseRows.filter(
      (row) =>
        cellValue(responsesSheet, row, respCol('Response type')) ===
          'catch_the_point' &&
        cellValue(responsesSheet, row, respCol('Response status')) ===
          'accepted',
    );
    for (const row of catchAccepted) {
      expect(
        cellValue(responsesSheet, row, respCol('Item final status')),
      ).toBeNull();
    }
    const vocabRows = responseRows.filter(
      (row) =>
        cellValue(responsesSheet, row, respCol('Response type')) ===
        'language_boost',
    );
    expect(vocabRows).toHaveLength(10);
    for (const row of vocabRows) {
      expect(
        cellValue(responsesSheet, row, respCol('Question text')),
      ).toBeNull();
    }

    const speechSheet = parseSheetXml(sheetPart(parts, 6));
    const speechHeader = 1;
    const speechRows = tableDataRows(speechSheet, speechHeader);
    expect(speechRows).toHaveLength(17);
    const speechCol = (name: string) =>
      columnOf(speechSheet, speechHeader, name);
    const technicalSpeech = speechRows.filter(
      (row) =>
        cellValue(speechSheet, row, speechCol('Measurement status')) ===
        'technical_failed',
    );
    expect(technicalSpeech.length).toBeGreaterThan(0);
    for (const row of technicalSpeech) {
      expect(cellValue(speechSheet, row, speechCol('Accuracy'))).toBeNull();
      expect(
        cellValue(speechSheet, row, speechCol('Provider pronunciation score')),
      ).toBeNull();
    }
    const firstSpeech = speechRows[0];
    expect(cellValue(speechSheet, firstSpeech, speechCol('Accuracy'))).toBe(
      88.5,
    );
    expect(
      cellValue(
        speechSheet,
        firstSpeech,
        speechCol('Provider pronunciation score'),
      ),
    ).toBe(86);
  });

  test('release permissions hide names and question text even if raw values exist', () => {
    const output = renderFixtureBulk({
      release: { studentName: false, questionText: false },
    });
    const parts = unzipParts(output.bytes);
    const allXml = [...parts.values()].join('\n');
    expect(allXml).not.toContain('Ayu Lestari');
    expect(allXml).not.toContain('Budi Santoso');
    expect(allXml).not.toContain('The guest would like a table for two.');
    expect(allXml).not.toContain('What side dish does the guest choose?');

    const sessionsSheet = parseSheetXml(sheetPart(parts, 3));
    const nameCol = columnOf(sessionsSheet, 1, 'Student name');
    for (const row of tableDataRows(sessionsSheet, 1)) {
      expect(cellValue(sessionsSheet, row, nameCol)).toBeNull();
    }
    const responsesSheet = parseSheetXml(sheetPart(parts, 5));
    const questionCol = columnOf(responsesSheet, 1, 'Question text');
    for (const row of tableDataRows(responsesSheet, 1)) {
      expect(cellValue(responsesSheet, row, questionCol)).toBeNull();
    }
    const overview = parseSheetXml(sheetPart(parts, 1));
    const nameReleaseRow = findHeaderRow(overview, {
      A: 'Student name release',
    });
    expect(cellValue(overview, nameReleaseRow, 'B')).toBe('Withheld');
    const questionReleaseRow = findHeaderRow(overview, {
      A: 'Question text release',
    });
    expect(cellValue(overview, questionReleaseRow, 'B')).toBe('Withheld');
  });

  test('timezone context changes date cells and headings', () => {
    const jakarta = renderFixtureBulk({ timeZone: 'Asia/Jakarta' });
    const jayapura = renderFixtureBulk({ timeZone: 'Asia/Jayapura' });
    const jakartaSheet = parseSheetXml(sheetPart(unzipParts(jakarta.bytes), 3));
    const jayapuraSheet = parseSheetXml(
      sheetPart(unzipParts(jayapura.bytes), 3),
    );
    expect(jakartaSheet.rows.get(1)?.get('I')?.value).toBe(
      'Created at (Asia/Jakarta)',
    );
    expect(jayapuraSheet.rows.get(1)?.get('I')?.value).toBe(
      'Created at (Asia/Jayapura)',
    );
    const createdCol = columnOf(jakartaSheet, 1, 'Created at (Asia/Jakarta)');
    const createdJayapuraCol = columnOf(
      jayapuraSheet,
      1,
      'Created at (Asia/Jayapura)',
    );
    const jakartaValue = cellValue(jakartaSheet, 2, createdCol);
    const jayapuraValue = cellValue(jayapuraSheet, 2, createdJayapuraCol);
    expect(typeof jakartaValue).toBe('number');
    expect(typeof jayapuraValue).toBe('number');
    const difference = (jayapuraValue as number) - (jakartaValue as number);
    expect(difference).toBeCloseTo(2 / 24, 8);
    const overview = parseSheetXml(sheetPart(unzipParts(jayapura.bytes), 1));
    const timeZoneRow = findHeaderRow(overview, { A: 'Time zone' });
    expect(cellValue(overview, timeZoneRow, 'B')).toBe(
      'Asia/Jayapura (UTC+09:00)',
    );
  });

  test('detail workbooks follow activity-specific sheet names and reuse builders', () => {
    const conversation = renderLecturerXlsxWorkbook(
      buildLecturerXlsxFixtureDetailInput('conversation'),
    );
    expect(conversation.sheetNames).toEqual([
      '01 Session Summary',
      '02 Dimensions',
      '03 Speech Metrics',
    ]);
    const conversationParts = unzipParts(conversation.bytes);
    const conversationSummary = parseSheetXml(sheetPart(conversationParts, 1));
    const conversationRows = (label: string) =>
      findHeaderRow(conversationSummary, { A: label });
    expect(
      cellValue(conversationSummary, conversationRows('Final score'), 'B'),
    ).toBe(82.5);
    expect(
      cellValue(conversationSummary, conversationRows('Weighted mean'), 'B'),
    ).toBe(82.5);
    expect(
      cellValue(conversationSummary, conversationRows('Estimated CEFR'), 'B'),
    ).toBe('B2');
    expect(
      cellValue(conversationSummary, conversationRows('Duration (s)'), 'B'),
    ).toBe(420);
    expect(
      cellValue(conversationSummary, conversationRows('Overall feedback'), 'B'),
    ).toBe(
      'Clear greeting and confident order taking. Watch article use (“the menu”).',
    );
    expect(
      cellValue(
        conversationSummary,
        conversationRows('Stored dimension criteria'),
        'B',
      ),
    ).toBe(3);
    expect(
      cellValue(
        conversationSummary,
        conversationRows('Speech measurements'),
        'B',
      ),
    ).toBe(2);
    expect(
      cellValue(
        conversationSummary,
        conversationRows('Speech measurements: insufficient'),
        'B',
      ),
    ).toBe(1);
    expect(
      cellValue(conversationSummary, conversationRows('Overall feedback'), 'B'),
    ).toContain('“the menu”');
    expect(
      tableDataRows(parseSheetXml(sheetPart(conversationParts, 2)), 1),
    ).toHaveLength(3);
    expect(
      tableDataRows(parseSheetXml(sheetPart(conversationParts, 3)), 1),
    ).toHaveLength(2);
    // Conversation detail has no Responses sheet.
    expect(conversationParts.has('xl/worksheets/sheet4.xml')).toBe(false);
    expect(sheetPart(conversationParts, 1)).toContain('orientation="portrait"');

    const activity = renderLecturerXlsxWorkbook(
      buildLecturerXlsxFixtureDetailInput('activity'),
    );
    expect(activity.sheetNames).toEqual([
      '01 Session Summary',
      '02 Dimensions',
      '03 Responses',
      '04 Speech Metrics',
    ]);
    const activityParts = unzipParts(activity.bytes);
    const activitySummary = parseSheetXml(sheetPart(activityParts, 1));
    const activityValue = (label: string) =>
      cellValue(
        activitySummary,
        findHeaderRow(activitySummary, { A: label }),
        'B',
      );
    expect(activityValue('Question count')).toBe(5);
    expect(activityValue('Accepted count')).toBe(4);
    expect(activityValue('Accepted Boolean correct')).toBe(2);
    expect(activityValue('Accepted Boolean incorrect')).toBe(1);
    expect(activityValue('Comprehension N')).toBe(3);
    expect(activityValue('Comprehension accuracy')).toBe(0.666667);
    expect(activityValue('Stored dimension criteria')).toBe(2);
    expect(activityValue('Speech measurements')).toBe(3);
    expect(
      tableDataRows(parseSheetXml(sheetPart(activityParts, 2)), 1),
    ).toHaveLength(2);
    expect(
      tableDataRows(parseSheetXml(sheetPart(activityParts, 3)), 1),
    ).toHaveLength(6);
    expect(
      tableDataRows(parseSheetXml(sheetPart(activityParts, 4)), 1),
    ).toHaveLength(3);

    const vocab = renderLecturerXlsxWorkbook(
      buildLecturerXlsxFixtureDetailInput('vocab_focus'),
    );
    expect(vocab.sheetNames).toEqual([
      '01 Session Summary',
      '02 Responses',
      '03 Speech Metrics',
    ]);
    const vocabParts = unzipParts(vocab.bytes);
    const vocabSummary = parseSheetXml(sheetPart(vocabParts, 1));
    const vocabValue = (label: string) =>
      cellValue(vocabSummary, findHeaderRow(vocabSummary, { A: label }), 'B');
    expect(vocabValue('Final score')).toBe(90);
    expect(vocabValue('Vocabulary item count')).toBe(4);
    expect(vocabValue('Item status: passed')).toBe(2);
    expect(vocabValue('Item status: exhausted')).toBe(1);
    expect(vocabValue('Item status: skipped')).toBe(1);
    expect(vocabValue('Graded items N')).toBe(3);
    expect(vocabValue('Passed items N')).toBe(2);
    expect(vocabValue('Item pass rate')).toBe(0.666667);
    expect(vocabValue('First-attempt N')).toBe(3);
    expect(vocabValue('First-attempt passed N')).toBe(1);
    expect(vocabValue('First-attempt pass rate')).toBe(0.333333);
    expect(vocabValue('Attempted items N')).toBe(3);
    expect(vocabValue('Academic attempts')).toBe(5);
    expect(vocabValue('Average academic attempts')).toBe(1.666667);
    expect(vocabValue('Speech measurements')).toBe(6);
    expect(
      tableDataRows(parseSheetXml(sheetPart(vocabParts, 2)), 1),
    ).toHaveLength(7);
    expect(
      tableDataRows(parseSheetXml(sheetPart(vocabParts, 3)), 1),
    ).toHaveLength(6);
  });

  test('detail summary hides name and question text when not released', () => {
    const detail = renderLecturerXlsxWorkbook(
      buildLecturerXlsxFixtureDetailInput('activity', {
        release: { studentName: false, questionText: false },
      }),
    );
    const parts = unzipParts(detail.bytes);
    const allXml = [...parts.values()].join('\n');
    expect(allXml).not.toContain('Ayu Lestari');
    expect(allXml).not.toContain('The guest would like a table for two.');
    const summary = parseSheetXml(sheetPart(parts, 1));
    expect(
      cellValue(summary, findHeaderRow(summary, { A: 'Student name' }), 'B'),
    ).toBeNull();
    const responses = parseSheetXml(sheetPart(parts, 3));
    const questionCol = columnOf(responses, 1, 'Question text');
    for (const row of tableDataRows(responses, 1)) {
      expect(cellValue(responses, row, questionCol)).toBeNull();
    }
  });

  test('untrusted strings stay literal inline text, XML-safe, unicode-safe, and no formulas are emitted', () => {
    const input = buildLecturerXlsxFixtureBulkInput();
    const dangerous =
      '=1+1 & <tag attr="x"> "quoted" \'apostrophe\' café 😀 \u0001\u0007';
    input.dataset.sessions[0].feedback = dangerous;
    input.dataset.dimensions[0].feedback = dangerous;
    input.dataset.responses[0].feedback = dangerous;
    input.dataset.speechMetrics[0].locale = 'en-US & <x>';
    const output = renderLecturerXlsxWorkbook(input);
    const parts = unzipParts(output.bytes);
    const sessionsXml = sheetPart(parts, 3);
    expect(sessionsXml).toContain('=1+1 &amp; &lt;tag attr=&quot;x&quot;&gt;');
    expect(sessionsXml).toContain('_x0001_');
    expect(sessionsXml).toContain('_x0007_');
    expect(sessionsXml).not.toMatch(/<f>|<f /);
    expect(sessionsXml).not.toContain('<hyperlink');
    expect(sessionsXml).not.toContain('javascript:');
    expect(sessionsXml).toContain('café 😀');
    const speechXml = sheetPart(parts, 6);
    expect(speechXml).toContain('en-US &amp; &lt;x&gt;');
    const sessionsSheet = parseSheetXml(sessionsXml);
    const feedbackCol = columnOf(sessionsSheet, 1, 'Overall feedback');
    expect(cellValue(sessionsSheet, 2, feedbackCol)).toContain(
      '=1+1 & <tag attr="x"> "quoted" \'apostrophe\' café 😀',
    );
  });

  test('long feedback is split across continuation columns/rows, never truncated', () => {
    const input = buildLecturerXlsxFixtureBulkInput();
    const longFeedback = `${'a'.repeat(32_766)}😀${'b'.repeat(2_000)}`;
    input.dataset.sessions[0].feedback = longFeedback;
    const output = renderLecturerXlsxWorkbook(input);
    const parts = unzipParts(output.bytes);
    const sessionsSheet = parseSheetXml(sheetPart(parts, 3));
    const firstCol = columnOf(sessionsSheet, 1, 'Overall feedback');
    const contHeader = sessionsSheet.rows.get(1);
    expect(
      [...(contHeader?.values() ?? [])].some(
        (cell) => cell.value === 'Overall feedback (cont. 2)',
      ),
    ).toBe(true);
    const contCol = columnOf(sessionsSheet, 1, 'Overall feedback (cont. 2)');
    const firstPart = cellValue(sessionsSheet, 2, firstCol);
    const secondPart = cellValue(sessionsSheet, 2, contCol);
    expect(typeof firstPart).toBe('string');
    expect(typeof secondPart).toBe('string');
    expect((firstPart as string).length).toBe(32_766);
    expect((firstPart as string).endsWith('a')).toBe(true);
    expect((secondPart as string).startsWith('😀')).toBe(true);
    expect(`${firstPart as string}${secondPart as string}`).toBe(longFeedback);

    const detailInput = buildLecturerXlsxFixtureDetailInput('conversation');
    detailInput.dataset.sessions[0].feedback = longFeedback;
    const detail = renderLecturerXlsxWorkbook(detailInput);
    const detailParts = unzipParts(detail.bytes);
    const summary = parseSheetXml(sheetPart(detailParts, 1));
    const firstLabelRow = findHeaderRow(summary, { A: 'Overall feedback' });
    const secondLabelRow = findHeaderRow(summary, {
      A: 'Overall feedback (cont. 2)',
    });
    expect(cellValue(summary, firstLabelRow, 'B')).toBe(firstPart);
    expect(cellValue(summary, secondLabelRow, 'B')).toBe(secondPart);
  });

  test('empty bulk dataset renders six valid sheets without charts', () => {
    const input = buildLecturerXlsxFixtureBulkInput();
    input.dataset = {
      sessions: [],
      dimensions: [],
      responses: [],
      speechMetrics: [],
    };
    const output = renderLecturerXlsxWorkbook(input);
    expect(output.sheetNames).toEqual([
      '01 Overview',
      '02 Student Summary',
      '03 Sessions',
      '04 Dimensions',
      '05 Responses',
      '06 Speech Metrics',
    ]);
    const parts = unzipParts(output.bytes);
    expect(parts.has('xl/charts/chart1.xml')).toBe(false);
    expect(parts.has('xl/drawings/drawing1.xml')).toBe(false);
    const overview = parseSheetXml(sheetPart(parts, 1));
    expect(
      cellValue(
        overview,
        findHeaderRow(overview, { A: 'Eligible sessions' }),
        'B',
      ),
    ).toBe(0);
    expect(
      cellValue(
        overview,
        findHeaderRow(overview, { A: 'Unique participants' }),
        'B',
      ),
    ).toBe(0);
    for (let index = 2; index <= 6; index += 1) {
      const sheet = parseSheetXml(sheetPart(parts, index));
      expect(sheet.rows.get(1)).toBeDefined();
      expect(tableDataRows(sheet, 1)).toHaveLength(0);
    }
  });

  test('charts are omitted when prerequisites are absent and kept independently otherwise', () => {
    const noScores = buildLecturerXlsxFixtureBulkInput();
    for (const session of noScores.dataset.sessions) {
      session.assessmentStatus = 'withheld';
      session.finalScore = null;
      session.cefrLevel = null;
    }
    const noScoresParts = unzipParts(
      renderLecturerXlsxWorkbook(noScores).bytes,
    );
    expect(noScoresParts.has('xl/charts/chart1.xml')).toBe(false);
    expect(noScoresParts.has('xl/drawings/drawing1.xml')).toBe(false);

    const scoresOnly = buildLecturerXlsxFixtureBulkInput();
    for (const session of scoresOnly.dataset.sessions) {
      session.cefrLevel = null;
    }
    const scoresParts = unzipParts(
      renderLecturerXlsxWorkbook(scoresOnly).bytes,
    );
    expect(scoresParts.has('xl/charts/chart1.xml')).toBe(true);
    expect(scoresParts.has('xl/charts/chart2.xml')).toBe(false);
    expect(scoresParts.get('xl/charts/chart1.xml')).toContain(
      'Mean score by activity',
    );

    const cefrOnly = buildLecturerXlsxFixtureBulkInput();
    for (const session of cefrOnly.dataset.sessions) {
      session.finalScore = null;
    }
    const cefrParts = unzipParts(renderLecturerXlsxWorkbook(cefrOnly).bytes);
    expect(cefrParts.has('xl/charts/chart2.xml')).toBe(false);
    expect(cefrParts.has('xl/charts/chart1.xml')).toBe(true);
    expect(cefrParts.get('xl/charts/chart1.xml')).toContain('CEFR counts');
  });

  test('zero scores are preserved and mixed score scales are never pooled', () => {
    const zeroInput = buildLecturerXlsxFixtureBulkInput();
    const vocabSession = zeroInput.dataset.sessions.find(
      (session) => session.sessionRef === 'rec_8293a4b5c6d7e8f90a1b2c3d',
    )!;
    vocabSession.finalScore = '0';
    const zeroParts = unzipParts(renderLecturerXlsxWorkbook(zeroInput).bytes);
    const overview = parseSheetXml(sheetPart(zeroParts, 1));
    const scoreHeader = findHeaderRow(overview, {
      A: 'Activity',
      B: 'Rubric key',
    });
    const scoreRows = tableDataRows(overview, scoreHeader);
    const vocabScoreRow = scoreRows.find(
      (row) =>
        cellValue(
          overview,
          row,
          columnOf(overview, scoreHeader, 'Activity'),
        ) === 'Language Boost',
    )!;
    expect(
      cellValue(
        overview,
        vocabScoreRow,
        columnOf(overview, scoreHeader, 'Mean'),
      ),
    ).toBe(45);
    const studentSheet = parseSheetXml(sheetPart(zeroParts, 2));
    const studentHeader = findHeaderRow(studentSheet, {
      A: 'Participant Ref',
      B: 'Student name',
    });
    const p2Vocab = rowMatching(
      studentSheet,
      studentHeader,
      'A',
      'prt_7a2d8e4b1c9f3a6d0e5b2c84',
      'C',
      'Language Boost',
    );
    expect(
      cellValue(
        studentSheet,
        p2Vocab,
        columnOf(studentSheet, studentHeader, 'Mean'),
      ),
    ).toBe(0);

    const mixedInput = buildLecturerXlsxFixtureBulkInput();
    const extra = structuredClone(mixedInput.dataset.sessions[0]);
    extra.sessionRef = 'rec_extra_mixed_scale_000000000001';
    extra.assessmentStatus = 'completed';
    extra.finalScore = '18';
    extra.scoreMin = '0';
    extra.scoreMax = '20';
    mixedInput.dataset.sessions.push(extra);
    const mixedParts = unzipParts(renderLecturerXlsxWorkbook(mixedInput).bytes);
    const mixedOverview = parseSheetXml(sheetPart(mixedParts, 1));
    const mixedScoreHeader = findHeaderRow(mixedOverview, {
      A: 'Activity',
      B: 'Rubric key',
    });
    const mixedScoreRows = tableDataRows(mixedOverview, mixedScoreHeader);
    const conversationScoreRows = mixedScoreRows.filter((row) =>
      String(
        cellValue(
          mixedOverview,
          row,
          columnOf(mixedOverview, mixedScoreHeader, 'Activity'),
        ),
      ).startsWith('Meet the Guest'),
    );
    expect(conversationScoreRows).toHaveLength(2);
    const scores = conversationScoreRows.map((row) =>
      cellValue(
        mixedOverview,
        row,
        columnOf(mixedOverview, mixedScoreHeader, 'Mean'),
      ),
    );
    expect([...(scores as number[])].sort((a, b) => a - b)).toEqual([
      18, 77.25,
    ]);
    const mixedStudent = parseSheetXml(sheetPart(mixedParts, 2));
    const mixedHeader = findHeaderRow(mixedStudent, {
      A: 'Participant Ref',
      B: 'Student name',
    });
    const p1Conversation = rowMatching(
      mixedStudent,
      mixedHeader,
      'A',
      'prt_4f1c9a7b2e8d6c0a5b3f9e71',
      'C',
      'Meet the Guest',
    );
    const col = (name: string) => columnOf(mixedStudent, mixedHeader, name);
    expect(cellValue(mixedStudent, p1Conversation, col('Scored N'))).toBe(2);
    expect(cellValue(mixedStudent, p1Conversation, col('Score scale'))).toBe(
      'Mixed (not pooled)',
    );
    expect(cellValue(mixedStudent, p1Conversation, col('Mean'))).toBeNull();
    expect(cellValue(mixedStudent, p1Conversation, col('Median'))).toBeNull();
    expect(
      cellValue(mixedStudent, p1Conversation, col('Sample SD')),
    ).toBeNull();
  });

  test('invalid numeric strings and null booleans stay blank; numeric cells use formats', () => {
    const input = buildLecturerXlsxFixtureBulkInput();
    input.dataset.sessions[0].finalScore = 'not-a-number';
    input.dataset.responses[0].booleanValue = null;
    const output = renderLecturerXlsxWorkbook(input);
    const parts = unzipParts(output.bytes);
    const sessionsSheet = parseSheetXml(sheetPart(parts, 3));
    const scoreCol = columnOf(sessionsSheet, 1, 'Final score');
    expect(cellValue(sessionsSheet, 2, scoreCol)).toBeNull();
    const overview = parseSheetXml(sheetPart(parts, 1));
    const scoreHeader = findHeaderRow(overview, {
      A: 'Activity',
      B: 'Rubric key',
    });
    const conversationRow = rowMatching(
      overview,
      scoreHeader,
      columnOf(overview, scoreHeader, 'Activity'),
      'Meet the Guest',
    );
    const meanCell = overview.rows
      .get(conversationRow)
      ?.get(columnOf(overview, scoreHeader, 'Mean'));
    expect(meanCell?.value).toBe(72);
    expect(meanCell?.s).toBe(8);
  });

  test('Student Summary keeps one row and blanks score stats when score contexts differ despite matching scales', () => {
    const input = buildLecturerXlsxFixtureBulkInput();
    const original = input.dataset.sessions.find(
      (session) => session.sessionRef === 'rec_1a2b3c4d5e6f708192a3b4c5',
    )!;
    const extra = structuredClone(original);
    extra.sessionRef = 'rec_extra_context_0000000000000001';
    extra.finalScore = '20';
    extra.durationSeconds = 180;
    extra.rubricKey = 'different-rubric';
    extra.rubricVersion = 9;
    extra.formulaKey = 'formula-v9';
    // Same 0–100 scale as the original, but a different rubric/formula context.
    extra.scoreMin = '0';
    extra.scoreMax = '100';
    input.dataset.sessions.push(extra);

    const parts = unzipParts(renderLecturerXlsxWorkbook(input).bytes);
    const overview = parseSheetXml(sheetPart(parts, 1));
    const scoreHeader = findHeaderRow(overview, {
      A: 'Activity',
      B: 'Rubric key',
    });
    const conversationScores = tableDataRows(overview, scoreHeader)
      .filter((row) =>
        String(
          cellValue(overview, row, columnOf(overview, scoreHeader, 'Activity')),
        ).startsWith('Meet the Guest'),
      )
      .map((row) =>
        cellValue(overview, row, columnOf(overview, scoreHeader, 'Mean')),
      );
    expect([...(conversationScores as number[])].sort((a, b) => a - b)).toEqual(
      [20, 77.25],
    );
    const definitionHeader = findHeaderRow(overview, {
      A: 'Metric',
      B: 'Definition',
    });
    const scoreDefinition = String(
      cellValue(
        overview,
        rowMatching(overview, definitionHeader, 'A', 'Score statistics'),
        'B',
      ),
    );
    expect(scoreDefinition).toContain('one row per participant × activity');
    expect(scoreDefinition).toContain('Mixed (not pooled)');

    const studentSheet = parseSheetXml(sheetPart(parts, 2));
    const studentHeader = findHeaderRow(studentSheet, {
      A: 'Participant Ref',
      B: 'Student name',
    });
    const row = rowMatching(
      studentSheet,
      studentHeader,
      'A',
      'prt_4f1c9a7b2e8d6c0a5b3f9e71',
      'C',
      'Meet the Guest',
    );
    const col = (name: string) => columnOf(studentSheet, studentHeader, name);
    expect(cellValue(studentSheet, row, col('Sessions'))).toBe(2);
    expect(cellValue(studentSheet, row, col('Scored N'))).toBe(2);
    expect(cellValue(studentSheet, row, col('Score scale'))).toBe(
      'Mixed (not pooled)',
    );
    for (const label of ['Mean', 'Median', 'Min', 'Max', 'Sample SD']) {
      expect(cellValue(studentSheet, row, col(label))).toBeNull();
    }
    expect(cellValue(studentSheet, row, col('Total duration (s)'))).toBe(600);
    expect(cellValue(studentSheet, row, col('Average duration (s)'))).toBe(300);
    expect(cellValue(studentSheet, row, col('Duration N'))).toBe(2);
    expect(
      cellValue(studentSheet, row, col('Pronunciation measurements')),
    ).toBe(2);
    expect(cellValue(studentSheet, row, col('Pronunciation valid'))).toBe(1);
  });

  test('chart cached category strings use the same OOXML control-character encoding as cells', () => {
    const input = buildLecturerXlsxFixtureBulkInput();
    const original = input.dataset.sessions.find(
      (session) => session.sessionRef === 'rec_1a2b3c4d5e6f708192a3b4c5',
    )!;
    original.rubricKey = 'rubric-\u0001-_x0041_-bad';
    const extra = structuredClone(original);
    extra.sessionRef = 'rec_extra_chart_cache_000000000001';
    extra.finalScore = '70';
    extra.rubricKey = 'rubric-good';
    extra.rubricVersion = 3;
    input.dataset.sessions.push(extra);

    const parts = unzipParts(renderLecturerXlsxWorkbook(input).bytes);
    const chart = parts.get('xl/charts/chart1.xml') ?? '';
    expect(chart).toContain(
      'Meet the Guest (rubric-_x0001_-_x005F_x0041_-bad v2; 0–100)',
    );
    expect(chart).not.toContain('\u0001');
    expect(chart).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
  });

  test('overview dimension means exclude rated dimensions whose session is missing', () => {
    const input = buildLecturerXlsxFixtureBulkInput();
    const orphanSessionRef = 'rec_4d5e6f708192a3b4c5d6e7f8';
    const orphanDimensions = input.dataset.dimensions.filter(
      (dimension) => dimension.sessionRef === orphanSessionRef,
    );
    expect(orphanDimensions).toHaveLength(2);
    input.dataset.sessions = input.dataset.sessions.filter(
      (session) => session.sessionRef !== orphanSessionRef,
    );
    input.dataset.dimensions = orphanDimensions;

    const parts = unzipParts(renderLecturerXlsxWorkbook(input).bytes);
    const overview = parseSheetXml(sheetPart(parts, 1));
    const dimensionHeader = findHeaderRow(overview, {
      A: 'Activity',
      B: 'Criterion key',
    });
    expect(tableDataRows(overview, dimensionHeader)).toHaveLength(0);
  });

  test('no visible synthetic label is rendered and unsafe text behind it stays inert', () => {
    const input = buildLecturerXlsxFixtureBulkInput();
    const session = input.dataset.sessions[0]!;
    session.unitTitle = '[SYNTHETIC] Front Office';
    session.scenarioTitle = '[SYNTHETIC] =SUM(1,2)';
    session.rubricLabel = '[SYNTHETIC] Conversation Rubric';

    const parts = unzipParts(renderLecturerXlsxWorkbook(input).bytes);
    const sheets = [...parts.entries()].filter(([name]) =>
      name.startsWith('xl/worksheets/sheet'),
    );
    expect(sheets).toHaveLength(6);
    for (const [, xml] of sheets) {
      expect(xml).not.toContain('[SYNTHETIC]');
      expect(xml).not.toContain('synthetic QA cohort');
      expect(xml).not.toContain('<f>');
    }
    const sessions = sheetPart(parts, 3);
    expect(sessions).toContain('>Front Office<');
    expect(sessions).toContain('>=SUM(1,2)<');
    expect(sessions).toContain('>Conversation Rubric<');
  });
});
