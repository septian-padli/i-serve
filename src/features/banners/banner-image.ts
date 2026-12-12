import { createHash } from 'node:crypto';
import type { DomainFailure } from '../learning-content/http';

const MAX_INPUT_BYTES = 8 * 1024 * 1024;
const TARGET_BYTES = 300 * 1024;
const HARD_CAP_BYTES = 500 * 1024;
const QUALITIES = [82, 72, 62] as const;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const MAX_PIXELS = 12_000_000;

export interface NormalizedBannerImage {
  bytes: Uint8Array;
  width: 1200;
  height: 300;
  contentType: 'image/webp';
  sha256: string;
  byteSize: number;
}

export class BannerImageError extends Error {
  readonly failure: DomainFailure;

  constructor(failure: DomainFailure) {
    super(failure.detail);
    this.name = 'BannerImageError';
    this.failure = failure;
  }
}

function failure(
  status: DomainFailure['status'],
  code: DomainFailure['code'],
  detail: string,
): BannerImageError {
  return new BannerImageError({ status, code, detail });
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let value = '';
  for (let index = 0; index < length; index += 1) {
    value += String.fromCharCode(bytes[offset + index] ?? 0);
  }
  return value;
}

/** WebP chunk walk; animated banners are rejected before decoding. */
function isAnimatedWebp(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  if (ascii(bytes, 0, 4) !== 'RIFF' || ascii(bytes, 8, 4) !== 'WEBP') {
    return false;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const type = ascii(bytes, offset, 4);
    const size = view.getUint32(offset + 4, true);
    if (type === 'ANIM') return true;
    offset += 8 + size + (size % 2);
  }
  return false;
}

function mapImageError(error: unknown): BannerImageError {
  const code =
    error && typeof error === 'object'
      ? (error as { code?: string }).code
      : undefined;
  if (code === 'ERR_IMAGE_TOO_MANY_PIXELS') {
    return failure(
      413,
      'PAYLOAD_TOO_LARGE',
      'Image dimensions exceed the supported pixel limit',
    );
  }
  if (
    code === 'ERR_IMAGE_FORMAT_UNSUPPORTED' ||
    code === 'ERR_IMAGE_UNKNOWN_FORMAT' ||
    code === 'ERR_IMAGE_DECODE_FAILED' ||
    code === 'ERR_IMAGE_ENCODE_FAILED'
  ) {
    return failure(
      415,
      'MEDIA_NOT_SUPPORTED',
      'Image must be a static JPEG, PNG or WebP',
    );
  }
  return failure(415, 'MEDIA_NOT_SUPPORTED', 'Image could not be decoded');
}

export async function normalizeBannerImage(
  input: Uint8Array,
): Promise<NormalizedBannerImage> {
  if (input.byteLength === 0) {
    throw failure(422, 'VALIDATION_FAILED', 'Image file is empty');
  }
  if (input.byteLength > MAX_INPUT_BYTES) {
    throw failure(
      413,
      'PAYLOAD_TOO_LARGE',
      'Image exceeds the 8 MB upload limit',
    );
  }
  if (isAnimatedWebp(input)) {
    throw failure(
      415,
      'MEDIA_NOT_SUPPORTED',
      'Animated WebP is not supported for banners',
    );
  }

  let metadata: Awaited<ReturnType<Bun.Image['metadata']>>;
  try {
    metadata = await new Bun.Image(input, {
      maxPixels: MAX_PIXELS,
      autoOrient: true,
    }).metadata();
  } catch (error) {
    throw mapImageError(error);
  }

  if (!ALLOWED_FORMATS.has(metadata.format)) {
    throw failure(
      415,
      'MEDIA_NOT_SUPPORTED',
      'Image must be a static JPEG, PNG or WebP',
    );
  }
  if (metadata.width < 800 || metadata.height < 200) {
    throw failure(
      422,
      'VALIDATION_FAILED',
      'Image must be at least 800x200 pixels',
    );
  }
  const ratio = metadata.width / metadata.height;
  if (Math.abs(ratio - 4) > 0.04) {
    throw failure(
      422,
      'VALIDATION_FAILED',
      'Image must use a 4:1 aspect ratio',
    );
  }

  let encoded: Uint8Array | null = null;
  for (const quality of QUALITIES) {
    try {
      encoded = await new Bun.Image(input, {
        maxPixels: MAX_PIXELS,
        autoOrient: true,
      })
        .resize(1200, 300, { fit: 'fill', filter: 'lanczos3' })
        .webp({ quality })
        .bytes();
    } catch (error) {
      throw mapImageError(error);
    }
    if (encoded.byteLength <= TARGET_BYTES) break;
  }

  if (!encoded || encoded.byteLength > HARD_CAP_BYTES) {
    throw failure(
      413,
      'PAYLOAD_TOO_LARGE',
      'Image could not be compressed below the 500 KB limit',
    );
  }

  const bytes = new Uint8Array(encoded);
  return {
    bytes,
    width: 1200,
    height: 300,
    contentType: 'image/webp',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    byteSize: bytes.byteLength,
  };
}
