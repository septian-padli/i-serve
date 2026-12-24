import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AUDIO_ASSET_DIR,
  buildAudioInventory,
  classifyAudioProvenance,
  collectAudioReferences,
  detectAudioFormat,
  summarizeInventory,
} from '../../scripts/verification/audio-inventory';
import { buildSignedReadUrlKey } from '../../src/features/learning-content/signed-audio-url-resolver';
import { SignedReadUrlResolver } from '../../src/features/learning-content/signed-audio-url-resolver';

const DUMMY_AUDIO_PATH = `${AUDIO_ASSET_DIR}/tts/questions/dummy-audio.wav`;
const IGNORED_GENERATED_TTS_PATTERN = new RegExp(
  `^${AUDIO_ASSET_DIR}/tts/questions/[^/]+/[^/]+/[^/]+\\.wav$`,
);

function ignoredGeneratedTtsPath(name = 'asset-01'): string {
  return [
    AUDIO_ASSET_DIR,
    'tts',
    'questions',
    '01a27d7c-1111-7000-8000-000000000001',
    '01a27d7c-2222-7000-8000-000000000002',
    name + '.wav',
  ].join('/');
}

function makePcmWavBytes(sampleRate = 16000, frames = 1600): Uint8Array {
  const dataBytes = frames * 2;
  const bytes = new Uint8Array(44 + dataBytes);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      bytes[offset + i] = value.charCodeAt(i);
    }
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < frames; i += 1) {
    view.setInt16(44 + i * 2, Math.round(Math.sin(i / 12) * 1200), true);
  }
  return bytes;
}

function writeFixtureProject(root: string, files: Record<string, Uint8Array | string>) {
  for (const [rel, content] of Object.entries(files)) {
    const target = join(root, rel);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, content);
  }
}

describe('audio inventory helper logic', () => {
  test('detects magic-byte formats and rejects empty or arbitrary bytes', () => {
    expect(detectAudioFormat(makePcmWavBytes())).toEqual({
      format: 'wav-pcm',
      mimeType: 'audio/wav',
    });
    expect(detectAudioFormat(new Uint8Array([0xff, 0xfb, 0x90, 0x00]))).toEqual({
      format: 'mp3-frame-sync',
      mimeType: 'audio/mpeg',
    });
    expect(detectAudioFormat(new TextEncoder().encode('OggSxxxx'))).toEqual({
      format: 'ogg',
      mimeType: 'audio/ogg',
    });
    expect(detectAudioFormat(new Uint8Array())).toEqual({
      format: 'empty',
      mimeType: null,
    });
    expect(detectAudioFormat(new Uint8Array([1, 2, 3, 4]))).toEqual({
      format: 'unknown',
      mimeType: null,
    });
  });

  test('classifies dummy, synthetic, generated and unreviewed provenance', () => {
    expect(
      classifyAudioProvenance({
        repoPath: 'public/assets/audio/tts/questions/dummy-audio.wav',
        wavValid: true,
        referenceContext: 'development-fixtures/dummy-audio',
      }).provenance,
    ).toBe('dummy');
    expect(
      classifyAudioProvenance({
        repoPath: 'public/assets/audio/qa/' + 'synthetic-clip.wav',
        wavValid: true,
        referenceContext: 'synthetic fixture',
      }).provenance,
    ).toBe('synthetic');
    expect(
      classifyAudioProvenance({
        repoPath: 'public/assets/audio/tts/' + 'generated.wav',
        wavValid: true,
        referenceContext: 'generated via tts',
      }).provenance,
    ).toBe('generated');
    expect(
      classifyAudioProvenance({
        repoPath: 'public/assets/audio/tts/' + 'unknown.wav',
        wavValid: true,
        referenceContext: '',
      }).provenance,
    ).toBe('unreviewed');
    expect(
      classifyAudioProvenance({
        repoPath: 'public/assets/audio/tts/' + 'corrupt.wav',
        wavValid: false,
        referenceContext: 'dummy-audio',
      }).provenance,
    ).toBe('invalid');
  });
});

