/**
 * Lecturer XLSX workbook renderer (Agent B).
 *
 * Pure, synchronous OOXML writer plus analytics for the frozen contract in
 * `lecturer-xlsx-types.ts`. No server, database or Next.js imports belong here.
 *
 * Excel safety:
 * - every untrusted string is written as an inline literal string, never as a
 *   formula, hyperlink, macro or external link;
 * - XML-invalid control characters are encoded with OOXML `_xHHHH_` escapes;
 * - text longer than Excel's 32,767-character cell limit is split into
 *   adjacent continuation columns/rows (no silent truncation);
 * - sheet/row/column limits are checked before serialization so the renderer
 *   never emits a partial workbook.
 */
import { strToU8, zipSync } from 'fflate';
import {
  LECTURER_XLSX_DETAIL_SUMMARY_SHEET_NAME,
  expectedLecturerXlsxSheetNames,
  type LecturerXlsxActivityType,
  type LecturerXlsxAppliedFilters,
  type LecturerXlsxAssessmentStatus,
  type LecturerXlsxCefrLevel,
  type LecturerXlsxContext,
  type LecturerXlsxInteractionStatus,
  type LecturerXlsxRawDataset,
  type LecturerXlsxRawDimension,
  type LecturerXlsxRawResponse,
  type LecturerXlsxRawSession,
  type LecturerXlsxRawSpeechMetric,
  type LecturerXlsxTimeZone,
  type LecturerXlsxVocabItemStatus,
  type LecturerXlsxWorkbookInput,
  type LecturerXlsxWorkbookOutput,
} from './lecturer-xlsx-types';

// ---------------------------------------------------------------------------
// Constants and palette (brand tokens from docs/DESIGN.md, restrained usage)
// ---------------------------------------------------------------------------

const ACTIVITY_ORDER: readonly LecturerXlsxActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];
const ACTIVITY_LABELS: Record<LecturerXlsxActivityType, string> = {
  conversation: 'Meet the Guest',
  activity: 'Catch the Point',
  vocab_focus: 'Language Boost',
};
const INTERACTION_STATUSES: readonly LecturerXlsxInteractionStatus[] = [
  'created',
  'active',
  'interrupted',
  'finished',
  'failed',
  'cancelled',
];
const ASSESSMENT_STATUSES: readonly LecturerXlsxAssessmentStatus[] = [
  'pending',
  'processing',
  'completed',
  'withheld',
  'failed',
  'not_applicable',
];
const VOCAB_ITEM_STATUSES: readonly LecturerXlsxVocabItemStatus[] = [
  'pending',
  'in_progress',
  'passed',
  'exhausted',
  'failed',
  'skipped',
];
const CEFR_LEVELS: readonly LecturerXlsxCefrLevel[] = [
  'A1',
  'A2',
  'B1',
  'B2',
  'C1',
  'C2',
];
const TIME_ZONE_OFFSET_MINUTES: Record<LecturerXlsxTimeZone, number> = {
  'Asia/Jakarta': 7 * 60,
  'Asia/Makassar': 8 * 60,
  'Asia/Jayapura': 9 * 60,
};
const TIME_ZONE_LABELS: Record<LecturerXlsxTimeZone, string> = {
  'Asia/Jakarta': 'UTC+07:00',
  'Asia/Makassar': 'UTC+08:00',
  'Asia/Jayapura': 'UTC+09:00',
};

const BRAND_INK = '211730';
const BRAND_FUCHSIA = 'A800B7';
const BRAND_FUCHSIA_DEEP = '8A0194';
const BRAND_FUCHSIA_WASH = 'FBE6F3';
const BRAND_PAPER = 'FAF4E9';
const BRAND_PAPER_WHITE = 'FFFDF8';
const BRAND_COBALT = '193CB8';
const BRAND_BORDER = 'D9CFC3';
const BRAND_BORDER_STRONG = 'C6B8A6';
const BRAND_INK_MUTED = '5C5169';
const CHART_FUCHSIA = BRAND_FUCHSIA;
const CHART_COBALT = BRAND_COBALT;

const MAX_EXCEL_CELL_CHARS = 32_767;
const MAX_EXCEL_ROWS = 1_048_576;
const MAX_EXCEL_COLS = 16_384;
const MAX_COLUMN_WIDTH = 60;
const MIN_COLUMN_WIDTH = 8;
const COMPUTED_DECIMALS = 6;
const CHART_WIDTH_EMU = 6_400_800;
const CHART_HEIGHT_EMU = 3_600_000;

// ---------------------------------------------------------------------------
// Primitive helpers
// ---------------------------------------------------------------------------

function columnLetters(index: number): string {
  let current = index + 1;
  let letters = '';
  while (current > 0) {
    const remainder = (current - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    current = Math.floor((current - 1) / 26);
  }
  return letters;
}

function cellReference(colIndex: number, rowNumber: number): string {
  return `${columnLetters(colIndex)}${rowNumber}`;
}

function escapeXmlText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * OOXML ST_Xstring-safe text: preserves Unicode, encodes XML-invalid control
 * characters with Excel's `_xHHHH_` escape and replaces lone surrogates.
 */
function encodeOoxmlText(value: string): string {
  const literalEscaped = value.replace(/_x([0-9A-Fa-f]{4})_/g, '_x005F_x$1_');
  let out = '';
  for (let index = 0; index < literalEscaped.length; index += 1) {
    const code = literalEscaped.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = literalEscaped.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += literalEscaped.slice(index, index + 2);
        index += 1;
      } else {
        out += '\uFFFD';
      }
      continue;
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      out += '\uFFFD';
      continue;
    }
    if (
      code <= 0x08 ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f)
    ) {
      out += `_x${code.toString(16).toUpperCase().padStart(4, '0')}_`;
      continue;
    }
    if (code === 0xfffe || code === 0xffff) {
      out += '\uFFFD';
      continue;
    }
    out += literalEscaped[index];
  }
  return escapeXmlText(out);
}

/** Drops the internal `[SYNTHETIC]` display marker, as the lecturer UI does. */
function stripSyntheticMarker(value: string): string {
  return value.replace(/^\[SYNTHETIC\]\s*/i, '');
}

function splitTextChunks(value: string): string[] {
  if (value.length <= MAX_EXCEL_CELL_CHARS) return [value];
  const chunks: string[] = [];
  let start = 0;
  while (start < value.length) {
    let end = Math.min(start + MAX_EXCEL_CELL_CHARS, value.length);
    if (end < value.length) {
      const last = value.charCodeAt(end - 1);
      if (last >= 0xd800 && last <= 0xdbff) end -= 1;
    }
    chunks.push(value.slice(start, end));
    start = end;
  }
  return chunks;
}

function decimalLexical(value: unknown): string | null {
  if (typeof value === 'number') return formatComputedDecimal(value);
  if (typeof value !== 'string') return null;
  if (!/^(0|[1-9][0-9]*)(\.[0-9]+)?$/.test(value)) return null;
  return value;
}

function parseDecimal(value: unknown): number | null {
  const lexical = decimalLexical(value);
  if (lexical === null) return null;
  const parsed = Number(lexical);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatComputedDecimal(
  value: number | null | undefined,
): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  const rounded = Number(value.toFixed(COMPUTED_DECIMALS));
  if (Object.is(rounded, -0)) return '0';
  return String(rounded);
}

function excelSerial(
  iso: string | null | undefined,
  timeZone: LecturerXlsxTimeZone,
  dateOnly: boolean,
): string | null {
  if (typeof iso !== 'string' || iso.length === 0) return null;
  const epochMs = Date.parse(iso);
  if (!Number.isFinite(epochMs)) return null;
  const shiftedMs = epochMs + TIME_ZONE_OFFSET_MINUTES[timeZone] * 60_000;
  if (dateOnly) {
    return String(Math.floor(shiftedMs / 86_400_000) + 25_569);
  }
  const serial = shiftedMs / 86_400_000 + 25_569;
  return String(Number(serial.toFixed(10)));
}

function boundWidth(width: number): number {
  if (!Number.isFinite(width)) return 12;
  return Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, width));
}

function activityLabel(activityType: LecturerXlsxActivityType): string {
  return ACTIVITY_LABELS[activityType];
}

function activitySortIndex(activityType: LecturerXlsxActivityType): number {
  return ACTIVITY_ORDER.indexOf(activityType);
}

function scaleDisplay(
  scoreMin: string | null,
  scoreMax: string | null,
): string {
  if (scoreMin === null && scoreMax === null) return 'Not recorded';
  return `${scoreMin ?? '—'}–${scoreMax ?? '—'}`;
}

