/**
 * Independent minimal XLSX (ZIP/OOXML) reader for D's acceptance tests.
 *
 * Deliberately shares no code with the production renderer: it inflates the
 * package with node:zlib directly and inspects OOXML parts as XML text so
 * writer bugs and reader bugs cannot cancel each other out.
 */
import { inflateRawSync } from 'node:zlib';

export interface XlsxPackage {
  files: Map<string, Uint8Array>;
}

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function readU16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}
function readU32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

/** Parses the ZIP central directory without assuming the writer implementation. */
export function unzipPackage(bytes: Uint8Array): XlsxPackage {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const view = new DataView(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength,
  );
  let eocd = -1;
  for (let i = buffer.length - 22; i >= 0; i -= 1) {
    if (readU32(view, i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('ZIP end-of-central-directory not found');
  const entryCount = readU16(view, eocd + 10);
  let cursor = readU32(view, eocd + 16);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < entryCount; i += 1) {
    if (readU32(view, cursor) !== 0x02014b50) {
      throw new Error('ZIP central directory entry malformed');
    }
    const method = readU16(view, cursor + 10);
    const compressedSize = readU32(view, cursor + 20);
    const nameLength = readU16(view, cursor + 28);
    const extraLength = readU16(view, cursor + 30);
    const commentLength = readU16(view, cursor + 32);
    const localHeaderOffset = readU32(view, cursor + 42);
    const name = buffer
      .subarray(cursor + 46, cursor + 46 + nameLength)
      .toString('utf8');
    entries.push({ name, method, compressedSize, localHeaderOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  const files = new Map<string, Uint8Array>();
  for (const entry of entries) {
    const local = entry.localHeaderOffset;
    if (readU32(view, local) !== 0x04034b50) {
      throw new Error(`ZIP local header malformed for ${entry.name}`);
    }
    const nameLength = readU16(view, local + 26);
    const extraLength = readU16(view, local + 28);
    const dataStart = local + 30 + nameLength + extraLength;
    const raw = buffer.subarray(dataStart, dataStart + entry.compressedSize);
    if (entry.method === 0) {
      files.set(entry.name, new Uint8Array(raw));
    } else if (entry.method === 8) {
      files.set(entry.name, new Uint8Array(inflateRawSync(raw)));
    } else {
      throw new Error(`Unsupported ZIP compression method ${entry.method}`);
    }
  }
  return { files };
}

export function readText(pkg: XlsxPackage, path: string): string {
  const bytes = pkg.files.get(path);
  if (!bytes) throw new Error(`Missing XLSX part: ${path}`);
  return Buffer.from(bytes).toString('utf8');
}

export function decodeXml(value: string): string {
  return value
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');
}

function attribute(tag: string, name: string): string | null {
  const match = new RegExp(`${name}="([^"]*)"`).exec(tag);
  return match ? decodeXml(match[1]!) : null;
}

export interface ParsedWorkbook {
  sheetNames: string[];
  workbookXml: string;
  sheets: Array<{
    name: string;
    path: string;
    rows: string[][];
    rawXml: string;
  }>;
}

function parseSharedStrings(pkg: XlsxPackage): string[] {
  const xml = pkg.files.has('xl/sharedStrings.xml')
    ? readText(pkg, 'xl/sharedStrings.xml')
    : '';
  const strings: string[] = [];
  for (const si of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    const parts = [...si[1]!.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)];
    strings.push(decodeXml(parts.map((part) => part[1]!).join('')));
  }
  return strings;
}

function columnIndex(ref: string): number {
  const letters = /^([A-Z]+)/.exec(ref)?.[1] ?? 'A';
  let index = 0;
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

/** Reads a sheet into string rows; numeric cells keep their stored text. */
function parseSheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  for (const rowMatch of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cellMatch of rowMatch[1]!.matchAll(
      /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g,
    )) {
      const attrs = cellMatch[1]!;
      const body = cellMatch[2] ?? '';
      const ref = attribute(attrs, 'r') ?? 'A1';
      const type = attribute(attrs, 't') ?? 'n';
      let value = '';
      if (type === 'inlineStr') {
        value = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
          .map((part) => decodeXml(part[1]!))
          .join('');
      } else {
        const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '';
        if (type === 's') value = shared[Number(raw)] ?? '';
        else if (type === 'b') value = raw === '1' ? 'true' : 'false';
        else value = decodeXml(raw);
      }
      row[columnIndex(ref)] = value;
    }
    rows.push(row);
  }
  return rows;
}

export function parseWorkbook(bytes: Uint8Array): ParsedWorkbook {
  const pkg = unzipPackage(bytes);
  const workbookXml = readText(pkg, 'xl/workbook.xml');
  const relsXml = readText(pkg, 'xl/_rels/workbook.xml.rels');
  const relTargets = new Map<string, string>();
  for (const rel of relsXml.matchAll(/<Relationship\b[^>]*\/>/g)) {
    const id = attribute(rel[0], 'Id');
    const target = attribute(rel[0], 'Target');
    if (id && target) {
      relTargets.set(
        id,
        target.startsWith('/') ? target.slice(1) : `xl/${target}`,
      );
    }
  }
  const shared = parseSharedStrings(pkg);
  const sheetNames: string[] = [];
  const sheets: ParsedWorkbook['sheets'] = [];
  for (const match of workbookXml.matchAll(/<sheet\b[^>]*\/>/g)) {
    const name = attribute(match[0], 'name') ?? '';
    const relId = attribute(match[0], 'r:id') ?? '';
    const path = relTargets.get(relId) ?? '';
    const rawXml = readText(pkg, path);
    sheetNames.push(name);
    sheets.push({ name, path, rawXml, rows: parseSheetRows(rawXml, shared) });
  }
  return { sheetNames, workbookXml, sheets };
}

export interface XlsxCellFinding {
  sheet: string;
  ref: string;
  kind: 'formula' | 'hyperlink';
  text: string;
}

/** Scans all worksheet XML for formulas or hyperlinks that must stay absent. */
export function findFormulaAndHyperlinkCells(
  pkg: XlsxPackage,
  parsed: ParsedWorkbook,
): XlsxCellFinding[] {
  const findings: XlsxCellFinding[] = [];
  for (const sheet of parsed.sheets) {
    for (const formula of sheet.rawXml.matchAll(
      /<c\b([^>]*)>[\s\S]*?<f\b[^>]*>([\s\S]*?)<\/f>[\s\S]*?<\/c>/g,
    )) {
      findings.push({
        sheet: sheet.name,
        ref: attribute(formula[1]!, 'r') ?? '',
        kind: 'formula',
        text: decodeXml(formula[2]!),
      });
    }
    for (const link of sheet.rawXml.matchAll(/<hyperlink\b[^>]*\/?>/g)) {
      findings.push({
        sheet: sheet.name,
        ref: attribute(link[0], 'ref') ?? '',
        kind: 'hyperlink',
        text: link[0],
      });
    }
  }
  return findings;
}

/** Returns chart parts and their cell/formula references. */
export function readChartParts(pkg: XlsxPackage): Array<{
  path: string;
  titleTexts: string[];
  references: string[];
}> {
  const charts: Array<{
    path: string;
    titleTexts: string[];
    references: string[];
  }> = [];
  for (const [path] of pkg.files) {
    if (!/^xl\/charts\/chart\d+\.xml$/.test(path)) continue;
    const xml = readText(pkg, path);
    const titleTexts = [...xml.matchAll(/<a:t>([\s\S]*?)<\/a:t>/g)].map(
      (match) => decodeXml(match[1]!),
    );
    const references = [...xml.matchAll(/<c:f>([\s\S]*?)<\/c:f>/g)].map(
      (match) => decodeXml(match[1]!),
    );
    charts.push({ path, titleTexts, references });
  }
  return charts.sort((a, b) => a.path.localeCompare(b.path));
}

export function listPackagePaths(pkg: XlsxPackage): string[] {
  return [...pkg.files.keys()].sort();
}

/**
 * Converts an Excel 1900-system date serial to an ISO calendar date.
 * Useful when a sheet stores styled date numbers instead of ISO strings.
 */
export function excelSerialToIsoDate(value: string): string | null {
  const serial = Number(value);
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return null;
  const days = Math.floor(serial);
  const date = new Date(Date.UTC(1899, 11, 30) + days * 86_400_000);
  return date.toISOString().slice(0, 10);
}
