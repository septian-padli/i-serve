import { describe, expect, test } from 'bun:test';
import {
  BannerImageError,
  normalizeBannerImage,
} from '../../src/features/banners/banner-image';

const FIXTURES = new URL('../fixtures/banners/', import.meta.url);

async function fixture(name: string): Promise<Uint8Array> {
  return new Uint8Array(await Bun.file(new URL(name, FIXTURES)).bytes());
}

async function expectFailure(
  promise: Promise<unknown>,
  status: number,
  code: string,
): Promise<void> {
  let error: unknown;
  try {
    await promise;
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(BannerImageError);
  if (error instanceof BannerImageError) {
    expect(error.failure.status as number).toBe(status);
    expect(error.failure.code as string).toBe(code);
  }
}

describe('banner image normalization', () => {
  test('normalizes a 4:1 PNG to a 1200x300 WebP', async () => {
    const out = await normalizeBannerImage(await fixture('banner-4x1.png'));
    expect(out.width).toBe(1200);
    expect(out.height).toBe(300);
    expect(out.contentType).toBe('image/webp');
    expect(out.byteSize).toBeLessThanOrEqual(500 * 1024);
    expect(out.sha256).toMatch(/^[0-9a-f]{64}$/);
    const metadata = await new Bun.Image(out.bytes).metadata();
    expect(metadata.format).toBe('webp');
    expect(metadata.width).toBe(1200);
    expect(metadata.height).toBe(300);
  });

  test('compresses noisy artwork within the hard cap', async () => {
    const out = await normalizeBannerImage(await fixture('banner-noisy.png'));
    expect(out.byteSize).toBeLessThanOrEqual(500 * 1024);
    expect(out.byteSize).toBeGreaterThan(0);
  });

  test('rejects a non-4:1 image', async () => {
    await expectFailure(
      normalizeBannerImage(await fixture('banner-16x9.png')),
      422,
      'VALIDATION_FAILED',
    );
  });

  test('rejects an image below the minimum dimensions', async () => {
    await expectFailure(
      normalizeBannerImage(await fixture('banner-too-small.png')),
      422,
      'VALIDATION_FAILED',
    );
  });

  test('rejects SVG and GIF inputs', async () => {
    await expectFailure(
      normalizeBannerImage(await fixture('banner.svg')),
      415,
      'MEDIA_NOT_SUPPORTED',
    );
    await expectFailure(
      normalizeBannerImage(await fixture('banner.gif')),
      415,
      'MEDIA_NOT_SUPPORTED',
    );
  });

  test('rejects an oversized upload before decoding', async () => {
    await expectFailure(
      normalizeBannerImage(new Uint8Array(8 * 1024 * 1024 + 1)),
      413,
      'PAYLOAD_TOO_LARGE',
    );
  });

  test('rejects an animated WebP container', async () => {
    const valid = await fixture('banner-4x1.png');
    const webp = await new Bun.Image(valid)
      .resize(1200, 300, { fit: 'fill' })
      .webp({ quality: 82 })
      .bytes();
    const anim = new Uint8Array(webp.byteLength + 14);
    anim.set(webp.subarray(0, 12), 0);
    anim.set(new TextEncoder().encode('ANIM'), 12);
    anim.set([6, 0, 0, 0, 0, 0, 0, 0, 0, 0], 16);
    anim.set(webp.subarray(12), 26);
    await expectFailure(normalizeBannerImage(anim), 415, 'MEDIA_NOT_SUPPORTED');
  });
});