function feedbackLanguageDisplay(language: 'en' | 'id' | null): string | null {
  if (language === null) return null;
  return language === 'en' ? 'en' : 'id';
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const STYLE = {
  default: 0,
  title: 1,
  subtitle: 2,
  section: 3,
  header: 4,
  text: 5,
  textWrap: 6,
  integer: 7,
  decimal: 8,
  percent: 9,
  datetime: 10,
  date: 11,
  duration: 12,
  boolean: 13,
  label: 14,
  valueText: 15,
  valueInteger: 16,
  valueDecimal: 17,
  valuePercent: 18,
  valueDatetime: 19,
  valueDate: 20,
  valueBoolean: 21,
  valueDuration: 22,
  note: 23,
} as const;

function buildStylesXml(): string {
  const fonts = [
    `<font><sz val="11"/><color rgb="FF${BRAND_INK}"/><name val="Calibri"/><family val="2"/></font>`,
    `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>`,
    `<font><b/><sz val="18"/><color rgb="FF${BRAND_INK}"/><name val="Calibri"/><family val="2"/></font>`,
    `<font><sz val="10"/><color rgb="FF${BRAND_INK_MUTED}"/><name val="Calibri"/><family val="2"/></font>`,
    `<font><b/><sz val="11"/><color rgb="FF${BRAND_INK}"/><name val="Calibri"/><family val="2"/></font>`,
    `<font><b/><sz val="11"/><color rgb="FF${BRAND_FUCHSIA_DEEP}"/><name val="Calibri"/><family val="2"/></font>`,
    `<font><i/><sz val="9"/><color rgb="FF${BRAND_INK_MUTED}"/><name val="Calibri"/><family val="2"/></font>`,
  ];
  const fills = [
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${BRAND_INK}"/><bgColor indexed="64"/></patternFill></fill>`,
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${BRAND_FUCHSIA_WASH}"/><bgColor indexed="64"/></patternFill></fill>`,
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${BRAND_PAPER}"/><bgColor indexed="64"/></patternFill></fill>`,
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${BRAND_PAPER_WHITE}"/><bgColor indexed="64"/></patternFill></fill>`,
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${BRAND_COBALT}"/><bgColor indexed="64"/></patternFill></fill>`,
    `<fill><patternFill patternType="solid"><fgColor rgb="FF${BRAND_FUCHSIA}"/><bgColor indexed="64"/></patternFill></fill>`,
  ];
  const thinBorder = (color: string) =>
    `<border><left style="thin"><color rgb="FF${color}"/></left><right style="thin"><color rgb="FF${color}"/></right><top style="thin"><color rgb="FF${color}"/></top><bottom style="thin"><color rgb="FF${color}"/></bottom><diagonal/></border>`;
  const borders = [
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    thinBorder(BRAND_BORDER),
    thinBorder(BRAND_BORDER_STRONG),
  ];
  const numFmts = [
    { id: 164, code: '0' },
    { id: 165, code: '0.########' },
    { id: 166, code: '0.0%' },
    { id: 167, code: 'yyyy-mm-dd hh:mm:ss' },
    { id: 168, code: 'yyyy-mm-dd' },
    { id: 169, code: '0.##' },
  ];
  interface Xf {
    font: number;
    fill?: number;
    border?: number;
    numFmt?: number;
    align?: { h?: string; v?: string; wrap?: boolean };
  }
  const xfs: Xf[] = [
    { font: 0 },
    { font: 2, align: { h: 'left', v: 'center' } },
    { font: 3, align: { h: 'left', v: 'center' } },
    { font: 1, fill: 2, border: 2, align: { h: 'left', v: 'center' } },
    {
      font: 1,
      fill: 2,
      border: 2,
      align: { h: 'center', v: 'center', wrap: true },
    },
    { font: 0, border: 1, align: { v: 'top' } },
    { font: 0, border: 1, align: { v: 'top', wrap: true } },
    { font: 0, border: 1, numFmt: 164, align: { h: 'right', v: 'top' } },
    { font: 0, border: 1, numFmt: 165, align: { h: 'right', v: 'top' } },
    { font: 0, border: 1, numFmt: 166, align: { h: 'right', v: 'top' } },
    { font: 0, border: 1, numFmt: 167, align: { h: 'left', v: 'top' } },
    { font: 0, border: 1, numFmt: 168, align: { h: 'left', v: 'top' } },
    { font: 0, border: 1, numFmt: 169, align: { h: 'right', v: 'top' } },
    { font: 0, border: 1, align: { h: 'center', v: 'top' } },
    {
      font: 4,
      fill: 4,
      border: 2,
      align: { h: 'left', v: 'center', wrap: true },
    },
    {
      font: 0,
      fill: 5,
      border: 2,
      align: { h: 'left', v: 'top', wrap: true },
    },
    {
      font: 0,
      fill: 5,
      border: 2,
      numFmt: 164,
      align: { h: 'right', v: 'top' },
    },
    {
      font: 0,
      fill: 5,
      border: 2,
      numFmt: 165,
      align: { h: 'right', v: 'top' },
    },
    {
      font: 0,
      fill: 5,
      border: 2,
      numFmt: 166,
      align: { h: 'right', v: 'top' },
    },
    {
      font: 0,
      fill: 5,
      border: 2,
      numFmt: 167,
      align: { h: 'left', v: 'top' },
    },
    {
      font: 0,
      fill: 5,
      border: 2,
      numFmt: 168,
      align: { h: 'left', v: 'top' },
    },
    {
      font: 0,
      fill: 5,
      border: 2,
      align: { h: 'center', v: 'top' },
    },
    {
      font: 0,
      fill: 5,
      border: 2,
      numFmt: 169,
      align: { h: 'right', v: 'top' },
    },
    { font: 6, align: { h: 'left', v: 'top', wrap: true } },
  ];
  const cellXfsXml = xfs
    .map((xf) => {
      const attrs = [
        `numFmtId="${xf.numFmt ?? 0}"`,
        `fontId="${xf.font}"`,
        `fillId="${xf.fill ?? 0}"`,
        `borderId="${xf.border ?? 0}"`,
        'xfId="0"',
        xf.numFmt !== undefined ? 'applyNumberFormat="1"' : '',
        xf.fill !== undefined ? 'applyFill="1"' : '',
        xf.border !== undefined ? 'applyBorder="1"' : '',
        'applyFont="1"',
        xf.align ? 'applyAlignment="1"' : '',
      ]
        .filter((part) => part.length > 0)
        .join(' ');
      if (!xf.align) return `<xf ${attrs}/>`;
      const alignment = [
        xf.align.h ? `horizontal="${xf.align.h}"` : '',
        xf.align.v ? `vertical="${xf.align.v}"` : '',
        xf.align.wrap ? 'wrapText="1"' : '',
      ]
        .filter((part) => part.length > 0)
        .join(' ');
      return `<xf ${attrs}><alignment ${alignment}/></xf>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="${numFmts.length}">${numFmts.map((format) => `<numFmt numFmtId="${format.id}" formatCode="${escapeXmlText(format.code)}"/>`).join('')}</numFmts>
<fonts count="${fonts.length}">${fonts.join('')}</fonts>
<fills count="${fills.length}">${fills.join('')}</fills>
<borders count="${borders.length}">${borders.join('')}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${cellXfsXml}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

// ---------------------------------------------------------------------------
// Sheet model and builders
// ---------------------------------------------------------------------------

type CellType = 's' | 'n' | 'b' | null;
type ColumnKind =
  | 'text'
  | 'integer'
  | 'decimal'
  | 'percent'
  | 'datetime'
  | 'date'
  | 'duration'
  | 'boolean';
type RawValue = string | number | boolean | null | undefined;

interface SheetCell {
  s: number;
  t: CellType;
  v?: string;
}

interface SheetRow {
  cells: SheetCell[];
  height?: number;
}

interface TableColumn {
  header: string;
  kind: ColumnKind;
  width: number;
  wrap?: boolean;
}

interface ChartSpec {
  title: string;
  seriesName: string;
  categories: string[];
  values: string[];
  categoryFormula: string;
  valueFormula: string;
  anchorCol: number;
  anchorRow: number;
  colorHex: string;
}

interface BuiltSheet {
  name: string;
  rows: SheetRow[];
  widths: number[];
  freezeRows?: number;
  autoFilterRef?: string;
  orientation: 'portrait' | 'landscape';
  charts?: ChartSpec[];
}

interface ExpandedColumn {
  header: string;
  kind: ColumnKind;
  index: number;
}

interface TableLayout {
  columns: ExpandedColumn[];
  headerRow: number;
  firstDataRow: number;
  lastDataRow: number;
}

function mergeWidths(widths: number[], incoming: number[]): void {
  incoming.forEach((width, index) => {
    const bounded = boundWidth(width);
    widths[index] =
      widths[index] === undefined ? bounded : Math.max(widths[index], bounded);
  });
}

function defaultDataStyle(kind: ColumnKind, wrap: boolean | undefined): number {
  switch (kind) {
    case 'text':
      return wrap ? STYLE.textWrap : STYLE.text;
    case 'integer':
      return STYLE.integer;
    case 'decimal':
      return STYLE.decimal;
    case 'percent':
      return STYLE.percent;
    case 'datetime':
      return STYLE.datetime;
    case 'date':
      return STYLE.date;
    case 'duration':
      return STYLE.duration;
    case 'boolean':
      return STYLE.boolean;
  }
}

function valueStyle(kind: ColumnKind): number {
  switch (kind) {
    case 'text':
      return STYLE.valueText;
    case 'integer':
      return STYLE.valueInteger;
    case 'decimal':
      return STYLE.valueDecimal;
    case 'percent':
      return STYLE.valuePercent;
    case 'datetime':
      return STYLE.valueDatetime;
    case 'date':
      return STYLE.valueDate;
    case 'duration':
      return STYLE.valueDuration;
    case 'boolean':
      return STYLE.valueBoolean;
  }
}

function cellValue(
  kind: ColumnKind,
  style: number,
  raw: RawValue,
  timeZone: LecturerXlsxTimeZone,
): SheetCell {
  if (raw === null || raw === undefined) return { s: style, t: null };
  switch (kind) {
    case 'text': {
      const text = String(raw);
      if (text.length === 0) return { s: style, t: null };
      return { s: style, t: 's', v: text };
    }
    case 'integer': {
      if (typeof raw !== 'number' || !Number.isInteger(raw)) {
        return { s: style, t: null };
      }
      return { s: style, t: 'n', v: String(raw) };
    }
    case 'decimal': {
      const lexical = decimalLexical(raw);
      if (lexical === null) return { s: style, t: null };
      return { s: style, t: 'n', v: lexical };
    }
    case 'percent': {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        return { s: style, t: null };
      }
      const lexical = formatComputedDecimal(raw);
      return lexical === null
        ? { s: style, t: null }
        : { s: style, t: 'n', v: lexical };
    }
    case 'datetime':
    case 'date': {
      if (typeof raw !== 'string') return { s: style, t: null };
      const serial = excelSerial(raw, timeZone, kind === 'date');
      if (serial === null) return { s: style, t: null };
      return { s: style, t: 'n', v: serial };
    }
    case 'duration': {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        return { s: style, t: null };
      }
      const lexical = formatComputedDecimal(raw);
      return lexical === null
        ? { s: style, t: null }
        : { s: style, t: 'n', v: lexical };
    }
    case 'boolean': {
      if (typeof raw !== 'boolean') return { s: style, t: null };
      return { s: style, t: 'b', v: raw ? '1' : '0' };
    }
  }
}

function appendTable(
  rows: SheetRow[],
  widths: number[],
  columns: TableColumn[],
  data: RawValue[][],
  timeZone: LecturerXlsxTimeZone,
): TableLayout {
  const maxChunks = columns.map((column, columnIndex) => {
    if (column.kind !== 'text') return 1;
    let maximum = 1;
    for (const row of data) {
      const value = row[columnIndex];
      if (typeof value === 'string' && value.length > MAX_EXCEL_CELL_CHARS) {
        maximum = Math.max(maximum, splitTextChunks(value).length);
      }
    }
    return maximum;
  });
  const expanded: {
    column: TableColumn;
    sourceIndex: number;
    chunk: number;
  }[] = [];
  columns.forEach((column, sourceIndex) => {
    for (let chunk = 0; chunk < maxChunks[sourceIndex]; chunk += 1) {
      expanded.push({
        column: {
          ...column,
          header:
            chunk === 0
              ? column.header
              : `${column.header} (cont. ${chunk + 1})`,
        },
        sourceIndex,
        chunk,
      });
    }
  });
  mergeWidths(
    widths,
    expanded.map((entry) => entry.column.width),
  );
  const headerRow = rows.length + 1;
  rows.push({
    cells: expanded.map((entry) => ({
      s: STYLE.header,
      t: 's',
      v: entry.column.header,
    })),
    height: 32,
  });
  for (const row of data) {
    const cells: SheetCell[] = expanded.map((entry) => {
      const style = defaultDataStyle(entry.column.kind, entry.column.wrap);
      const raw = row[entry.sourceIndex];
      if (entry.column.kind === 'text') {
        const text = raw === null || raw === undefined ? '' : String(raw);
        if (text.length === 0) return { s: style, t: null };
        const chunks = splitTextChunks(text);
        const chunk = chunks[entry.chunk];
        if (chunk === undefined || chunk.length === 0) {
          return { s: style, t: null };
        }
        return { s: style, t: 's', v: chunk };
      }
      return cellValue(entry.column.kind, style, raw, timeZone);
    });
    rows.push({ cells });
  }
  return {
    columns: expanded.map((entry, index) => ({
      header: entry.column.header,
      kind: entry.column.kind,
      index,
    })),
    headerRow,
    firstDataRow: headerRow + 1,
    lastDataRow: rows.length,
  };
}

function appendKeyValueRow(
  rows: SheetRow[],
  label: string,
  kind: ColumnKind,
  raw: RawValue,
  timeZone: LecturerXlsxTimeZone,
): void {
  if (kind === 'text') {
    const text = raw === null || raw === undefined ? '' : String(raw);
    const chunks = text.length === 0 ? [''] : splitTextChunks(text);
    chunks.forEach((chunk, index) => {
      const chunkLabel = index === 0 ? label : `${label} (cont. ${index + 1})`;
      const valueCell: SheetCell =
        chunk.length === 0
          ? { s: STYLE.valueText, t: null }
          : { s: STYLE.valueText, t: 's', v: chunk };
      rows.push({
        cells: [{ s: STYLE.label, t: 's', v: chunkLabel }, valueCell],
      });
    });
    return;
  }
  rows.push({
    cells: [
      { s: STYLE.label, t: 's', v: label },
      cellValue(kind, valueStyle(kind), raw, timeZone),
    ],
  });
}

function appendSection(
  rows: SheetRow[],
  title: string,
  bandColumns: number,
): void {
  const cells: SheetCell[] = [{ s: STYLE.section, t: 's', v: title }];
  for (let index = 1; index < bandColumns; index += 1) {
    cells.push({ s: STYLE.section, t: null });
  }
  rows.push({ cells, height: 20 });
}

function appendBlankRow(rows: SheetRow[]): void {
  rows.push({ cells: [] });
}

function findColumn(layout: TableLayout, header: string): ExpandedColumn {
  const found = layout.columns.find((column) => column.header === header);
  if (!found) throw new Error(`Missing expected table column: ${header}`);
  return found;
}

function tableRange(
  sheetName: string,
  columnIndex: number,
  firstRow: number,
  lastRow: number,
): string {
  const escapedName = sheetName.replaceAll("'", "''");
  return `'${escapedName}'!$${columnLetters(columnIndex)}$${firstRow}:$${columnLetters(columnIndex)}$${lastRow}`;
}

// ---------------------------------------------------------------------------
// Analytics (owned by B)
// ---------------------------------------------------------------------------

interface NumericStats {
  n: number;
  mean: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
  sampleSd: number | null;
}

function computeNumericStats(values: number[]): NumericStats {
  const n = values.length;
  if (n === 0) {
    return {
      n: 0,
      mean: null,
      median: null,
      min: null,
      max: null,
      sampleSd: null,
    };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((total, value) => total + value, 0);
  const mean = sum / n;
  const median =
    n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  let sampleSd: number | null = null;
  if (n >= 2) {
    const squared = values.reduce(
      (total, value) => total + (value - mean) ** 2,
      0,
    );
    sampleSd = Math.sqrt(squared / (n - 1));
  }
  return { n, mean, median, min: sorted[0], max: sorted[n - 1], sampleSd };
}

function groupBy<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const bucket = map.get(key);
    if (bucket) bucket.push(item);
    else map.set(key, [item]);
  }
  return map;
}

function sessionScore(session: LecturerXlsxRawSession): {
  value: number;
  raw: string;
} | null {
  if (session.assessmentStatus !== 'completed') return null;
  const raw = decimalLexical(session.finalScore);
  if (raw === null) return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  return { value, raw };
}

function scoreContextKey(session: LecturerXlsxRawSession): string {
  return [
    session.activityType,
    session.rubricKey ?? '',
    session.rubricVersion === null ? '' : String(session.rubricVersion),
    session.formulaKey ?? '',
    session.scoreMin ?? '',
    session.scoreMax ?? '',
  ].join('\u0000');
}

interface ComprehensionSummary {
  correct: number;
  incorrect: number;
  n: number;
  accuracy: number | null;
}

function analyzeComprehension(
  responses: LecturerXlsxRawResponse[],
): ComprehensionSummary {
  const items = new Map<string, 'correct' | 'incorrect'>();
  for (const response of responses) {
    if (
      response.activityType !== 'activity' ||
      response.responseType !== 'catch_the_point'
    ) {
      continue;
    }
    if (
      response.responseStatus !== 'accepted' ||
      response.booleanValue === null ||
      response.comprehensionResult === null
    ) {
      continue;
    }
    const key = `${response.sessionRef}\u0000${response.position}`;
    if (!items.has(key)) items.set(key, response.comprehensionResult);
  }
  let correct = 0;
  let incorrect = 0;
  for (const outcome of items.values()) {
    if (outcome === 'correct') correct += 1;
    else incorrect += 1;
  }
  const n = correct + incorrect;
  return { correct, incorrect, n, accuracy: n > 0 ? correct / n : null };
}

interface VocabItemAnalysis {
  sessionRef: string;
  participantRef: string;
  position: number;
  finalStatus: LecturerXlsxVocabItemStatus | null;
  selectedMeetsThreshold: boolean | null;
  gradedAttempts: number;
  firstMeetsThreshold: boolean | null;
}

function analyzeVocabItems(
  responses: LecturerXlsxRawResponse[],
): VocabItemAnalysis[] {
  const byItem = new Map<string, LecturerXlsxRawResponse[]>();
  for (const response of responses) {
    if (
      response.activityType !== 'vocab_focus' ||
      response.responseType !== 'language_boost'
    ) {
      continue;
    }
    const key = `${response.sessionRef}\u0000${response.position}`;
    const bucket = byItem.get(key);
    if (bucket) bucket.push(response);
    else byItem.set(key, [response]);
  }
  const analyses: VocabItemAnalysis[] = [];
  for (const group of byItem.values()) {
    const first = group[0];
    const statusRow = group.find((row) => row.itemFinalStatus !== null);
    const selectedRow = group.find((row) => row.selected === true);
    const selectedMeetsThreshold =
      selectedRow &&
      selectedRow.responseStatus === 'assessed' &&
      typeof selectedRow.meetsThreshold === 'boolean'
        ? selectedRow.meetsThreshold
        : null;
    const graded = group
      .filter(
        (row) =>
          row.responseStatus === 'assessed' &&
          row.academicAttemptNo !== null &&
          typeof row.meetsThreshold === 'boolean',
      )
      .sort(
        (a, b) =>
          (a.academicAttemptNo ?? 0) - (b.academicAttemptNo ?? 0) ||
          (a.submissionNo ?? 0) - (b.submissionNo ?? 0),
      );
    analyses.push({
      sessionRef: first.sessionRef,
      participantRef: first.participantRef,
      position: first.position,
      finalStatus: statusRow?.itemFinalStatus ?? null,
      selectedMeetsThreshold,
      gradedAttempts: graded.length,
      firstMeetsThreshold:
        graded.length > 0 ? (graded[0].meetsThreshold ?? null) : null,
    });
  }
  return analyses;
}

interface VocabAggregate {
  statusCounts: Record<LecturerXlsxVocabItemStatus, number>;
  terminalGradedN: number;
  terminalPassedN: number;
  terminalNotPassedN: number;
  itemPassRate: number | null;
  firstAttemptN: number;
  firstAttemptPassedN: number;
  firstAttemptPassRate: number | null;
  attemptedItemsN: number;
  academicAttempts: number;
  averageAcademicAttempts: number | null;
}

function aggregateVocab(items: VocabItemAnalysis[]): VocabAggregate {
  const statusCounts = {} as Record<LecturerXlsxVocabItemStatus, number>;
  for (const status of VOCAB_ITEM_STATUSES) statusCounts[status] = 0;
  let terminalGradedN = 0;
  let terminalPassedN = 0;
  let firstAttemptN = 0;
  let firstAttemptPassedN = 0;
  let attemptedItemsN = 0;
  let academicAttempts = 0;
  for (const item of items) {
    if (item.finalStatus !== null) statusCounts[item.finalStatus] += 1;
    const terminal =
      item.finalStatus === 'passed' ||
      item.finalStatus === 'exhausted' ||
      item.finalStatus === 'failed';
    if (terminal && item.selectedMeetsThreshold !== null) {
      terminalGradedN += 1;
      if (item.selectedMeetsThreshold) terminalPassedN += 1;
    }
    if (item.gradedAttempts > 0) {
      attemptedItemsN += 1;
      academicAttempts += item.gradedAttempts;
      if (item.firstMeetsThreshold !== null) {
        firstAttemptN += 1;
        if (item.firstMeetsThreshold) firstAttemptPassedN += 1;
      }
    }
  }
  return {
    statusCounts,
    terminalGradedN,
    terminalPassedN,
    terminalNotPassedN: terminalGradedN - terminalPassedN,
    itemPassRate:
      terminalGradedN > 0 ? terminalPassedN / terminalGradedN : null,
    firstAttemptN,
    firstAttemptPassedN,
    firstAttemptPassRate:
      firstAttemptN > 0 ? firstAttemptPassedN / firstAttemptN : null,
    attemptedItemsN,
    academicAttempts,
    averageAcademicAttempts:
      attemptedItemsN > 0 ? academicAttempts / attemptedItemsN : null,
  };
}

interface SpeechSummary {
  total: number;
  valid: number;
  insufficient: number;
  technicalFailed: number;
}

function summarizeSpeech(
  metrics: LecturerXlsxRawSpeechMetric[],
): SpeechSummary {
  const summary: SpeechSummary = {
    total: metrics.length,
    valid: 0,
    insufficient: 0,
    technicalFailed: 0,
  };
  for (const metric of metrics) {
    if (metric.measurementStatus === 'valid') summary.valid += 1;
    else if (metric.measurementStatus === 'insufficient') {
      summary.insufficient += 1;
    } else if (metric.measurementStatus === 'technical_failed') {
      summary.technicalFailed += 1;
    }
  }
  return summary;
}

function countStatuses<T extends string>(
  values: Array<T | null>,
  statuses: readonly T[],
): { counts: Record<T, number>; notRecorded: number } {
  const counts = {} as Record<T, number>;
  for (const status of statuses) counts[status] = 0;
  let notRecorded = 0;
  for (const value of values) {
    if (value === null) notRecorded += 1;
    else counts[value] += 1;
  }
  return { counts, notRecorded };
}

interface DurationSummary {
  n: number;
  total: number | null;
  average: number | null;
}

function summarizeDurations(
  sessions: LecturerXlsxRawSession[],
): DurationSummary {
  const values = sessions
    .map((session) => session.durationSeconds)
    .filter(
      (duration): duration is number =>
        typeof duration === 'number' && Number.isFinite(duration),
    );
  if (values.length === 0) return { n: 0, total: null, average: null };
  const total = values.reduce((sum, value) => sum + value, 0);
  return { n: values.length, total, average: total / values.length };
}

function dateBounds(sessions: LecturerXlsxRawSession[]): {
  first: string | null;
  last: string | null;
} {
  let firstMs = Number.POSITIVE_INFINITY;
  let lastMs = Number.NEGATIVE_INFINITY;
  let first: string | null = null;
  let last: string | null = null;
  for (const session of sessions) {
    const ms = Date.parse(session.createdAt);
    if (!Number.isFinite(ms)) continue;
    if (ms < firstMs) {
      firstMs = ms;
      first = session.createdAt;
    }
    if (ms > lastMs) {
      lastMs = ms;
      last = session.createdAt;
    }
  }
  return { first, last };
}

// ---------------------------------------------------------------------------
// Shared raw table builders (bulk and detail)
// ---------------------------------------------------------------------------

const SESSION_COLUMNS: TableColumn[] = [
  { header: 'Session Ref', kind: 'text', width: 28 },
  { header: 'Participant Ref', kind: 'text', width: 28 },
  { header: 'Student name', kind: 'text', width: 22, wrap: true },
  { header: 'Activity', kind: 'text', width: 18 },
  { header: 'Unit slug', kind: 'text', width: 18 },
  { header: 'Unit title', kind: 'text', width: 28, wrap: true },
  { header: 'Scenario slug', kind: 'text', width: 20 },
  { header: 'Scenario title', kind: 'text', width: 28, wrap: true },
  { header: 'Created at', kind: 'datetime', width: 22 },
  { header: 'Started at', kind: 'datetime', width: 22 },
  { header: 'Ended at', kind: 'datetime', width: 22 },
  { header: 'Assessed at', kind: 'datetime', width: 22 },
  { header: 'Duration (s)', kind: 'duration', width: 12 },
  { header: 'Interaction status', kind: 'text', width: 16 },
  { header: 'End reason', kind: 'text', width: 18 },
  { header: 'Assessment status', kind: 'text', width: 18 },
  { header: 'Final score', kind: 'decimal', width: 12 },
  { header: 'Weighted mean', kind: 'decimal', width: 14 },
  { header: 'Estimated CEFR', kind: 'text', width: 14 },
  { header: 'Question count', kind: 'integer', width: 14 },
  { header: 'Accepted count', kind: 'integer', width: 14 },
  { header: 'Boolean correct', kind: 'integer', width: 14 },
  { header: 'Boolean incorrect', kind: 'integer', width: 16 },
  { header: 'Item status: pending', kind: 'integer', width: 16 },
  { header: 'Item status: in progress', kind: 'integer', width: 18 },
  { header: 'Item status: passed', kind: 'integer', width: 16 },
  { header: 'Item status: exhausted', kind: 'integer', width: 18 },
  { header: 'Item status: failed', kind: 'integer', width: 16 },
  { header: 'Item status: skipped', kind: 'integer', width: 16 },
  { header: 'Academic attempts', kind: 'integer', width: 16 },
  { header: 'Vocab item count', kind: 'integer', width: 16 },
  { header: 'Feedback status', kind: 'text', width: 16 },
  { header: 'Feedback language', kind: 'text', width: 16 },
  { header: 'Overall feedback', kind: 'text', width: 60, wrap: true },
  { header: 'Unit version', kind: 'integer', width: 12 },
  { header: 'Scenario version', kind: 'integer', width: 14 },
  { header: 'Configuration version', kind: 'integer', width: 18 },
  { header: 'AI configuration version', kind: 'integer', width: 20 },
  { header: 'Rubric key', kind: 'text', width: 22 },
  { header: 'Rubric label', kind: 'text', width: 30, wrap: true },
  { header: 'Rubric version', kind: 'integer', width: 14 },
  { header: 'Formula key', kind: 'text', width: 24 },
  { header: 'Score min', kind: 'decimal', width: 12 },
  { header: 'Score max', kind: 'decimal', width: 12 },
];

const DIMENSION_COLUMNS: TableColumn[] = [
  { header: 'Session Ref', kind: 'text', width: 28 },
  { header: 'Participant Ref', kind: 'text', width: 28 },
  { header: 'Activity', kind: 'text', width: 18 },
  { header: 'Unit slug', kind: 'text', width: 18 },
  { header: 'Scenario slug', kind: 'text', width: 20 },
  { header: 'Criterion key', kind: 'text', width: 20 },
  { header: 'Criterion name', kind: 'text', width: 28, wrap: true },
  { header: 'Rating', kind: 'decimal', width: 10 },
  { header: 'Historical weight', kind: 'decimal', width: 16 },
  { header: 'Weighted score', kind: 'decimal', width: 16 },
  { header: 'Evidence status', kind: 'text', width: 16 },
  { header: 'Dimension feedback', kind: 'text', width: 60, wrap: true },
  { header: 'Rubric key', kind: 'text', width: 22 },
  { header: 'Rubric version', kind: 'integer', width: 14 },
];

const RESPONSE_COLUMNS: TableColumn[] = [
  { header: 'Session Ref', kind: 'text', width: 28 },
  { header: 'Participant Ref', kind: 'text', width: 28 },
  { header: 'Activity', kind: 'text', width: 18 },
  { header: 'Position', kind: 'integer', width: 10 },
  { header: 'Response type', kind: 'text', width: 18 },
  { header: 'Item type', kind: 'text', width: 20 },
  { header: 'Question text', kind: 'text', width: 50, wrap: true },
  { header: 'Reference text', kind: 'text', width: 50, wrap: true },
  { header: 'Submission number', kind: 'integer', width: 16 },
  { header: 'Academic attempt number', kind: 'integer', width: 20 },
  { header: 'Response status', kind: 'text', width: 18 },
  { header: 'Boolean choice', kind: 'boolean', width: 14 },
  { header: 'Comprehension result', kind: 'text', width: 18 },
  { header: 'Item score', kind: 'decimal', width: 12 },
  { header: 'Meets threshold', kind: 'boolean', width: 16 },
  { header: 'Selected', kind: 'boolean', width: 10 },
  { header: 'Item final status', kind: 'text', width: 16 },
  { header: 'Attempt feedback', kind: 'text', width: 60, wrap: true },
  { header: 'Accepted at', kind: 'datetime', width: 22 },
  { header: 'Assessed at', kind: 'datetime', width: 22 },
];

const SPEECH_COLUMNS: TableColumn[] = [
  { header: 'Session Ref', kind: 'text', width: 28 },
  { header: 'Participant Ref', kind: 'text', width: 28 },
  { header: 'Activity', kind: 'text', width: 18 },
  { header: 'Source type', kind: 'text', width: 18 },
  { header: 'Position', kind: 'integer', width: 10 },
  { header: 'Submission number', kind: 'integer', width: 16 },
  { header: 'Segment number', kind: 'integer', width: 14 },
  { header: 'Accuracy', kind: 'decimal', width: 12 },
  { header: 'Fluency', kind: 'decimal', width: 12 },
  { header: 'Completeness', kind: 'decimal', width: 14 },
  { header: 'Prosody', kind: 'decimal', width: 12 },
  { header: 'Provider pronunciation score', kind: 'decimal', width: 22 },
  { header: 'Measurement status', kind: 'text', width: 18 },
  { header: 'Locale', kind: 'text', width: 12 },
  { header: 'Assessed at', kind: 'datetime', width: 22 },
];

function timestampHeaders(
  columns: TableColumn[],
  timeZone: LecturerXlsxTimeZone,
): TableColumn[] {
  return columns.map((column) =>
    column.kind === 'datetime' || column.kind === 'date'
      ? { ...column, header: `${column.header} (${timeZone})` }
      : column,
  );
}

function buildTableSheet(
  name: string,
  columns: TableColumn[],
  data: RawValue[][],
  context: LecturerXlsxContext,
): BuiltSheet {
  const rows: SheetRow[] = [];
  const widths: number[] = [];
  const layout = appendTable(
    rows,
    widths,
    timestampHeaders(columns, context.timeZone),
    data,
    context.timeZone,
  );
  const lastColumn = layout.columns.length - 1;
  return {
    name,
    rows,
    widths,
    freezeRows: 1,
    autoFilterRef: `A1:${columnLetters(lastColumn)}${Math.max(layout.lastDataRow, 1)}`,
    orientation: 'landscape',
  };
}

function sessionRowCases(dataset: LecturerXlsxRawDataset): {
  responsesBySession: Map<string, LecturerXlsxRawResponse[]>;
  comprehensionBySession: Map<string, ComprehensionSummary>;
  vocabBySession: Map<string, VocabAggregate>;
} {
  const responsesBySession = groupBy(
    dataset.responses,
    (response) => response.sessionRef,
  );
  const comprehensionBySession = new Map<string, ComprehensionSummary>();
  const vocabBySession = new Map<string, VocabAggregate>();
  for (const [sessionRef, responses] of responsesBySession) {
    comprehensionBySession.set(sessionRef, analyzeComprehension(responses));
    vocabBySession.set(
      sessionRef,
      aggregateVocab(analyzeVocabItems(responses)),
    );
  }
  return { responsesBySession, comprehensionBySession, vocabBySession };
}

function buildSessionsSheet(
  name: string,
  input: LecturerXlsxWorkbookInput,
  sessions: LecturerXlsxRawSession[],
  allDataset: LecturerXlsxRawDataset,
): BuiltSheet {
  const { comprehensionBySession, vocabBySession } =
    sessionRowCases(allDataset);
  const rowsData: RawValue[][] = sessions.map((session) => {
    const comprehension = comprehensionBySession.get(session.sessionRef);
    const vocab = vocabBySession.get(session.sessionRef);
    const isActivity = session.activityType === 'activity';
    const isVocab = session.activityType === 'vocab_focus';
    const statusCounts = vocab?.statusCounts;
    return [
      session.sessionRef,
      session.participantRef,
      input.context.release.studentName ? session.studentName : null,
      activityLabel(session.activityType),
      session.unitSlug,
      session.unitTitle,
      session.scenarioSlug,
      session.scenarioTitle,
      session.createdAt,
      session.startedAt,
      session.endedAt,
      session.assessedAt,
      session.durationSeconds,
      session.interactionStatus,
      session.endReason,
      session.assessmentStatus,
      session.finalScore,
      session.weightedMean,
      session.cefrLevel,
      isActivity ? session.questionCount : null,
      isActivity ? session.acceptedCount : null,
      isActivity ? (comprehension?.correct ?? 0) : null,
      isActivity ? (comprehension?.incorrect ?? 0) : null,
      isVocab ? (statusCounts?.pending ?? 0) : null,
      isVocab ? (statusCounts?.in_progress ?? 0) : null,
      isVocab ? (statusCounts?.passed ?? 0) : null,
      isVocab ? (statusCounts?.exhausted ?? 0) : null,
      isVocab ? (statusCounts?.failed ?? 0) : null,
      isVocab ? (statusCounts?.skipped ?? 0) : null,
      isVocab ? (vocab?.academicAttempts ?? 0) : null,
      isVocab ? session.vocabItemCount : null,
      session.feedbackStatus,
      feedbackLanguageDisplay(session.feedbackLanguage),
      session.feedback,
      session.unitVersion,
      session.scenarioVersion,
      session.configurationVersion,
      session.aiConfigurationVersion,
      session.rubricKey,
      session.rubricLabel,
      session.rubricVersion,
      session.formulaKey,
      session.scoreMin,
      session.scoreMax,
    ];
  });
  return buildTableSheet(name, SESSION_COLUMNS, rowsData, input.context);
}

function buildDimensionsSheet(
  name: string,
  input: LecturerXlsxWorkbookInput,
  dimensions: LecturerXlsxRawDimension[],
): BuiltSheet {
  const rows: RawValue[][] = dimensions.map((dimension) => [
    dimension.sessionRef,
    dimension.participantRef,
    activityLabel(dimension.activityType),
    dimension.unitSlug,
    dimension.scenarioSlug,
    dimension.criterionKey,
    dimension.criterionLabel,
    dimension.evidenceStatus === 'rated' ? dimension.rating : null,
    dimension.historicalWeight,
    dimension.evidenceStatus === 'rated' ? dimension.weightedScore : null,
    dimension.evidenceStatus,
    dimension.feedback,
    dimension.rubricKey,
    dimension.rubricVersion,
  ]);
  return buildTableSheet(name, DIMENSION_COLUMNS, rows, input.context);
}

function buildResponsesSheet(
  name: string,
  input: LecturerXlsxWorkbookInput,
  responses: LecturerXlsxRawResponse[],
): BuiltSheet {
  const rows: RawValue[][] = responses.map((response) => {
    // Comprehension is only valid on an accepted Boolean submission; accepted
    // audio is never treated as a correct answer.
    const comprehensionResult =
      response.responseStatus === 'accepted' && response.booleanValue !== null
        ? response.comprehensionResult
        : null;
    return [
      response.sessionRef,
      response.participantRef,
      activityLabel(response.activityType),
      response.position,
      response.responseType,
      response.itemType,
      input.context.release.questionText ? response.questionText : null,
      response.referenceText,
      response.submissionNo,
      response.academicAttemptNo,
      response.responseStatus,
      response.booleanValue,
      comprehensionResult,
      response.itemScore,
      response.meetsThreshold,
      response.selected,
      response.itemFinalStatus,
      response.feedback,
      response.acceptedAt,
      response.assessedAt,
    ];
  });
  return buildTableSheet(name, RESPONSE_COLUMNS, rows, input.context);
}

function buildSpeechMetricsSheet(
  name: string,
  input: LecturerXlsxWorkbookInput,
  metrics: LecturerXlsxRawSpeechMetric[],
): BuiltSheet {
  const rows: RawValue[][] = metrics.map((metric) => [
    metric.sessionRef,
    metric.participantRef,
    activityLabel(metric.activityType),
    metric.sourceType,
    metric.position,
    metric.submissionNo,
    metric.segmentNo,
    metric.accuracyScore,
    metric.fluencyScore,
    metric.completenessScore,
    metric.prosodyScore,
    metric.pronunciationScore,
    metric.measurementStatus,
    metric.locale,
    metric.assessedAt,
  ]);
  return buildTableSheet(name, SPEECH_COLUMNS, rows, input.context);
}

// ---------------------------------------------------------------------------
// 02 Student Summary
// ---------------------------------------------------------------------------

const STUDENT_SUMMARY_COLUMNS: TableColumn[] = [
  { header: 'Participant Ref', kind: 'text', width: 28 },
  { header: 'Student name', kind: 'text', width: 22, wrap: true },
  { header: 'Activity', kind: 'text', width: 18 },
  { header: 'Sessions', kind: 'integer', width: 10 },
  { header: 'Interaction: created', kind: 'integer', width: 14 },
  { header: 'Interaction: active', kind: 'integer', width: 14 },
  { header: 'Interaction: interrupted', kind: 'integer', width: 16 },
  { header: 'Interaction: finished', kind: 'integer', width: 16 },
  { header: 'Interaction: failed', kind: 'integer', width: 14 },
  { header: 'Interaction: cancelled', kind: 'integer', width: 16 },
  { header: 'Assessment: pending', kind: 'integer', width: 14 },
  { header: 'Assessment: processing', kind: 'integer', width: 16 },
  { header: 'Assessment: completed', kind: 'integer', width: 16 },
  { header: 'Assessment: withheld', kind: 'integer', width: 16 },
  { header: 'Assessment: failed', kind: 'integer', width: 14 },
  { header: 'Assessment: not applicable', kind: 'integer', width: 18 },
  { header: 'Assessment: not recorded', kind: 'integer', width: 18 },
  { header: 'Scored N', kind: 'integer', width: 10 },
  { header: 'Score scale', kind: 'text', width: 14 },
  { header: 'Mean', kind: 'decimal', width: 12 },
  { header: 'Median', kind: 'decimal', width: 12 },
  { header: 'Min', kind: 'decimal', width: 10 },
  { header: 'Max', kind: 'decimal', width: 10 },
  { header: 'Sample SD', kind: 'decimal', width: 12 },
  { header: 'Total duration (s)', kind: 'duration', width: 16 },
  { header: 'Average duration (s)', kind: 'duration', width: 18 },
  { header: 'Duration N', kind: 'integer', width: 12 },
  { header: 'First activity date', kind: 'date', width: 16 },
  { header: 'Last activity date', kind: 'date', width: 16 },
  { header: 'Boolean correct', kind: 'integer', width: 14 },
  { header: 'Boolean incorrect', kind: 'integer', width: 14 },
  { header: 'Boolean N', kind: 'integer', width: 10 },
  { header: 'Comprehension accuracy', kind: 'percent', width: 16 },
  { header: 'Pronunciation measurements', kind: 'integer', width: 18 },
  { header: 'Pronunciation valid', kind: 'integer', width: 16 },
  { header: 'Pronunciation insufficient', kind: 'integer', width: 18 },
  {
    header: 'Pronunciation technical failed',
    kind: 'integer',
    width: 20,
  },
  { header: 'Graded items N', kind: 'integer', width: 12 },
  { header: 'Passed items N', kind: 'integer', width: 12 },
  { header: 'Item pass rate', kind: 'percent', width: 14 },
  { header: 'Attempted items N', kind: 'integer', width: 14 },
  { header: 'Average academic attempts', kind: 'decimal', width: 18 },
];

// ---------------------------------------------------------------------------
// 01 Overview (bulk)
// ---------------------------------------------------------------------------

const DEFINITION_ROWS: RawValue[][] = [
  [
    'Eligible sessions',
    'Sessions returned by the bulk projection after authorization, eligibility and filters.',
    'No denominator.',
  ],
  [
    'Unique participants',
    'Distinct participant refs across eligible sessions.',
    'No denominator.',
  ],
  [
    'Interaction status counts',
    'Sessions counted once by their stored interaction status.',
    'All eligible sessions.',
  ],
  [
    'Assessment status counts',
    'Sessions counted once by stored assessment status; null assessment rows appear under "not recorded". Cancelled interaction is never treated as an assessment failure.',
    'All eligible sessions.',
  ],
  [
    'Scored N',
    'Sessions with assessment status completed and a non-null stored final score.',
    'No denominator.',
  ],
  [
    'Score statistics',
    'Mean, median, min, max and sample standard deviation (N−1) of stored final scores. Overview rows are grouped by activity, rubric key/version, formula key and score scale; different scales or rubric contexts are never pooled. Student Summary keeps one row per participant × activity; when that row spans more than one score context (activity, rubric key/version, formula key or score scale), mean/median/min/max/sample SD stay blank and the score scale cell shows "Mixed (not pooled)" while counts, durations and non-score metrics are kept. Sample SD is blank for N<2.',
    'Scored N for the same row.',
  ],
  [
    'Duration N / average duration',
    'Sessions with a non-null stored durationSeconds; average is the arithmetic mean of those durations.',
    'Duration N.',
  ],
  [
    'CEFR counts',
    'Completed sessions with a stored non-null estimated CEFR level, counted by level.',
    'CEFR total column.',
  ],
  [
    'Dimension means',
    'Mean of stored criterion ratings for evidence status "rated" from completed assessments, grouped by activity, criterion key/name and rubric key/version. NE, not applicable, non-rated and withheld criteria are excluded.',
    'Rated N for the same criterion.',
  ],
  [
    'Comprehension accuracy',
    'Accepted graded Boolean Catch the Point items with a stored comprehension result; correct divided by correct + incorrect. Accepted audio is not treated as correct and missing comprehension stays blank.',
    'Comprehension N (correct + incorrect).',
  ],
  [
    'Vocabulary item pass rate',
    'Terminal graded Language Boost items (stored final status passed, exhausted or failed) counted once using the stored selected attempt meetsThreshold result; skipped items and items without a selected graded attempt are excluded.',
    'Graded items N for the same activity.',
  ],
  [
    'First-attempt pass rate',
    'First graded academic attempt per attempted Language Boost item (lowest stored academicAttemptNo with response status assessed) where meetsThreshold is true.',
    'First-attempt N (items with at least one graded academic attempt).',
  ],
  [
    'Average academic attempts',
    'Sum of graded academic attempts (response status assessed with a stored academic attempt number) divided by attempted items. Technical failures, rejected and insufficient-evidence attempts are excluded.',
    'Attempted items N.',
  ],
  [
    'Boolean counts and accuracy',
    'Accepted graded Boolean items by stored comprehension result; accuracy is correct / (correct + incorrect). Boolean false is preserved and never treated as blank.',
    'Boolean N (correct + incorrect).',
  ],
  [
    'Pronunciation counts',
    'Number of stored speech measurements grouped by measurement status (valid, insufficient, technical_failed).',
    'No denominator; counts sum to measurements.',
  ],
  [
    'Blank rules',
    'Null, NE, withheld, missing and empty-denominator metrics stay blank. Zero and false are preserved. End reason is never used to infer objective completion or assessment status.',
    'Per metric above.',
  ],
];

function filterRows(filters: LecturerXlsxAppliedFilters): RawValue[][] {
  const notApplied = 'Not applied';
  return [
    ['Unit slug', filters.unitSlug ?? notApplied],
    ['Scenario slug', filters.scenarioSlug ?? notApplied],
    [
      'Activity type',
      filters.activityType === null
        ? notApplied
        : `${activityLabel(filters.activityType)} (${filters.activityType})`,
    ],
    ['From (ISO instant)', filters.from ?? notApplied],
    ['To (exclusive ISO instant)', filters.to ?? notApplied],
    ['Interaction status', filters.interactionStatus ?? notApplied],
    ['Assessment status', filters.assessmentStatus ?? notApplied],
    ['Student filter', filters.studentFilterApplied ? 'Applied' : notApplied],
    ['Search filter', filters.searchApplied ? 'Applied' : notApplied],
  ];
}

function buildOverviewSheet(input: LecturerXlsxWorkbookInput): BuiltSheet {
  const { context, dataset } = input;
  const rows: SheetRow[] = [];
  const widths: number[] = [];
  const sessions = dataset.sessions;
  const uniqueParticipants = new Set(
    sessions.map((session) => session.participantRef),
  ).size;

  rows.push({
    cells: [{ s: STYLE.title, t: 's', v: 'i-serve · Lecturer Excel Export' }],
    height: 26,
  });
  rows.push({
    cells: [
      {
        s: STYLE.subtitle,
        t: 's',
        v: '01 Overview — English bulk workbook',
      },
    ],
  });
  appendBlankRow(rows);

  appendKeyValueRow(
    rows,
    `Exported at (${context.timeZone})`,
    'datetime',
    context.exportedAt,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Time zone',
    'text',
    `${context.timeZone} (${TIME_ZONE_LABELS[context.timeZone]})`,
    context.timeZone,
  );
  appendKeyValueRow(rows, 'Scope', 'text', 'Bulk', context.timeZone);
  appendKeyValueRow(
    rows,
    'Eligible sessions',
    'integer',
    sessions.length,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Unique participants',
    'integer',
    uniqueParticipants,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Student name release',
    'text',
    context.release.studentName ? 'Released' : 'Withheld',
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Question text release',
    'text',
    context.release.questionText ? 'Released' : 'Withheld',
    context.timeZone,
  );
  appendBlankRow(rows);

  appendSection(rows, 'Applied filters (safe echo)', 6);
  const filterLayout = appendTable(
    rows,
    widths,
    [
      { header: 'Filter', kind: 'text', width: 26 },
      { header: 'Applied value', kind: 'text', width: 26 },
    ],
    filterRows(context.filters),
    context.timeZone,
  );
  void filterLayout;
  appendBlankRow(rows);

  // Per-activity status and duration overview.
  appendSection(rows, 'Activity overview', 10);
  const activityColumns: TableColumn[] = [
    { header: 'Activity', kind: 'text', width: 20 },
    { header: 'Sessions', kind: 'integer', width: 10 },
    { header: 'Unique participants', kind: 'integer', width: 16 },
    ...INTERACTION_STATUSES.map((status): TableColumn => ({
      header: `Interaction: ${status}`,
      kind: 'integer',
      width: 14,
    })),
    ...ASSESSMENT_STATUSES.map((status): TableColumn => ({
      header: `Assessment: ${status}`,
      kind: 'integer',
      width: 16,
    })),
    { header: 'Assessment: not recorded', kind: 'integer', width: 18 },
    { header: 'Duration N', kind: 'integer', width: 12 },
    { header: 'Average duration (s)', kind: 'duration', width: 18 },
  ];
  const activityRows: RawValue[][] = ACTIVITY_ORDER.map((activityType) => {
    const activitySessions = sessions.filter(
      (session) => session.activityType === activityType,
    );
    const interaction = countStatuses(
      activitySessions.map((session) => session.interactionStatus),
      INTERACTION_STATUSES,
    );
    const assessment = countStatuses(
      activitySessions.map((session) => session.assessmentStatus),
      ASSESSMENT_STATUSES,
    );
    const duration = summarizeDurations(activitySessions);
    return [
      activityLabel(activityType),
      activitySessions.length,
      new Set(activitySessions.map((session) => session.participantRef)).size,
      ...INTERACTION_STATUSES.map((status) => interaction.counts[status]),
      ...ASSESSMENT_STATUSES.map((status) => assessment.counts[status]),
      assessment.notRecorded,
      duration.n,
      duration.average,
    ];
  });
  appendTable(rows, widths, activityColumns, activityRows, context.timeZone);
  appendBlankRow(rows);

  // Score statistics grouped by compatible rubric/scale context.
  appendSection(rows, 'Score statistics by activity and score scale', 10);
  const scoreGroups = new Map<
    string,
    { sessions: LecturerXlsxRawSession[]; values: number[] }
  >();
  for (const session of sessions) {
    const score = sessionScore(session);
    if (!score) continue;
    const key = scoreContextKey(session);
    const bucket = scoreGroups.get(key);
    if (bucket) {
      bucket.sessions.push(session);
      bucket.values.push(score.value);
    } else {
      scoreGroups.set(key, {
        sessions: [session],
        values: [score.value],
      });
    }
  }
  const orderedScoreGroups = [...scoreGroups.values()].sort((a, b) => {
    const first = a.sessions[0];
    const second = b.sessions[0];
    return (
      activitySortIndex(first.activityType) -
        activitySortIndex(second.activityType) ||
      (first.rubricKey ?? '').localeCompare(second.rubricKey ?? '') ||
      (first.rubricVersion ?? 0) - (second.rubricVersion ?? 0) ||
      (first.formulaKey ?? '').localeCompare(second.formulaKey ?? '') ||
      scaleDisplay(first.scoreMin, first.scoreMax).localeCompare(
        scaleDisplay(second.scoreMin, second.scoreMax),
      )
    );
  });
  const activityGroupCounts = new Map<LecturerXlsxActivityType, number>();
  for (const group of orderedScoreGroups) {
    const activityType = group.sessions[0].activityType;
    activityGroupCounts.set(
      activityType,
      (activityGroupCounts.get(activityType) ?? 0) + 1,
    );
  }
  const scoreColumns: TableColumn[] = [
    { header: 'Activity', kind: 'text', width: 30 },
    { header: 'Rubric key', kind: 'text', width: 22 },
    { header: 'Rubric label', kind: 'text', width: 28, wrap: true },
    { header: 'Rubric version', kind: 'integer', width: 14 },
    { header: 'Formula key', kind: 'text', width: 22 },
    { header: 'Score scale', kind: 'text', width: 14 },
    { header: 'Scored N', kind: 'integer', width: 10 },
    { header: 'Mean', kind: 'decimal', width: 12 },
    { header: 'Median', kind: 'decimal', width: 12 },
    { header: 'Min', kind: 'decimal', width: 10 },
    { header: 'Max', kind: 'decimal', width: 10 },
    { header: 'Sample SD', kind: 'decimal', width: 12 },
  ];
  const scoreRowsData: RawValue[][] = [];
  const chartCategoryLabels: string[] = [];
  const chartMeanValues: string[] = [];
  for (const group of orderedScoreGroups) {
    const representative = group.sessions[0];
    const stats = computeNumericStats(group.values);
    const scale = scaleDisplay(
      representative.scoreMin,
      representative.scoreMax,
    );
    const multipleGroups =
      (activityGroupCounts.get(representative.activityType) ?? 0) > 1;
    const activityText = multipleGroups
      ? `${activityLabel(representative.activityType)} (${representative.rubricKey ?? 'no rubric'} v${representative.rubricVersion ?? '—'}; ${scale})`
      : activityLabel(representative.activityType);
    const meanLexical = formatComputedDecimal(stats.mean);
    scoreRowsData.push([
      activityText,
      representative.rubricKey,
      representative.rubricLabel,
      representative.rubricVersion,
      representative.formulaKey,
      scale,
      stats.n,
      meanLexical,
      formatComputedDecimal(stats.median),
      formatComputedDecimal(stats.min),
      formatComputedDecimal(stats.max),
      formatComputedDecimal(stats.sampleSd),
    ]);
    if (meanLexical !== null) {
      chartCategoryLabels.push(activityText);
      chartMeanValues.push(meanLexical);
    }
  }
  const scoreLayout = appendTable(
    rows,
    widths,
    scoreColumns,
    scoreRowsData,
    context.timeZone,
  );
  const scoreActivityColumn = findColumn(scoreLayout, 'Activity');
  const scoreMeanColumn = findColumn(scoreLayout, 'Mean');
  appendBlankRow(rows);

  // CEFR level counts.
  appendSection(rows, 'CEFR level counts', 10);
  const cefrColumns: TableColumn[] = [
    { header: 'CEFR level', kind: 'text', width: 12 },
    ...ACTIVITY_ORDER.map((activityType): TableColumn => ({
      header: activityLabel(activityType),
      kind: 'integer',
      width: 16,
    })),
    { header: 'Total', kind: 'integer', width: 10 },
  ];
  const cefrCounts = new Map<string, number>();
  for (const session of sessions) {
    if (
      session.assessmentStatus !== 'completed' ||
      session.cefrLevel === null
    ) {
      continue;
    }
    const key = `${session.activityType}\u0000${session.cefrLevel}`;
    cefrCounts.set(key, (cefrCounts.get(key) ?? 0) + 1);
  }
  const cefrRowsData: RawValue[][] = CEFR_LEVELS.map((level) => {
    const perActivity = ACTIVITY_ORDER.map(
      (activityType) => cefrCounts.get(`${activityType}\u0000${level}`) ?? 0,
    );
    return [
      level,
      ...perActivity,
      perActivity.reduce((sum, value) => sum + value, 0),
    ];
  });
  cefrRowsData.push([
    'Total',
    ...ACTIVITY_ORDER.map((_, index) =>
      cefrRowsData.reduce(
        (sum, row) =>
          sum +
          (typeof row[index + 1] === 'number' ? (row[index + 1] as number) : 0),
        0,
      ),
    ),
    cefrRowsData.reduce(
      (sum, row) =>
        sum +
        (typeof row[row.length - 1] === 'number'
          ? (row[row.length - 1] as number)
          : 0),
      0,
    ),
  ]);
  const cefrLayout = appendTable(
    rows,
    widths,
    cefrColumns,
    cefrRowsData,
    context.timeZone,
  );
  const cefrLevelColumn = findColumn(cefrLayout, 'CEFR level');
  const cefrTotalColumn = findColumn(cefrLayout, 'Total');
  const cefrTotalValues = CEFR_LEVELS.map((_, index) =>
    String(cefrRowsData[index][cefrRowsData[index].length - 1] ?? 0),
  );
  appendBlankRow(rows);

  // Dimension means (completed assessments only, rated criteria only).
  appendSection(rows, 'Dimension means', 10);
  const dimensionColumns: TableColumn[] = [
    { header: 'Activity', kind: 'text', width: 18 },
    { header: 'Criterion key', kind: 'text', width: 20 },
    { header: 'Criterion name', kind: 'text', width: 28, wrap: true },
    { header: 'Rubric key', kind: 'text', width: 22 },
    { header: 'Rubric version', kind: 'integer', width: 14 },
    { header: 'Rated N', kind: 'integer', width: 10 },
    { header: 'Mean rating', kind: 'decimal', width: 12 },
  ];
  const sessionByRef = new Map(
    sessions.map((session) => [session.sessionRef, session]),
  );
  const dimensionGroups = new Map<
    string,
    {
      activityType: LecturerXlsxActivityType;
      criterionKey: string;
      criterionLabel: string;
      rubricKey: string | null;
      rubricVersion: number | null;
      values: number[];
    }
  >();
  for (const dimension of dataset.dimensions) {
    const session = sessionByRef.get(dimension.sessionRef);
    if (!session || session.assessmentStatus !== 'completed') continue;
    if (dimension.evidenceStatus !== 'rated') continue;
    const rating = parseDecimal(dimension.rating);
    if (rating === null) continue;
    const key = [
      dimension.activityType,
      dimension.criterionKey,
      dimension.criterionLabel,
      dimension.rubricKey ?? '',
      dimension.rubricVersion === null ? '' : String(dimension.rubricVersion),
    ].join('\u0000');
    const bucket = dimensionGroups.get(key);
    if (bucket) bucket.values.push(rating);
    else {
      dimensionGroups.set(key, {
        activityType: dimension.activityType,
        criterionKey: dimension.criterionKey,
        criterionLabel: dimension.criterionLabel,
        rubricKey: dimension.rubricKey,
        rubricVersion: dimension.rubricVersion,
        values: [rating],
      });
    }
  }
  const dimensionRowsData: RawValue[][] = [...dimensionGroups.values()]
    .sort(
      (a, b) =>
        activitySortIndex(a.activityType) - activitySortIndex(b.activityType) ||
        a.criterionKey.localeCompare(b.criterionKey) ||
        (a.rubricKey ?? '').localeCompare(b.rubricKey ?? '') ||
        (a.rubricVersion ?? 0) - (b.rubricVersion ?? 0),
    )
    .map((group) => {
      const stats = computeNumericStats(group.values);
      return [
        activityLabel(group.activityType),
        group.criterionKey,
        group.criterionLabel,
        group.rubricKey,
        group.rubricVersion,
        stats.n,
        formatComputedDecimal(stats.mean),
      ];
    });
  appendTable(
    rows,
    widths,
    dimensionColumns,
    dimensionRowsData,
    context.timeZone,
  );
  appendBlankRow(rows);

  // Comprehension accuracy (Catch the Point).
  appendSection(rows, 'Comprehension accuracy (Catch the Point)', 10);
  const comprehension = analyzeComprehension(
    dataset.responses.filter(
      (response) => response.activityType === 'activity',
    ),
  );
  appendTable(
    rows,
    widths,
    [
      { header: 'Activity', kind: 'text', width: 20 },
      { header: 'Accepted Boolean correct', kind: 'integer', width: 18 },
      { header: 'Accepted Boolean incorrect', kind: 'integer', width: 20 },
      { header: 'Comprehension N', kind: 'integer', width: 16 },
      { header: 'Comprehension accuracy', kind: 'percent', width: 18 },
    ],
    [
      [
        activityLabel('activity'),
        comprehension.correct,
        comprehension.incorrect,
        comprehension.n,
        comprehension.accuracy,
      ],
    ],
    context.timeZone,
  );
  appendBlankRow(rows);

  // Vocabulary item outcomes (Language Boost).
  appendSection(rows, 'Vocabulary item outcomes (Language Boost)', 10);
  const vocab = aggregateVocab(
    analyzeVocabItems(
      dataset.responses.filter(
        (response) => response.activityType === 'vocab_focus',
      ),
    ),
  );
  appendTable(
    rows,
    widths,
    [
      { header: 'Activity', kind: 'text', width: 20 },
      { header: 'Graded items N', kind: 'integer', width: 12 },
      { header: 'Passed items N', kind: 'integer', width: 12 },
      { header: 'Not passed items N', kind: 'integer', width: 14 },
      { header: 'Item pass rate', kind: 'percent', width: 14 },
      { header: 'First-attempt N', kind: 'integer', width: 14 },
      { header: 'First-attempt passed N', kind: 'integer', width: 16 },
      { header: 'First-attempt pass rate', kind: 'percent', width: 16 },
      { header: 'Attempted items N', kind: 'integer', width: 14 },
      { header: 'Academic attempts', kind: 'integer', width: 14 },
      { header: 'Average academic attempts', kind: 'decimal', width: 18 },
    ],
    [
      [
        activityLabel('vocab_focus'),
        vocab.terminalGradedN,
        vocab.terminalPassedN,
        vocab.terminalNotPassedN,
        vocab.itemPassRate,
        vocab.firstAttemptN,
        vocab.firstAttemptPassedN,
        vocab.firstAttemptPassRate,
        vocab.attemptedItemsN,
        vocab.academicAttempts,
        vocab.averageAcademicAttempts,
      ],
    ],
    context.timeZone,
  );
  appendBlankRow(rows);

  // Metric definitions and denominators.
  appendSection(rows, 'Metric definitions and denominators', 10);
  appendTable(
    rows,
    widths,
    [
      { header: 'Metric', kind: 'text', width: 24, wrap: true },
      { header: 'Definition', kind: 'text', width: 28, wrap: true },
      { header: 'Denominator / N', kind: 'text', width: 24, wrap: true },
    ],
    DEFINITION_ROWS,
    context.timeZone,
  );
  appendBlankRow(rows);

  // Native charts only when their prerequisites hold.
  const charts: ChartSpec[] = [];
  const hasScoreChart = chartMeanValues.length > 0;
  const hasCefrChart = cefrTotalValues.some((value) => Number(value) > 0);
  if (hasScoreChart || hasCefrChart) {
    appendSection(rows, 'Charts', 10);
    appendBlankRow(rows);
  }
  let chartColumn = 0;
  if (hasScoreChart) {
    charts.push({
      title: 'Mean score by activity',
      seriesName: 'Mean score',
      categories: chartCategoryLabels,
      values: chartMeanValues,
      categoryFormula: tableRange(
        '01 Overview',
        scoreActivityColumn.index,
        scoreLayout.firstDataRow,
        scoreLayout.lastDataRow,
      ),
      valueFormula: tableRange(
        '01 Overview',
        scoreMeanColumn.index,
        scoreLayout.firstDataRow,
        scoreLayout.lastDataRow,
      ),
      anchorCol: chartColumn,
      anchorRow: rows.length,
      colorHex: CHART_FUCHSIA,
    });
    chartColumn += 10;
  }
  if (hasCefrChart) {
    charts.push({
      title: 'CEFR counts',
      seriesName: 'Sessions',
      categories: [...CEFR_LEVELS],
      values: cefrTotalValues,
      categoryFormula: tableRange(
        '01 Overview',
        cefrLevelColumn.index,
        cefrLayout.firstDataRow,
        cefrLayout.firstDataRow + CEFR_LEVELS.length - 1,
      ),
      valueFormula: tableRange(
        '01 Overview',
        cefrTotalColumn.index,
        cefrLayout.firstDataRow,
        cefrLayout.firstDataRow + CEFR_LEVELS.length - 1,
      ),
      anchorCol: chartColumn,
      anchorRow: rows.length,
      colorHex: CHART_COBALT,
    });
  }
  return {
    name: '01 Overview',
    rows,
    widths: [
      30, 28, 20, 16, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14,
    ],
    orientation: 'landscape',
    charts: charts.length > 0 ? charts : undefined,
  };
}

// ---------------------------------------------------------------------------
// 02 Student Summary builder
// ---------------------------------------------------------------------------

function buildStudentSummarySheet(
  input: LecturerXlsxWorkbookInput,
): BuiltSheet {
  const { context, dataset } = input;
  const groupMap = new Map<
    string,
    {
      participantRef: string;
      activityType: LecturerXlsxActivityType;
      sessions: LecturerXlsxRawSession[];
    }
  >();
  for (const session of dataset.sessions) {
    const key = `${session.participantRef}\u0000${session.activityType}`;
    const existing = groupMap.get(key);
    if (existing) existing.sessions.push(session);
    else {
      groupMap.set(key, {
        participantRef: session.participantRef,
        activityType: session.activityType,
        sessions: [session],
      });
    }
  }
  const responsesByParticipantActivity = groupBy(
    dataset.responses,
    (response) => `${response.participantRef}\u0000${response.activityType}`,
  );
  const speechByParticipantActivity = groupBy(
    dataset.speechMetrics,
    (metric) => `${metric.participantRef}\u0000${metric.activityType}`,
  );
  const groups = [...groupMap.entries()].sort(([, a], [, b]) => {
    if (a.participantRef !== b.participantRef) {
      return a.participantRef < b.participantRef ? -1 : 1;
    }
    return (
      activitySortIndex(a.activityType) - activitySortIndex(b.activityType)
    );
  });
  const rowsData: RawValue[][] = groups.map(([key, group]) => {
    const { participantRef, activityType, sessions } = group;
    const isActivity = activityType === 'activity';
    const isVocab = activityType === 'vocab_focus';
    const interaction = countStatuses(
      sessions.map((session) => session.interactionStatus),
      INTERACTION_STATUSES,
    );
    const assessment = countStatuses(
      sessions.map((session) => session.assessmentStatus),
      ASSESSMENT_STATUSES,
    );
    const scores = sessions
      .map(sessionScore)
      .filter(
        (score): score is { value: number; raw: string } => score !== null,
      );
    const scoreContextKeys = new Set(
      sessions
        .filter((session) => sessionScore(session) !== null)
        .map(scoreContextKey),
    );
    const scoreCompatible = scoreContextKeys.size <= 1;
    const stats = scoreCompatible
      ? computeNumericStats(scores.map((score) => score.value))
      : {
          n: scores.length,
          mean: null,
          median: null,
          min: null,
          max: null,
          sampleSd: null,
        };
    const firstSessionWithScore = sessions.find(
      (session) => sessionScore(session) !== null,
    );
    const scoreScaleLabel =
      scores.length === 0
        ? null
        : !scoreCompatible
          ? 'Mixed (not pooled)'
          : scaleDisplay(
              firstSessionWithScore?.scoreMin ?? null,
              firstSessionWithScore?.scoreMax ?? null,
            );
    const duration = summarizeDurations(sessions);
    const bounds = dateBounds(sessions);
    const responses = responsesByParticipantActivity.get(key) ?? [];
    const comprehension = analyzeComprehension(responses);
    const speech = summarizeSpeech(speechByParticipantActivity.get(key) ?? []);
    const vocab = aggregateVocab(analyzeVocabItems(responses));
    const studentName = context.release.studentName
      ? (sessions.find((session) => session.studentName !== null)
          ?.studentName ?? null)
      : null;
    return [
      participantRef,
      studentName,
      activityLabel(activityType),
      sessions.length,
      ...INTERACTION_STATUSES.map((status) => interaction.counts[status]),
      ...ASSESSMENT_STATUSES.map((status) => assessment.counts[status]),
      assessment.notRecorded,
      stats.n,
      scoreScaleLabel,
      formatComputedDecimal(stats.mean),
      formatComputedDecimal(stats.median),
      formatComputedDecimal(stats.min),
      formatComputedDecimal(stats.max),
      formatComputedDecimal(stats.sampleSd),
      duration.total,
      duration.average,
      duration.n,
      bounds.first,
      bounds.last,
      isActivity ? comprehension.correct : null,
      isActivity ? comprehension.incorrect : null,
      isActivity ? comprehension.n : null,
      isActivity ? comprehension.accuracy : null,
      speech.total,
      speech.valid,
      speech.insufficient,
      speech.technicalFailed,
      isVocab ? vocab.terminalGradedN : null,
      isVocab ? vocab.terminalPassedN : null,
      isVocab ? vocab.itemPassRate : null,
      isVocab ? vocab.attemptedItemsN : null,
      isVocab ? vocab.averageAcademicAttempts : null,
    ];
  });
  return buildTableSheet(
    '02 Student Summary',
    STUDENT_SUMMARY_COLUMNS,
    rowsData,
    context,
  );
}

// ---------------------------------------------------------------------------
// 01 Session Summary (detail, vertical)
// ---------------------------------------------------------------------------

function buildDetailSummarySheet(
  name: string,
  input: LecturerXlsxWorkbookInput,
): BuiltSheet {
  const { context, dataset } = input;
  const allSessions = dataset.sessions;
  const session = allSessions[0] ?? null;
  const sessionRef = session?.sessionRef ?? null;
  const dimensions = dataset.dimensions.filter(
    (dimension) => dimension.sessionRef === sessionRef,
  );
  const responses = dataset.responses.filter(
    (response) => response.sessionRef === sessionRef,
  );
  const speechMetrics = dataset.speechMetrics.filter(
    (metric) => metric.sessionRef === sessionRef,
  );
  const rows: SheetRow[] = [];
  rows.push({
    cells: [{ s: STYLE.title, t: 's', v: 'i-serve · Session Summary' }],
    height: 26,
  });
  rows.push({
    cells: [
      {
        s: STYLE.subtitle,
        t: 's',
        v: '01 Session Summary — single authorized session',
      },
    ],
  });
  appendBlankRow(rows);

  appendSection(rows, 'Export context', 2);
  appendKeyValueRow(
    rows,
    `Exported at (${context.timeZone})`,
    'datetime',
    context.exportedAt,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Time zone',
    'text',
    `${context.timeZone} (${TIME_ZONE_LABELS[context.timeZone]})`,
    context.timeZone,
  );
  appendKeyValueRow(rows, 'Scope', 'text', 'Detail', context.timeZone);
  appendKeyValueRow(
    rows,
    'Student name release',
    'text',
    context.release.studentName ? 'Released' : 'Withheld',
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Question text release',
    'text',
    context.release.questionText ? 'Released' : 'Withheld',
    context.timeZone,
  );
  appendBlankRow(rows);

  if (session === null) {
    appendSection(rows, 'Session', 2);
    appendKeyValueRow(
      rows,
      'Session Ref',
      'text',
      'No session supplied',
      context.timeZone,
    );
    return {
      name,
      rows,
      widths: [34, 60],
      orientation: 'portrait',
    };
  }

  appendSection(rows, 'Session identity', 2);
  appendKeyValueRow(
    rows,
    'Session Ref',
    'text',
    session.sessionRef,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Participant Ref',
    'text',
    session.participantRef,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Student name',
    'text',
    context.release.studentName ? session.studentName : null,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Activity',
    'text',
    activityLabel(session.activityType),
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Unit slug',
    'text',
    session.unitSlug,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Unit title',
    'text',
    session.unitTitle,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Unit version',
    'integer',
    session.unitVersion,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Scenario slug',
    'text',
    session.scenarioSlug,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Scenario title',
    'text',
    session.scenarioTitle,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Scenario version',
    'integer',
    session.scenarioVersion,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Configuration version',
    'integer',
    session.configurationVersion,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'AI configuration version',
    'integer',
    session.aiConfigurationVersion,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Rubric key',
    'text',
    session.rubricKey,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Rubric label',
    'text',
    session.rubricLabel,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Rubric version',
    'integer',
    session.rubricVersion,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Formula key',
    'text',
    session.formulaKey,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Score min',
    'decimal',
    session.scoreMin,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Score max',
    'decimal',
    session.scoreMax,
    context.timeZone,
  );
  appendBlankRow(rows);

  appendSection(rows, 'Status and timing', 2);
  appendKeyValueRow(
    rows,
    'Interaction status',
    'text',
    session.interactionStatus,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'End reason',
    'text',
    session.endReason,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Assessment status',
    'text',
    session.assessmentStatus,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Feedback status',
    'text',
    session.feedbackStatus,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Feedback language',
    'text',
    feedbackLanguageDisplay(session.feedbackLanguage),
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    `Created at (${context.timeZone})`,
    'datetime',
    session.createdAt,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    `Started at (${context.timeZone})`,
    'datetime',
    session.startedAt,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    `Ended at (${context.timeZone})`,
    'datetime',
    session.endedAt,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    `Assessed at (${context.timeZone})`,
    'datetime',
    session.assessedAt,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Duration (s)',
    'duration',
    session.durationSeconds,
    context.timeZone,
  );
  appendBlankRow(rows);

  appendSection(rows, 'Scores', 2);
  appendKeyValueRow(
    rows,
    'Final score',
    'decimal',
    session.finalScore,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Weighted mean',
    'decimal',
    session.weightedMean,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Estimated CEFR',
    'text',
    session.cefrLevel,
    context.timeZone,
  );
  appendBlankRow(rows);

  appendSection(rows, 'Applicable counts', 2);
  if (session.activityType === 'activity') {
    const comprehension = analyzeComprehension(responses);
    appendKeyValueRow(
      rows,
      'Question count',
      'integer',
      session.questionCount,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'Accepted count',
      'integer',
      session.acceptedCount,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'Accepted Boolean correct',
      'integer',
      comprehension.correct,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'Accepted Boolean incorrect',
      'integer',
      comprehension.incorrect,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'Comprehension N',
      'integer',
      comprehension.n,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'Comprehension accuracy',
      'percent',
      comprehension.accuracy,
      context.timeZone,
    );
  }
  if (session.activityType === 'vocab_focus') {
    const vocab = aggregateVocab(analyzeVocabItems(responses));
    appendKeyValueRow(
      rows,
      'Vocabulary item count',
      'integer',
      session.vocabItemCount,
      context.timeZone,
    );
    for (const status of VOCAB_ITEM_STATUSES) {
      appendKeyValueRow(
        rows,
        `Item status: ${status}`,
        'integer',
        vocab.statusCounts[status],
        context.timeZone,
      );
    }
    appendKeyValueRow(
      rows,
      'Graded items N',
      'integer',
      vocab.terminalGradedN,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'Passed items N',
      'integer',
      vocab.terminalPassedN,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'Item pass rate',
      'percent',
      vocab.itemPassRate,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'First-attempt N',
      'integer',
      vocab.firstAttemptN,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'First-attempt passed N',
      'integer',
      vocab.firstAttemptPassedN,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'First-attempt pass rate',
      'percent',
      vocab.firstAttemptPassRate,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'Attempted items N',
      'integer',
      vocab.attemptedItemsN,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'Academic attempts',
      'integer',
      vocab.academicAttempts,
      context.timeZone,
    );
    appendKeyValueRow(
      rows,
      'Average academic attempts',
      'decimal',
      vocab.averageAcademicAttempts,
      context.timeZone,
    );
  }
  if (
    session.activityType === 'conversation' ||
    session.activityType === 'activity'
  ) {
    appendKeyValueRow(
      rows,
      'Stored dimension criteria',
      'integer',
      dimensions.length,
      context.timeZone,
    );
  }
  const speech = summarizeSpeech(speechMetrics);
  appendKeyValueRow(
    rows,
    'Speech measurements',
    'integer',
    speech.total,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Speech measurements: valid',
    'integer',
    speech.valid,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Speech measurements: insufficient',
    'integer',
    speech.insufficient,
    context.timeZone,
  );
  appendKeyValueRow(
    rows,
    'Speech measurements: technical failed',
    'integer',
    speech.technicalFailed,
    context.timeZone,
  );
  appendBlankRow(rows);

  appendSection(rows, 'Original overall feedback', 2);
  appendKeyValueRow(
    rows,
    'Overall feedback',
    'text',
    session.feedback,
    context.timeZone,
  );
  appendBlankRow(rows);
  rows.push({
    cells: [
      {
        s: STYLE.note,
        t: 's',
        v: 'Blank scores or metrics mean withheld, not applicable, missing or not released. No score or outcome is inferred from end reason.',
      },
    ],
  });

  return {
    name,
    rows,
    widths: [34, 60],
    orientation: 'portrait',
  };
}

// ---------------------------------------------------------------------------
// OOXML serialization
// ---------------------------------------------------------------------------

function rowsToSheetData(rows: SheetRow[]): string {
  const parts: string[] = [];
  rows.forEach((row, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const height =
      row.height !== undefined ? ` ht="${row.height}" customHeight="1"` : '';
    if (row.cells.length === 0) {
      parts.push(`<row r="${rowNumber}"${height}/>`);
      return;
    }
    const cells = row.cells
      .map((cell, colIndex) => {
        const ref = cellReference(colIndex, rowNumber);
        if (cell.t === 's') {
          return `<c r="${ref}" s="${cell.s}" t="inlineStr"><is><t xml:space="preserve">${encodeOoxmlText(stripSyntheticMarker(cell.v ?? ''))}</t></is></c>`;
        }
        if (cell.t === 'n') {
          return `<c r="${ref}" s="${cell.s}"><v>${cell.v ?? ''}</v></c>`;
        }
        if (cell.t === 'b') {
          return `<c r="${ref}" s="${cell.s}" t="b"><v>${cell.v === '1' ? '1' : '0'}</v></c>`;
        }
        return `<c r="${ref}" s="${cell.s}"/>`;
      })
      .join('');
    parts.push(`<row r="${rowNumber}"${height}>${cells}</row>`);
  });
  return `<sheetData>${parts.join('')}</sheetData>`;
}

function buildWorksheetXml(
  sheet: BuiltSheet,
  drawingRelId: string | null,
): string {
  const maxRows = sheet.rows.length;
  let maxCols = 0;
  for (const row of sheet.rows) {
    if (row.cells.length > maxCols) maxCols = row.cells.length;
  }
  if (maxRows > MAX_EXCEL_ROWS) {
    throw new Error(
      `Sheet "${sheet.name}" has ${maxRows} rows, exceeding Excel's ${MAX_EXCEL_ROWS}-row limit`,
    );
  }
  if (maxCols > MAX_EXCEL_COLS) {
    throw new Error(
      `Sheet "${sheet.name}" has ${maxCols} columns, exceeding Excel's ${MAX_EXCEL_COLS}-column limit`,
    );
  }
  const dimension =
    maxRows === 0 || maxCols === 0
      ? 'A1'
      : `A1:${cellReference(maxCols - 1, maxRows)}`;
  const view = sheet.freezeRows
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.freezeRows}" topLeftCell="A${sheet.freezeRows + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${sheet.freezeRows + 1}" sqref="A${sheet.freezeRows + 1}"/></sheetView></sheetViews>`
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  const cols =
    maxCols > 0
      ? `<cols>${Array.from({ length: maxCols }, (_, index) => `<col min="${index + 1}" max="${index + 1}" width="${boundWidth(sheet.widths[index] ?? 12)}" customWidth="1"/>`).join('')}</cols>`
      : '';
  const autoFilter = sheet.autoFilterRef
    ? `<autoFilter ref="${sheet.autoFilterRef}"/>`
    : '';
  const pageSetup = `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${sheet.orientation}" fitToWidth="1" fitToHeight="0"/>`;
  const drawing = drawingRelId ? `<drawing r:id="${drawingRelId}"/>` : '';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1" autoPageBreaks="0"/></sheetPr>
<dimension ref="${dimension}"/>
${view}
<sheetFormatPr defaultRowHeight="15"/>
${cols}
${rowsToSheetData(sheet.rows)}
${autoFilter}
${pageSetup}
${drawing}
</worksheet>`;
}

function buildChartXml(chart: ChartSpec): string {
  const escape = escapeXmlText;
  const catPoints = chart.categories
    .map(
      (category, index) =>
        `<c:pt idx="${index}"><c:v>${encodeOoxmlText(category)}</c:v></c:pt>`,
    )
    .join('');
  const valPoints = chart.values
    .map(
      (value, index) =>
        `<c:pt idx="${index}"><c:v>${escape(value)}</c:v></c:pt>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<c:chart>
<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>${encodeOoxmlText(chart.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>
<c:autoTitleDeleted val="0"/>
<c:plotArea><c:layout/>
<c:barChart>
<c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>
<c:ser>
<c:idx val="0"/><c:order val="0"/>
<c:tx><c:v>${encodeOoxmlText(chart.seriesName)}</c:v></c:tx>
<c:spPr><a:solidFill><a:srgbClr val="${chart.colorHex}"/></a:solidFill></c:spPr>
<c:cat><c:strRef><c:f>${escape(chart.categoryFormula)}</c:f><c:strCache><c:ptCount val="${chart.categories.length}"/>${catPoints}</c:strCache></c:strRef></c:cat>
<c:val><c:numRef><c:f>${escape(chart.valueFormula)}</c:f><c:numCache><c:formatCode>0.########</c:formatCode><c:ptCount val="${chart.values.length}"/>${valPoints}</c:numCache></c:numRef></c:val>
</c:ser>
<c:gapWidth val="150"/><c:axId val="1001"/><c:axId val="1002"/>
</c:barChart>
<c:catAx><c:axId val="1001"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:tickLblPos val="nextTo"/><c:crossAx val="1002"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx>
<c:valAx><c:axId val="1002"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:tickLblPos val="nextTo"/><c:crossAx val="1001"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>
</c:plotArea>
<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>
<c:plotVisOnly val="1"/>
<c:dispBlanksAs val="gap"/>
</c:chart>
<c:printSettings><c:headerFooter/><c:pageMargins b="0.75" l="0.7" r="0.7" t="0.75" header="0.3" footer="0.3"/><c:pageSetup/></c:printSettings>
</c:chartSpace>`;
}

function buildDrawingXml(sheet: BuiltSheet): string {
  const charts = sheet.charts ?? [];
  const anchors = charts
    .map((chart, index) => {
      const relId = `rId${index + 1}`;
      return `<xdr:oneCellAnchor>
<xdr:from><xdr:col>${chart.anchorCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${chart.anchorRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
<xdr:ext cx="${CHART_WIDTH_EMU}" cy="${CHART_HEIGHT_EMU}"/>
<xdr:graphicFrame macro="">
<xdr:nvGraphicFramePr><xdr:cNvPr id="${index + 2}" name="Chart ${index + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>
<xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="${relId}"/></a:graphicData></a:graphic>
</xdr:graphicFrame>
<xdr:clientData/>
</xdr:oneCellAnchor>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchors}</xdr:wsDr>`;
}

function relationshipsXml(entries: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${entries}</Relationships>`;
}

function serializeWorkbook(sheets: BuiltSheet[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const overrides: string[] = [
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
  ];
  const workbookSheets: string[] = [];
  const workbookRels: string[] = [];
  let drawingCounter = 0;
  let chartCounter = 0;
  sheets.forEach((sheet, index) => {
    const sheetNumber = index + 1;
    let drawingRelId: string | null = null;
    if (sheet.charts && sheet.charts.length > 0) {
      drawingCounter += 1;
      const drawingNumber = drawingCounter;
      const drawingRels: string[] = [];
      sheet.charts.forEach((chart, chartIndex) => {
        chartCounter += 1;
        const chartNumber = chartCounter;
        files[`xl/charts/chart${chartNumber}.xml`] = strToU8(
          buildChartXml(chart),
        );
        overrides.push(
          `<Override PartName="/xl/charts/chart${chartNumber}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`,
        );
        drawingRels.push(
          `<Relationship Id="rId${chartIndex + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${chartNumber}.xml"/>`,
        );
      });
      files[`xl/drawings/drawing${drawingNumber}.xml`] = strToU8(
        buildDrawingXml(sheet),
      );
      files[`xl/drawings/_rels/drawing${drawingNumber}.xml.rels`] = strToU8(
        relationshipsXml(drawingRels.join('')),
      );
      overrides.push(
        `<Override PartName="/xl/drawings/drawing${drawingNumber}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`,
      );
      drawingRelId = 'rId1';
      files[`xl/worksheets/_rels/sheet${sheetNumber}.xml.rels`] = strToU8(
        relationshipsXml(
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${drawingNumber}.xml"/>`,
        ),
      );
    }
    files[`xl/worksheets/sheet${sheetNumber}.xml`] = strToU8(
      buildWorksheetXml(sheet, drawingRelId),
    );
    overrides.push(
      `<Override PartName="/xl/worksheets/sheet${sheetNumber}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    );
    workbookSheets.push(
      `<sheet name="${escapeXmlText(sheet.name)}" sheetId="${sheetNumber}" r:id="rId${sheetNumber}"/>`,
    );
    workbookRels.push(
      `<Relationship Id="rId${sheetNumber}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheetNumber}.xml"/>`,
    );
  });
  const stylesRelId = sheets.length + 1;
  workbookRels.push(
    `<Relationship Id="rId${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
  );
  files['[Content_Types].xml'] =
    strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
${overrides.join('')}
</Types>`);
  files['_rels/.rels'] = strToU8(
    relationshipsXml(
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
    ),
  );
  files['xl/workbook.xml'] =
    strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<bookViews><workbookView activeTab="0"/></bookViews>
<sheets>${workbookSheets.join('')}</sheets>
</workbook>`);
  files['xl/_rels/workbook.xml.rels'] = strToU8(
    relationshipsXml(workbookRels.join('')),
  );
  files['xl/styles.xml'] = strToU8(buildStylesXml());
  return zipSync(files, { level: 6 });
}

// ---------------------------------------------------------------------------
// Public renderer
// ---------------------------------------------------------------------------

export function renderLecturerXlsxWorkbook(
  input: LecturerXlsxWorkbookInput,
): LecturerXlsxWorkbookOutput {
  const { context, dataset } = input;
  const sheets: BuiltSheet[] = [];
  if (context.scope === 'bulk') {
    const sheetNames = expectedLecturerXlsxSheetNames('bulk', null);
    sheets.push(buildOverviewSheet(input));
    sheets.push(buildStudentSummarySheet(input));
    sheets.push(
      buildSessionsSheet(sheetNames[2], input, dataset.sessions, dataset),
    );
    sheets.push(buildDimensionsSheet(sheetNames[3], input, dataset.dimensions));
    sheets.push(buildResponsesSheet(sheetNames[4], input, dataset.responses));
    sheets.push(
      buildSpeechMetricsSheet(sheetNames[5], input, dataset.speechMetrics),
    );
  } else {
    const session = dataset.sessions[0] ?? null;
    const activityType = session?.activityType ?? null;
    const sheetNames = expectedLecturerXlsxSheetNames('detail', activityType);
    let sheetIndex = 0;
    sheets.push(
      buildDetailSummarySheet(
        sheetNames[sheetIndex] ?? LECTURER_XLSX_DETAIL_SUMMARY_SHEET_NAME,
        input,
      ),
    );
    sheetIndex += 1;
    const sessionRef = session?.sessionRef ?? null;
    const dimensions = dataset.dimensions.filter(
      (dimension) => dimension.sessionRef === sessionRef,
    );
    const responses = dataset.responses.filter(
      (response) => response.sessionRef === sessionRef,
    );
    const speechMetrics = dataset.speechMetrics.filter(
      (metric) => metric.sessionRef === sessionRef,
    );
    if (activityType === 'conversation' || activityType === 'activity') {
      const name = sheetNames[sheetIndex];
      if (name) {
        sheets.push(buildDimensionsSheet(name, input, dimensions));
        sheetIndex += 1;
      }
    }
    if (activityType === 'activity' || activityType === 'vocab_focus') {
      const name = sheetNames[sheetIndex];
      if (name) {
        sheets.push(buildResponsesSheet(name, input, responses));
        sheetIndex += 1;
      }
    }
    if (
      activityType === 'conversation' ||
      activityType === 'activity' ||
      activityType === 'vocab_focus'
    ) {
      const name = sheetNames[sheetIndex];
      if (name) {
        sheets.push(buildSpeechMetricsSheet(name, input, speechMetrics));
        sheetIndex += 1;
      }
    }
  }
  const bytes = serializeWorkbook(sheets);
  return {
    bytes,
    sheetNames: sheets.map((sheet) => sheet.name),
  };
}
