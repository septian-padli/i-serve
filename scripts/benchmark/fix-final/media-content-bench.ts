import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { SQL } from 'bun';
import { assetAccessSchema } from '../../../src/contracts/dto';
import { hashPassword } from 'better-auth/crypto';
import { assertIsolatedTestDatabase } from '../../../scripts/database/guard';
import { runMigrations } from '../../../scripts/database/migrate';
import { createProfile } from '../../../tests/database/helpers';
import { closeAuth, getAuth } from '../../../src/infrastructure/auth';
import { MockTtsGenerator } from '../../../src/infrastructure/ai/tts/mock-tts-generator';
import {
  computeTtsReuseFingerprint,
  metadataMatchesTtsReuse,
} from '../../../src/infrastructure/ai/tts/reuse';

const CYCLES = 15;
const BASE_URL = 'http://localhost:3000';
const originalDevUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl) throw new Error('TEST_DATABASE_URL is required');
if (!originalDevUrl) throw new Error('DATABASE_URL is required');
assertIsolatedTestDatabase(testUrl, originalDevUrl);
process.env.DATABASE_URL = testUrl;
process.env.BETTER_AUTH_URL = BASE_URL;
process.env.ASSET_STORAGE_DRIVER = 'mock';

const password = 'Correct-Horse-Battery-9';
const outputPath = resolve(
  import.meta.dir,
  '../../../docs/chore/caching-refinement/fix-final/media-benchmark.json',
);

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1]! + sorted[middle]!) / 2
    : sorted[middle]!;
}

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)]!;
}

function cookieHeader(response: Response): string {
  return response.headers
    .getSetCookie()
    .map((value) => value.split(';', 1)[0])
    .filter(Boolean)
    .join('; ');
}