describe('audio inventory on synthetic fixture projects', () => {
  let root: string;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'iserve-audio-inventory-'));
    const valid = makePcmWavBytes(24000, 2400);
    const corrupt = new Uint8Array(valid.subarray(0, 30));
    writeFixtureProject(root, {
      [`${AUDIO_ASSET_DIR}/tts/questions/valid.wav`]: valid,
      [`${AUDIO_ASSET_DIR}/tts/questions/truncated.wav`]: corrupt,
      'scripts/seed.ts':
        `const suffix = 'val' + 'id.wav';\nconst a = '${AUDIO_ASSET_DIR}/tts/questions/' + suffix;\n`,
    });
  });

  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test('computes sha256, decodes WAV header and rejects truncated local files', () => {
    const report = buildAudioInventory(root);
    expect(report.exitCode).toBe(1);
    expect(report.summary.localAssetCount).toBe(2);
    expect(report.summary.validWavCount).toBe(1);
    expect(report.summary.invalidAssetCount).toBe(1);

    const valid = report.assets.find((a) => a.path.endsWith('valid.wav'));
    expect(valid?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(valid?.byteSize).toBe(44 + 2400 * 2);
    expect(valid?.detectedFormat).toBe('wav-pcm');
    expect(valid?.wav).toEqual({
      durationMs: 100,
      sampleRateHz: 24000,
      channels: 1,
      bitsPerSample: 16,
      dataSize: 4800,
    });
    expect(valid?.humanReview).toBe('not_performed');
    expect(valid?.referencedBy).toEqual([]);

    const truncated = report.assets.find((a) => a.path.endsWith('truncated.wav'));
    expect(truncated?.wavValid).toBe(false);
    expect(truncated?.wavError).toMatch(/shorter than a valid header/);
    expect(truncated?.provenance).toBe('invalid');
  });

  test('fails clearly on a missing local asset reference', () => {
    writeFixtureProject(root, {
      'scripts/missing-ref.ts': `const path = '${AUDIO_ASSET_DIR}/tts/questions/' + 'absent.wav';\n`,
    });
    const missingAsset = 'absent.wav';
    writeFixtureProject(root, {
      'scripts/explicit-missing-ref.ts':
        `const path = "${AUDIO_ASSET_DIR}/tts/questions/${missingAsset}";\n`,
    });
    const withMissing = buildAudioInventory(root);
    expect(withMissing.exitCode).toBe(1);
    expect(withMissing.missingReferences).toContain(
      `scripts/explicit-missing-ref.ts:1 -> ${AUDIO_ASSET_DIR}/tts/questions/absent.wav`,
    );
    expect(withMissing.summary.missingReferenceCount).toBe(1);
  });

  test('cache/version key changes invalidate replaced-asset URL reuse', async () => {
    const first = buildSignedReadUrlKey({
      policyVersion: 'scoped-audio-v1',
      scope: 'activity:session-1:1',
      studentId: 'student-a',
      assetId: 'asset-1',
      objectKey: 'tts/questions/config/q1/asset-1.wav',
      contentType: 'audio/wav',
    });
    const replacedObject = buildSignedReadUrlKey({
      policyVersion: 'scoped-audio-v1',
      scope: 'activity:session-1:1',
      studentId: 'student-a',
      assetId: 'asset-2',
      objectKey: 'tts/questions/config/q1/asset-2.wav',
      contentType: 'audio/wav',
    });
    expect(first).not.toBe(replacedObject);

    const now = 1_000_000;
    let signs = 0;
    const resolver = new SignedReadUrlResolver({ now: () => now });
    const sign = async (url: string) => {
      signs += 1;
      return {
        url,
        expiresAt: new Date(now + 15 * 60_000),
        contentType: 'audio/wav',
      };
    };
    const a = await resolver.resolve(first, () => sign('https://local.invalid/a'));
    const b = await resolver.resolve(first, () => sign('https://local.invalid/a'));
    expect(signs).toBe(1);
    expect(b.url).toBe(a.url);
    await resolver.resolve(replacedObject, () =>
      sign('https://local.invalid/replaced'),
    );
    expect(signs).toBe(2);
  });

  test('summary output excludes raw reference URLs and credentials', () => {
    const report = buildAudioInventory(root);
    const summary = summarizeInventory(report);
    expect('references' in summary).toBe(false);
    expect(JSON.stringify(summary)).not.toContain('sig=');
  });

  test('collectAudioReferences classifies virtual and external references', () => {
    const refs = collectAudioReferences(root);
    expect(refs.some((ref) => ref.category === 'route-or-virtual')).toBe(true);
    expect(
      refs.some(
        (ref) =>
          ref.category === 'local-asset' &&
          ref.status === 'missing' &&
          ref.repoPath?.endsWith('absent.wav'),
      ),
    ).toBe(true);
  });
});

