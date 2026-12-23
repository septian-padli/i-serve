#!/usr/bin/env bun
/**
 * Deterministic read-only audio inventory and reference reconciliation.
 *
 * Scans local audio assets plus repository references (scripts, source, tests,
 * e2e), computes SHA-256/byte size/magic-byte format, validates PCM WAV
 * headers, classifies provenance, and checks cache/version invalidation
 * contracts. Prints safe JSON; never writes files or calls network providers.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePcmWavBytes } from '../../src/features/activity/audio-validation';

export const AUDIO_ASSET_DIR = 'public/assets/audio';

export type AudioProvenance =
  | 'original'
  | 'generated'
  | 'synthetic'
  | 'dummy'
  | 'unreviewed'
  | 'missing'
  | 'invalid';

export interface WavMediaInfo {
  durationMs: number;
  sampleRateHz: number;
  channels: number;
  bitsPerSample: number;
  dataSize: number;
}

export interface AudioAssetEntry {
  path: string;
  byteSize: number;
  sha256: string;
  detectedFormat: string;
  mimeType: string | null;
  wavValid: boolean;
  wavError: string | null;
  wav: WavMediaInfo | null;
  provenance: AudioProvenance;
  provenanceEvidence: string[];
  humanReview: 'not_performed';
  referencedBy: string[];
}

export interface AudioReference {
  raw: string;
  repoPath: string | null;
  line: number;
  sourceFile: string;
  category: 'local-asset' | 'route-or-virtual' | 'remote-or-external';
  status: 'present' | 'missing' | 'external';
  assetPath: string | null;
}

export interface CacheVersionCheck {
  id: string;
  present: boolean;
  description: string;
}

export interface AudioInventoryReport {
  root: string;
  generatedAt: string;
  assetDir: string;
  assetDirExists: boolean;
  summary: {
    localAssetCount: number;
    validWavCount: number;
    invalidAssetCount: number;
    productionReadyLearningAudioCount: number;
    referenceCount: number;
    missingReferenceCount: number;
    classifiedCounts: Record<AudioProvenance, number>;
  };
  assets: AudioAssetEntry[];
  references: AudioReference[];
  missingReferences: string[];
  cacheVersionChecks: CacheVersionCheck[];
  exitCode: number;
}

const SCAN_ROOTS = [
  'src',
  'scripts',
  'tests',
  'e2e',
] as const;

const SCAN_EXTENSIONS: Record<string, true> = {
  '.ts': true,
  '.tsx': true,
  '.js': true,
  '.mjs': true,
  '.json': true,
  '.sh': true,
};

const AUDIO_EXTENSIONS: Record<string, true> = {
  '.wav': true,
  '.mp3': true,
  '.ogg': true,
  '.m4a': true,
  '.aac': true,
  '.flac': true,
  '.webm': true,
};

/** Matches literal repo-relative and URL-path audio references in source. */
const AUDIO_REFERENCE_PATTERN =
  /['"`]([^'"`\s<>]*?\.(?:wav|mp3|ogg|m4a|aac|flac|webm)(?:\?[^'"`\s<>]*)?)['"`]/gi;

/** Explicit negative-test fixtures and ignore globs are not expected assets. */
const INTENTIONAL_MISSING: Record<string, true> = {
  'public/assets/audio/tts/questions/does-not-exist.wav': true,
  'public/assets/audio/tts/questions/*/*/*.wav': true,
};

function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  if (offset + length > bytes.byteLength) return '';
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

/** Detect container/format strictly from leading magic bytes. */
export function detectAudioFormat(bytes: Uint8Array): {
  format: string;
  mimeType: string | null;
} {
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WAVE') {
    return { format: 'wav-pcm', mimeType: 'audio/wav' };
  }
  if (ascii(bytes, 0, 3) === 'ID3') {
    return { format: 'mp3-id3', mimeType: 'audio/mpeg' };
  }
  if (bytes.byteLength >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
    return { format: 'mp3-frame-sync', mimeType: 'audio/mpeg' };
  }
  if (ascii(bytes, 0, 4) === 'OggS') {
    return { format: 'ogg', mimeType: 'audio/ogg' };
  }
  if (ascii(bytes, 4, 4) === 'ftyp') {
    return { format: 'mp4-m4a', mimeType: 'audio/mp4' };
  }
  if (ascii(bytes, 0, 4) === 'fLaC') {
    return { format: 'flac', mimeType: 'audio/flac' };
  }
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  ) {
    return { format: 'ebml-webm', mimeType: 'audio/webm' };
  }
  return { format: bytes.byteLength === 0 ? 'empty' : 'unknown', mimeType: null };
}

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out.sort();
}