async function main() {
  await closeAuth();
  await runMigrations(testUrl!);
  const sql = new SQL(testUrl!, { max: 2 });
  // Route modules read BETTER_AUTH_URL at evaluation, so they must load after
  // the benchmark rewrites it to the local origin above.
  const assetAccessRoute =
    await import('../../../src/app/api/v1/assets/[assetId]/access/route');
  const assetMockContentRoute =
    await import('../../../src/app/api/v1/assets/[assetId]/mock-content/route');
  const assetMockUploadRoute =
    await import('../../../src/app/api/v1/assets/[assetId]/mock-upload/route');
  const assetCompleteRoute =
    await import('../../../src/app/api/v1/assets/[assetId]/complete/route');
  const assetsUploadRoute =
    await import('../../../src/app/api/v1/assets/uploads/route');
  const unitsRoute = await import('../../../src/app/api/v1/units/route');
  const unitPublishRoute =
    await import('../../../src/app/api/v1/units/[unitSlug]/publish/route');
  const { signScopedAudioAccessToken } =
    await import('../../../src/features/learning-content/asset-service');

  async function provision(
    role: 'student' | 'lecturer',
    label: string,
  ): Promise<{ cookie: string; profileId: string; authUserId: string }> {
    const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const email = `fix10-${label}-${suffix}@example.test`;
    const info = await createProfile(sql, role);
    await sql`UPDATE app.users SET email = ${email} WHERE id = ${info.authUserId}`;
    await sql`
      INSERT INTO app.accounts ("id", "accountId", "providerId", "userId", "password", "createdAt", "updatedAt")
      VALUES (${`acc_${crypto.randomUUID()}`}, ${info.authUserId}, 'credential', ${info.authUserId}, ${await hashPassword(password)}, now(), now())
    `;
    const res = await getAuth().api.signInEmail({
      body: { email, password },
      asResponse: true,
    });
    if (res.status !== 200) {
      throw new Error(
        `sign-in failed: ${res.status} ${await res.clone().text()}`,
      );
    }
    return {
      cookie: cookieHeader(res),
      profileId: info.profileId,
      authUserId: info.authUserId,
    };
  }

  try {
    const lecturer = await provision('lecturer', 'lecturer');
    const student = await provision('student', 'student');
    const otherStudent = await provision('student', 'other');

    const suffix = Date.now().toString(36);
    async function uploadAsset(input: {
      kind: 'image' | 'vocab_example_audio';
      contentType: string;
      bytes: Uint8Array;
      label: string;
      overrideKind?: 'vocab_example_audio';
    }): Promise<string> {
      const sha256 = createHash('sha256').update(input.bytes).digest('hex');
      const reserveRes = await assetsUploadRoute.POST(
        new Request(`${BASE_URL}/api/v1/assets/uploads`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturer.cookie,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            kind: input.kind,
            contentType: input.contentType,
            byteSize: String(input.bytes.byteLength),
            sha256,
          }),
        }),
      );
      if (reserveRes.status !== 201) {
        throw new Error(`reserve failed: ${reserveRes.status}`);
      }
      const reserved = (await reserveRes.json()) as {
        asset: { assetId: string };
        uploadUrl: string;
      };
      const assetId = reserved.asset.assetId;
      const params = { params: Promise.resolve({ assetId }) };
      const putRes = await assetMockUploadRoute.PUT(
        new Request(reserved.uploadUrl, {
          method: 'PUT',
          headers: {
            origin: BASE_URL,
            cookie: lecturer.cookie,
            'content-type': input.contentType,
          },
          body: new Uint8Array(input.bytes).buffer,
        }),
        params,
      );
      if (putRes.status !== 204) {
        throw new Error(`upload failed: ${putRes.status}`);
      }
      if (input.overrideKind) {
        const [config] = await sql`
          INSERT INTO app.ai_configuration_versions (
            activity_type, configuration_key, version_no, capabilities, config_digest
          )
          VALUES ('vocab_focus', ${`fix10-${input.label}-${suffix}`}, 1, '{}'::jsonb, ${'f'.repeat(64)})
          RETURNING id
        `;
        await sql`
          UPDATE app.learning_assets
          SET kind = ${input.overrideKind},
              source_digest = ${sha256},
              ai_configuration_version_id = ${config.id},
              generation_metadata = '{}'::jsonb
          WHERE id = ${assetId} AND state = 'pending'
        `;
      }
      const completeRes = await assetCompleteRoute.POST(
        new Request(`${BASE_URL}/api/v1/assets/${assetId}/complete`, {
          method: 'POST',
          headers: {
            origin: BASE_URL,
            cookie: lecturer.cookie,
            'idempotency-key': `fix10-complete-${input.label}-${suffix}`,
          },
        }),
        params,
      );
      if (completeRes.status !== 200) {
        throw new Error(`complete failed: ${completeRes.status}`);
      }
      return assetId;
    }

    const bytes = new Uint8Array(131_072);
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = (index * 31 + 17) % 256;
    }
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const assetId = await uploadAsset({
      kind: 'image',
      contentType: 'image/png',
      bytes,
      label: 'image',
    });
    const params = { params: Promise.resolve({ assetId }) };

    const unitSlug = `fix10-media-${suffix}`;
    const createUnitRes = await unitsRoute.POST(
      new Request(`${BASE_URL}/api/v1/units`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturer.cookie,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          slug: unitSlug,
          title: '[SYNTHETIC] FIX-10 Media Benchmark',
          summary: 'Synthetic media range benchmark.',
          objectives: [{ key: 'media', text: 'Verify media range handling.' }],
          materials: {
            type: 'doc',
            content: [{ type: 'image', attrs: { assetId, alt: 'Benchmark' } }],
          },
        }),
      }),
    );
    if (createUnitRes.status !== 201) {
      throw new Error(`create unit failed: ${createUnitRes.status}`);
    }
    const unitEtag = createUnitRes.headers.get('etag')!;
    const publishRes = await unitPublishRoute.POST(
      new Request(`${BASE_URL}/api/v1/units/${unitSlug}/publish`, {
        method: 'POST',
        headers: {
          origin: BASE_URL,
          cookie: lecturer.cookie,
          'if-match': unitEtag,
        },
      }),
      { params: Promise.resolve({ unitSlug }) },
    );
    if (publishRes.status !== 200) {
      throw new Error(`publish unit failed: ${publishRes.status}`);
    }

    let signerCalls = 0;
    const counters = { get: 0, head: 0, range: 0, range206: 0, wireBytes: 0 };
    async function signAccess(cookie: string) {
      signerCalls += 1;
      const res = await assetAccessRoute.GET(
        new Request(`${BASE_URL}/api/v1/assets/${assetId}/access`, {
          headers: { cookie },
        }),
        params,
      );
      if (res.status !== 200) throw new Error(`access failed: ${res.status}`);
      return assetAccessSchema.parse(await res.json());
    }
    async function fetchContent(
      method: 'GET' | 'HEAD',
      url: string,
      cookie: string,
      range?: string,
      routeParams: { params: Promise<{ assetId: string }> } = params,
    ) {
      const started = performance.now();
      const route =
        method === 'HEAD'
          ? assetMockContentRoute.HEAD
          : assetMockContentRoute.GET;
      const res = await route(
        new Request(url, {
          method,
          headers: {
            cookie,
            ...(range ? { range } : {}),
          },
        }),
        routeParams,
      );
      const body = method === 'HEAD' ? null : await res.arrayBuffer();
      const elapsedMs = performance.now() - started;
      if (method === 'HEAD') counters.head += 1;
      else if (range) counters.range += 1;
      else counters.get += 1;
      if (res.status === 206) counters.range206 += 1;
      const wireBytes = body?.byteLength ?? 0;
      counters.wireBytes += wireBytes;
      return { status: res.status, elapsedMs, wireBytes, headers: res.headers };
    }

    const coldLatencies: number[] = [];
    for (let cycle = 0; cycle < CYCLES; cycle += 1) {
      const access = await signAccess(student.cookie);
      const result = await fetchContent('GET', access.url, student.cookie);
      if (result.status !== 200 || result.wireBytes !== bytes.byteLength) {
        throw new Error(`cold cycle failed: ${result.status}`);
      }
      coldLatencies.push(result.elapsedMs);
    }
    const coldSummary = {
      cycles: CYCLES,
      signerCalls,
      getRequests: counters.get,
      headRequests: counters.head,
      rangeRequests: counters.range,
      wireBytes: counters.wireBytes,
      storageBytes: bytes.byteLength,
      medianTimeToPlayMs: Number(median(coldLatencies).toFixed(3)),
      p95TimeToPlayMs: Number(p95(coldLatencies).toFixed(3)),
    };

    const warmAccess = await signAccess(student.cookie);
    const warmStartSigners = signerCalls;
    const warmStartWire = counters.wireBytes;
    const warmLatencies: number[] = [];
    const chunk = 65_536;
    for (let cycle = 0; cycle < CYCLES; cycle += 1) {
      const offset = (cycle % 2) * chunk;
      const rangeRes = await fetchContent(
        'GET',
        warmAccess.url,
        student.cookie,
        `bytes=${offset}-${offset + chunk - 1}`,
      );
      if (rangeRes.status !== 206 || rangeRes.wireBytes !== chunk) {
        throw new Error(`warm range cycle failed: ${rangeRes.status}`);
      }
      const headRes = await fetchContent(
        'HEAD',
        warmAccess.url,
        student.cookie,
      );
      if (headRes.status !== 200 || headRes.wireBytes !== 0) {
        throw new Error(`warm head cycle failed: ${headRes.status}`);
      }
      warmLatencies.push(rangeRes.elapsedMs);
    }
    const warmSummary = {
      cycles: CYCLES,
      signerCalls: signerCalls - warmStartSigners,
      rangeRequests: CYCLES,
      headRequests: CYCLES,
      wireBytes: counters.wireBytes - warmStartWire,
      medianTimeToPlayMs: Number(median(warmLatencies).toFixed(3)),
      p95TimeToPlayMs: Number(p95(warmLatencies).toFixed(3)),
    };

    const seekOffsets = [0, 32_768, 65_536, 98_304];
    const seekStatuses: number[] = [];
    for (const offset of seekOffsets) {
      const rangeRes = await fetchContent(
        'GET',
        warmAccess.url,
        student.cookie,
        `bytes=${offset}-${offset + 1023}`,
      );
      seekStatuses.push(rangeRes.status);
    }

    const controlStartSigners = signerCalls;
    const controlStartWire = counters.wireBytes;
    for (let cycle = 0; cycle < CYCLES; cycle += 1) {
      const access = await signAccess(student.cookie);
      const offset = (cycle % 2) * chunk;
      const rangeRes = await fetchContent(
        'GET',
        access.url,
        student.cookie,
        `bytes=${offset}-${offset + chunk - 1}`,
      );
      if (rangeRes.status !== 206) throw new Error('control range failed');
    }
    const controlSummary = {
      cycles: CYCLES,
      signerCalls: signerCalls - controlStartSigners,
      wireBytes: counters.wireBytes - controlStartWire,
      notes:
        'Equivalent no-reuse control: commissioning a fresh signed URL per range request.',
    };

    const replayLatencies: number[] = [];
    for (let cycle = 0; cycle < CYCLES; cycle += 1) {
      const replay = await fetchContent('GET', warmAccess.url, student.cookie);
      if (replay.status !== 200 || replay.wireBytes !== bytes.byteLength) {
        throw new Error('replay failed');
      }
      replayLatencies.push(replay.elapsedMs);
    }

    const concurrentResults = await Promise.all(
      Array.from({ length: 8 }, (_, index) => {
        const offset = (index % 4) * 16_384;
        return fetchContent(
          'GET',
          warmAccess.url,
          student.cookie,
          `bytes=${offset}-${offset + 16_383}`,
        );
      }),
    );
    if (concurrentResults.some((result) => result.status !== 206)) {
      throw new Error('concurrent range read failed');
    }

    const audioAssetId = await uploadAsset({
      kind: 'image',
      contentType: 'audio/wav',
      bytes,
      label: 'audio',
      overrideKind: 'vocab_example_audio',
    });
    const audioParams = {
      params: Promise.resolve({ assetId: audioAssetId }),
    };
    const validExpiresMs = Date.now() + 60_000;
    const audioUrl = (expiresMs: number, sig: string) =>
      `${BASE_URL}/api/v1/assets/${audioAssetId}/mock-content?expires=${expiresMs}&sig=${sig}`;
    const validAudioSig = signScopedAudioAccessToken({
      assetId: audioAssetId,
      studentId: student.profileId,
      expiresMs: validExpiresMs,
    });
    const validAudioUrl = audioUrl(validExpiresMs, validAudioSig);
    const validAudioResult = await fetchContent(
      'GET',
      validAudioUrl,
      student.cookie,
      undefined,
      audioParams,
    );
    const expiredServesMs = Date.now() - 1_000;
    const expiredAudioResult = await fetchContent(
      'GET',
      audioUrl(
        expiredServesMs,
        signScopedAudioAccessToken({
          assetId: audioAssetId,
          studentId: student.profileId,
          expiresMs: expiredServesMs,
        }),
      ),
      student.cookie,
      undefined,
      audioParams,
    );
    const invalidSigResult = await fetchContent(
      'GET',
      audioUrl(validExpiresMs, 'invalid-signature'),
      student.cookie,
      undefined,
      audioParams,
    );
    const accountSwitchResult = await fetchContent(
      'GET',
      validAudioUrl,
      otherStudent.cookie,
      undefined,
      audioParams,
    );
    await sql`DELETE FROM app.sessions WHERE "userId" = ${student.authUserId}`;
    const revokedSessionResult = await fetchContent(
      'GET',
      validAudioUrl,
      student.cookie,
      undefined,
      audioParams,
    );
    const otherExpiresMs = Date.now() + 60_000;
    const otherAudioResult = await fetchContent(
      'GET',
      audioUrl(
        otherExpiresMs,
        signScopedAudioAccessToken({
          assetId: audioAssetId,
          studentId: otherStudent.profileId,
          expiresMs: otherExpiresMs,
        }),
      ),
      otherStudent.cookie,
      undefined,
      audioParams,
    );
    await sql`
      UPDATE app.user_profiles SET status = 'inactive' WHERE id = ${otherStudent.profileId}
    `;
    const inactiveResult = await fetchContent(
      'GET',
      audioUrl(
        otherExpiresMs,
        signScopedAudioAccessToken({
          assetId: audioAssetId,
          studentId: otherStudent.profileId,
          expiresMs: otherExpiresMs,
        }),
      ),
      otherStudent.cookie,
      undefined,
      audioParams,
    );

    const generator = new MockTtsGenerator();
    const ttsInput = {
      text: 'May I see your passport?',
      kind: 'vocab_example_audio' as const,
      voiceKey: 'synthetic-en-us-neutral',
    };
    const identity = generator.identity(ttsInput);
    const firstTts = await generator.synthesize(ttsInput);
    let mockTtsSynthesizeCalls = 1;
    const ttsMetadata = {
      reuseFingerprint: computeTtsReuseFingerprint({
        text: ttsInput.text,
        scopeUnitSlug: unitSlug,
        identity,
      }),
      scopeUnitSlug: unitSlug,
      synthesisIdentity: identity,
    };
    for (let cycle = 0; cycle < CYCLES; cycle += 1) {
      const hit = metadataMatchesTtsReuse({
        metadata: ttsMetadata,
        text: ttsInput.text,
        scopeUnitSlug: unitSlug,
      });
      if (!hit) {
        await generator.synthesize(ttsInput);
        mockTtsSynthesizeCalls += 1;
      }
    }

    const result = {
      generatedAt: new Date().toISOString(),
      cyclesPerCondition: CYCLES,
      fixture: {
        assetId,
        contentType: 'image/png',
        storageBytes: bytes.byteLength,
        sha256,
      },
      cold: coldSummary,
      warm: warmSummary,
      noReuseControl: controlSummary,
      seek: { offsets: seekOffsets, statuses: seekStatuses },
      replay: {
        cycles: CYCLES,
        medianMs: Number(median(replayLatencies).toFixed(3)),
        wireBytes: CYCLES * bytes.byteLength,
      },
      concurrentReads: {
        requests: 8,
        statuses: concurrentResults.map((entry) => entry.status),
        p95Ms: Number(
          p95(concurrentResults.map((entry) => entry.elapsedMs)).toFixed(3),
        ),
      },
      controls: {
        validSignedAudioStatus: validAudioResult.status,
        expiredStatus: expiredAudioResult.status,
        invalidSignatureStatus: invalidSigResult.status,
        accountSwitchStatus: accountSwitchResult.status,
        revokedSessionStatus: revokedSessionResult.status,
        otherActiveAccountStatus: otherAudioResult.status,
        inactiveAccountStatus: inactiveResult.status,
      },
      ttsMock: {
        cycles: CYCLES,
        synthesizeCalls: mockTtsSynthesizeCalls,
        synthesizeCallsAvoided: CYCLES - mockTtsSynthesizeCalls + 1,
        outputBytes: firstTts.audioBytes.byteLength,
      },
      interpretation: {
        signerReduction: coldSummary.signerCalls - warmSummary.signerCalls,
        wireBytesChanged:
          warmSummary.wireBytes === controlSummary.wireBytes ? false : true,
        browserCache:
          'Responses send cache-control: no-store; no browser HTTP cache reuse is claimed.',
        bandwidth:
          'Signer reduction does not reduce wire bytes; warm range wire bytes equal the no-reuse control.',
      },
      limitations: [
        'Direct route invocation measures handler latency, not real network RTT or media decoder playback.',
        'Storage is the approved in-process local mock, not Garage/R2.',
        'Image and audio fixtures exercise the mock-content HEAD/range route; no paid TTS provider was called.',
      ],
    };
    await mkdir(dirname(outputPath), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(result, null, 2)}\n`);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await closeAuth();
    await sql.close();
  }
}

await main();