describe('audio inventory on ignored generated TTS fixtures', () => {
  test('clean fixture keeps exactly one valid dummy WAV', () => {
    const root = mkdtempSync(join(tmpdir(), 'iserve-audio-clean-'));
    try {
      writeFixtureProject(root, {
        [DUMMY_AUDIO_PATH]: makePcmWavBytes(24000, 2400),
      });
      const report = buildAudioInventory(root);
      expect(report.summary.localAssetCount).toBe(1);
      expect(report.summary.validWavCount).toBe(1);
      expect(report.summary.invalidAssetCount).toBe(0);
      expect(report.summary.missingReferenceCount).toBe(0);
      expect(report.summary.productionReadyLearningAudioCount).toBe(0);
      expect(report.summary.classifiedCounts).toEqual({
        original: 0,
        generated: 0,
        synthetic: 0,
        dummy: 1,
        missing: 0,
        unreviewed: 0,
        invalid: 0,
      });
      expect(report.assets[0]).toMatchObject({
        path: DUMMY_AUDIO_PATH,
        detectedFormat: 'wav-pcm',
        wavValid: true,
        provenance: 'dummy',
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('generated-local fixture accepts valid ignored outputs without production audio', () => {
    const root = mkdtempSync(join(tmpdir(), 'iserve-audio-generated-'));
    try {
      const generatedPath = ignoredGeneratedTtsPath();
      writeFixtureProject(root, {
        [DUMMY_AUDIO_PATH]: makePcmWavBytes(24000, 2400),
        [generatedPath]: makePcmWavBytes(24000, 2400),
      });
      const report = buildAudioInventory(root);
      expect(report.summary.localAssetCount).toBe(2);
      expect(report.summary.validWavCount).toBe(2);
      expect(report.summary.invalidAssetCount).toBe(0);
      expect(report.summary.missingReferenceCount).toBe(0);
      expect(report.summary.productionReadyLearningAudioCount).toBe(0);
      expect(report.summary.classifiedCounts).toEqual({
        original: 0,
        generated: 0,
        synthetic: 0,
        dummy: 1,
        missing: 0,
        unreviewed: 1,
        invalid: 0,
      });
      const unreviewed = report.assets.filter(
        (asset) => asset.provenance === 'unreviewed',
      );
      expect(unreviewed).toHaveLength(1);
      expect(unreviewed[0]?.path).toMatch(IGNORED_GENERATED_TTS_PATTERN);
      expect(unreviewed[0]?.wavValid).toBe(true);
      expect(
        report.assets.find((asset) => asset.path === DUMMY_AUDIO_PATH),
      ).toMatchObject({ provenance: 'dummy', wavValid: true });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('corrupt file under ignored generated TTS path still fails invalid-asset check', () => {
    const root = mkdtempSync(join(tmpdir(), 'iserve-audio-corrupt-'));
    try {
      const generatedPath = ignoredGeneratedTtsPath('asset-02');
      const valid = makePcmWavBytes(24000, 2400);
      writeFixtureProject(root, {
        [DUMMY_AUDIO_PATH]: valid,
        [generatedPath]: valid.subarray(0, 30),
      });
      const report = buildAudioInventory(root);
      expect(report.exitCode).toBe(1);
      expect(report.summary.invalidAssetCount).toBe(1);
      const corrupt = report.assets.find(
        (asset) => asset.path === generatedPath,
      );
      expect(corrupt?.wavValid).toBe(false);
      expect(corrupt?.provenance).toBe('invalid');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('current repository audio inventory', () => {
  test('reports the dummy WAV plus only valid ignored generated TTS artifacts with no production learning audio', () => {
    const report = buildAudioInventory(process.cwd());
    expect(report.exitCode).toBe(0);
    expect(report.summary.invalidAssetCount).toBe(0);
    expect(report.summary.missingReferenceCount).toBe(0);
    expect(report.summary.productionReadyLearningAudioCount).toBe(0);

    const dummy = report.assets.find(
      (asset) => asset.path === DUMMY_AUDIO_PATH,
    );
    expect(dummy).toMatchObject({
      path: 'public/assets/audio/tts/questions/dummy-audio.wav',
      byteSize: 247760,
      sha256: '04f042b85ad6dd76b4d1d500adf33e3fc72400d0e35554d0c9b0ac1545da4fd3',
      detectedFormat: 'wav-pcm',
      wavValid: true,
      provenance: 'dummy',
      humanReview: 'not_performed',
      wav: {
        durationMs: 5000,
        sampleRateHz: 24000,
        channels: 1,
        bitsPerSample: 16,
        dataSize: 240000,
      },
    });

    const extras = report.assets.filter(
      (asset) => asset.path !== DUMMY_AUDIO_PATH,
    );
    for (const asset of extras) {
      expect(asset.path).toMatch(IGNORED_GENERATED_TTS_PATTERN);
      expect(asset.detectedFormat).toBe('wav-pcm');
      expect(asset.wavValid).toBe(true);
      expect(['generated', 'unreviewed']).toContain(asset.provenance);
    }
    const unreviewed = report.assets.filter(
      (asset) => asset.provenance === 'unreviewed',
    );
    for (const asset of unreviewed) {
      expect(asset.path).toMatch(IGNORED_GENERATED_TTS_PATTERN);
      expect(asset.wavValid).toBe(true);
    }

    expect(report.summary.localAssetCount).toBe(report.assets.length);
    expect(report.summary.validWavCount).toBe(report.assets.length);
    expect(report.summary.classifiedCounts).toEqual({
      original: 0,
      generated: extras.filter((asset) => asset.provenance === 'generated')
        .length,
      synthetic: 0,
      dummy: 1,
      missing: 0,
      unreviewed: unreviewed.length,
      invalid: 0,
    });
    expect(report.cacheVersionChecks.every((check) => check.present)).toBe(true);
  });
});