function toRepoPath(filePath: string, root: string): string {
  return relative(root, filePath).split(sep).join('/');
}

const PROVENANCE_KEYWORDS: Record<AudioProvenance, RegExp> = {
  dummy: /\bdummy\b|dummy-audio|development-fixtures\/dummy-audio/i,
  synthetic: /\bsynthetic\b|mock[-_]tts|controlled[-_]?mic|qa[-_]audio|__qa_/i,
  generated: /\bgenerate[dr]?\b|synthesisIdentity|createAccessUrl/i,
  original: /\boriginal\b|owner[-_]supplied|human[-_]recorded/i,
  unreviewed: /./,
  missing: /^$/,
  invalid: /^$/,
};

/** Classify provenance from path, bytes, and referencing source text. */
export function classifyAudioProvenance(input: {
  repoPath: string;
  wavValid: boolean;
  referenceContext: string;
}): { provenance: AudioProvenance; evidence: string[] } {
  if (!input.wavValid) {
    return { provenance: 'invalid', evidence: ['local media header validation failed'] };
  }
  const evidence: string[] = [];
  const context = `${input.repoPath}\n${input.referenceContext}`;
  for (const kind of ['dummy', 'synthetic', 'generated', 'original'] as const) {
    if (PROVENANCE_KEYWORDS[kind].test(context)) {
      evidence.push(`${kind} marker in path or references`);
      return { provenance: kind, evidence };
    }
  }
  evidence.push('no approved original/generated provenance marker found');
  return { provenance: 'unreviewed', evidence };
}

/** Resolve a literal audio reference to a safe repo-relative local asset path. */
export function resolveAudioReference(
  raw: string,
  sourceFile: string,
): {
  repoPath: string | null;
  category: AudioReference['category'];
} {
  const normalized = raw.split(/[?#]/, 1)[0];
  if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(normalized)) {
    return { repoPath: null, category: 'remote-or-external' };
  }
  if (/^data:/i.test(normalized) || /^blob:/i.test(normalized)) {
    return { repoPath: null, category: 'remote-or-external' };
  }
  let pathPart = normalized;
  if (pathPart.startsWith('/')) {
    // Leading-slash routes are either static public assets or virtual E2E routes.
    pathPart = pathPart.slice(1);
  } else if (!pathPart.includes('/')) {
    pathPart = join(dirnamePosix(sourceFile), pathPart);
  } else if (!isLocalAssetPath(pathPart)) {
    // Repo-relative paths starting with src/ or tests/ etc. stay as written.
    pathPart = pathPart;
  }
  if (!AUDIO_EXTENSIONS[extnamePosix(pathPart).toLowerCase()]) {
    return { repoPath: null, category: 'route-or-virtual' };
  }
  if (pathPart.startsWith(AUDIO_ASSET_DIR + '/')) {
    return { repoPath: pathPart, category: 'local-asset' };
  }
  return { repoPath: null, category: 'route-or-virtual' };
}

function dirnamePosix(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '.' : path.slice(0, index);
}

function extnamePosix(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot);
}

function isLocalAssetPath(path: string): boolean {
  return path.startsWith(AUDIO_ASSET_DIR + '/');
}

