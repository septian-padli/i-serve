import { loadMockAssetContent } from '@/features/learning-content/asset-service';
import {
  domainFailureResponse,
  parseUuidParam,
  requireActiveIdentity,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';
import { requestIdFrom } from '@/infrastructure/auth/problem';
export const dynamic = 'force-dynamic';
async function serveMockAssetContent(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
  includeBody: boolean,
): Promise<Response> {
  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;
  const { assetId } = await context.params;
  const idParsed = parseUuidParam(assetId, 'assetId');
  if (!idParsed.ok) return domainFailureResponse(request, idParsed.failure);
  const url = new URL(request.url);
  const outcome = await loadMockAssetContent(
    getAuthDb(),
    idParsed.id,
    authResult.identity.profile.role,
    {
      studentId: authResult.identity.profileId,
      expires: url.searchParams.get('expires'),
      sig: url.searchParams.get('sig'),
      policyScope: url.searchParams.get('scope'),
    },
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);
  const totalBytes = outcome.bytes.byteLength;
  const headers = {
    'content-type': outcome.contentType,
    'cache-control': 'no-store',
    'accept-ranges': 'bytes',
    'x-request-id': requestIdFrom(request),
  };
  const range = request.headers.get('range');
  if (!range) {
    return new Response(includeBody ? Buffer.from(outcome.bytes) : null, {
      status: 200,
      headers: { ...headers, 'content-length': String(totalBytes) },
    });
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match || (match[1] === '' && match[2] === '')) {
    return new Response(null, {
      status: 416,
      headers: { ...headers, 'content-range': `bytes */${totalBytes}` },
    });
  }
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, totalBytes - Number(match[2]));
  const end =
    match[1] && match[2] !== ''
      ? Math.min(Number(match[2]), totalBytes - 1)
      : totalBytes - 1;
  if (start >= totalBytes || start > end) {
    return new Response(null, {
      status: 416,
      headers: { ...headers, 'content-range': `bytes */${totalBytes}` },
    });
  }
  const chunk = outcome.bytes.subarray(start, end + 1);
  return new Response(includeBody ? Buffer.from(chunk) : null, {
    status: 206,
    headers: {
      ...headers,
      'content-range': `bytes ${start}-${end}/${totalBytes}`,
      'content-length': String(chunk.byteLength),
    },
  });
}
/** Local mock content stream for previewing images and generated audio. */
export async function GET(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  return serveMockAssetContent(request, context, true);
}
export async function HEAD(
  request: Request,
  context: { params: Promise<{ assetId: string }> },
): Promise<Response> {
  return serveMockAssetContent(request, context, false);
}