export function collectAudioReferences(
  root: string,
  scanRoots: readonly string[] = SCAN_ROOTS,
): AudioReference[] {
  const references: AudioReference[] = [];
  for (const scanRoot of scanRoots) {
    for (const file of walkFiles(join(root, scanRoot))) {
      if (!SCAN_EXTENSIONS[extnamePosix(file).toLowerCase()]) continue;
      const sourceFile = toRepoPath(file, root);
      if (sourceFile === 'scripts/verification/audio-inventory.ts') continue;
      const lines = readFileSync(file, 'utf8').split(/\r?\n/);
      lines.forEach((lineText, index) => {
        AUDIO_REFERENCE_PATTERN.lastIndex = 0;
        for (const match of lineText.matchAll(AUDIO_REFERENCE_PATTERN)) {
          const raw = match[1];
          const resolved = resolveAudioReference(raw, sourceFile);
          const assetPath = resolved.repoPath;
          const intentionalNegative =
            INTENTIONAL_MISSING[raw] === true &&
            /\b(?:does-not-exist|test|rule|expect|ignore)\b/i.test(lineText);
          const status: AudioReference['status'] =
            resolved.category === 'local-asset'
              ? intentionalNegative
                ? 'external'
                : existsSync(join(root, assetPath!))
                  ? 'present'
                  : 'missing'
              : 'external';
          references.push({
            raw,
            repoPath: assetPath,
            line: index + 1,
            sourceFile,
            category: resolved.category,
            status,
            assetPath,
          });
        }
      });
    }
  }
  return references.sort((a, b) =>
    `${a.sourceFile}:${a.line}:${a.raw}`.localeCompare(
      `${b.sourceFile}:${b.line}:${b.raw}`,
    ),
  );
}

const CACHE_VERSION_SIGNALS: Array<{
  id: string;
  file: string;
  patterns: RegExp[];
  description: string;
}> = [
  {
    id: 'signed-read-url-revision-key',
    file: 'src/features/learning-content/signed-audio-url-resolver.ts',
    patterns: [
      /buildSignedReadUrlKey/,
      /policyVersion/,
      /assetId/,
      /objectKey/,
      /contentType/,
    ],
    description:
      'Scoped signed URL cache key includes policyVersion, scope, studentId, assetId, objectKey and contentType; replacing an asset under a new objectKey or policyVersion misses the cache.',
  },
  {
    id: 'signed-read-url-expiry-margin',
    file: 'src/features/learning-content/signed-audio-url-resolver.ts',
    patterns: [/DEFAULT_SAFETY_MARGIN_MS|safetyMarginMs/, /expiresAtMs/],
    description:
      'Cached signed URLs are rejected within the 60s safety margin and re-signed on expiry.',
  },
  {
    id: 'mock-content-no-store',
    file: 'src/app/api/v1/assets/[assetId]/mock-content/route.ts',
    patterns: [/'cache-control':\s*'no-store'/, /accept-ranges/],
    description:
      'Mock asset content endpoint returns cache-control: no-store and supports byte ranges.',
  },
  {
    id: 'signed-access-token-expiry',
    file: 'src/lib/media/signed-read-url.ts',
    patterns: [/isSignedReadUrlUsable/, /expires/, /SIGNED_READ_URL_SAFETY_MARGIN_MS/],
    description:
      'Client rejects unavailable, expired, mismatched or malformed signed URLs.',
  },
  {
    id: 'tts-source-digest',
    file: 'src/infrastructure/ai/tts/mock-tts-generator.ts',
    patterns: [/computeTtsSourceDigest/, /computeAssetSha256Hex|sha256Hex/],
    description:
      'TTS provenance binds deterministic source digest to synthesis input; replaced bytes change asset SHA-256.',
  },
];

export function inspectCacheVersionContracts(
  root: string,
): CacheVersionCheck[] {
  return CACHE_VERSION_SIGNALS.map((signal) => {
    const filePath = join(root, signal.file);
    let present = false;
    if (existsSync(filePath)) {
      const source = readFileSync(filePath, 'utf8');
      present = signal.patterns.every((pattern) => pattern.test(source));
    }
    return {
      id: signal.id,
      present,
      description: signal.description,
    };
  });
}

/** Build the deterministic inventory report for a repository root. */
export function buildAudioInventory(root = resolve(process.cwd())): AudioInventoryReport {
  const assetDirAbs = join(root, AUDIO_ASSET_DIR);
  const assetDirExists = existsSync(assetDirAbs);
  const references = collectAudioReferences(root);
  const assetFiles = assetDirExists
    ? walkFiles(assetDirAbs).filter(
        (file) => AUDIO_EXTENSIONS[extnamePosix(file).toLowerCase()] === true,
      )
    : [];

  const assets: AudioAssetEntry[] = assetFiles.map((file) => {
    const repoPath = toRepoPath(file, root);
    const bytes = new Uint8Array(readFileSync(file));
    const detected = detectAudioFormat(bytes);
    const wav =
      detected.format === 'wav-pcm' ? parsePcmWavBytes(bytes) : null;
    const wavValid = wav !== null && wav.ok;
    const wavError =
      detected.format !== 'wav-pcm'
        ? `unsupported local audio format: ${detected.format}`
        : wav && !wav.ok
          ? wav.reason
          : null;
    const referenceContext = references
      .filter((ref) => ref.assetPath === repoPath)
      .map((ref) => `${ref.sourceFile}:${ref.line} ${ref.raw}`)
      .join('\n');
    const classified = classifyAudioProvenance({
      repoPath,
      wavValid,
      referenceContext,
    });
    return {
      path: repoPath,
      byteSize: bytes.byteLength,
      sha256: sha256Hex(bytes),
      detectedFormat: detected.format,
      mimeType: detected.mimeType,
      wavValid,
      wavError,
      wav: wav && wav.ok
        ? {
            durationMs: wav.durationMs,
            sampleRateHz: wav.sampleRateHz,
            channels: wav.channels,
            bitsPerSample: wav.bitsPerSample,
            dataSize: wav.dataSize,
          }
        : null,
      provenance: classified.provenance,
      provenanceEvidence: classified.evidence,
      humanReview: 'not_performed',
      referencedBy: references
        .filter((ref) => ref.assetPath === repoPath)
        .map((ref) => `${ref.sourceFile}:${ref.line}`),
    };
  });

  const missingReferences = references
    .filter((ref) => ref.status === 'missing')
    .map((ref) => `${ref.sourceFile}:${ref.line} -> ${ref.raw}`);
  const invalidAssets = assets
    .filter((asset) => !asset.wavValid)
    .map((asset) => asset.path);
  const cacheVersionChecks = inspectCacheVersionContracts(root);
  const classifiedCounts: Record<AudioProvenance, number> = {
    original: 0,
    generated: 0,
    synthetic: 0,
    dummy: 0,
    missing: 0,
    unreviewed: 0,
    invalid: 0,
  };
  for (const asset of assets) classifiedCounts[asset.provenance] += 1;

  const exitCode =
    missingReferences.length > 0 ||
    invalidAssets.length > 0 ||
    cacheVersionChecks.some((check) => !check.present)
      ? 1
      : 0;

  return {
    root,
    generatedAt: 'deterministic-inventory',
    assetDir: AUDIO_ASSET_DIR,
    assetDirExists,
    summary: {
      localAssetCount: assets.length,
      validWavCount: assets.filter((asset) => asset.wavValid).length,
      invalidAssetCount: invalidAssets.length,
      productionReadyLearningAudioCount: classifiedCounts.original,
      referenceCount: references.length,
      missingReferenceCount: missingReferences.length,
      classifiedCounts,
    },
    assets,
    references,
    missingReferences,
    cacheVersionChecks,
    exitCode,
  };
}

/** Minimal safe JSON summary for CLI output (no credentials or URLs with tokens). */
export function summarizeInventory(report: AudioInventoryReport) {
  return {
    assetDir: report.assetDir,
    assetDirExists: report.assetDirExists,
    summary: report.summary,
    assets: report.assets.map((asset) => ({
      path: asset.path,
      byteSize: asset.byteSize,
      sha256: asset.sha256,
      detectedFormat: asset.detectedFormat,
      mimeType: asset.mimeType,
      wavValid: asset.wavValid,
      wavError: asset.wavError,
      wav: asset.wav,
      provenance: asset.provenance,
      provenanceEvidence: asset.provenanceEvidence,
      humanReview: asset.humanReview,
      referencedBy: asset.referencedBy,
    })),
    missingReferences: report.missingReferences,
    cacheVersionChecks: report.cacheVersionChecks,
    exitCode: report.exitCode,
  };
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const report = buildAudioInventory();
  console.log(JSON.stringify(summarizeInventory(report), null, 2));
  process.exit(report.exitCode);
}
