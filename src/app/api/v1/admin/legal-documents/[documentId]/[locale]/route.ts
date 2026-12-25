import { legalDocumentWriteSchema } from '@/contracts/dto/legal';
import { containsImageNode } from '@/features/legal/legal-content';
import { saveLegalDocument } from '@/features/legal/legal-document-service';
import {
  parseLegalDocumentIdParam,
  parseLegalDocumentLocaleParam,
} from '@/features/legal/legal-params';
import {
  domainFailureResponse,
  jsonResponse,
  readJsonObjectBody,
  requireLecturerIdentity,
  verifyTrustedOrigin,
  zodIssues,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Save one language version of a legal document directly to public content. */
export async function PUT(
  request: Request,
  context: { params: Promise<{ documentId: string; locale: string }> },
): Promise<Response> {
  const originCheck = verifyTrustedOrigin(request);
  if (!originCheck.ok) return originCheck.response;

  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { documentId, locale } = await context.params;
  const documentParsed = parseLegalDocumentIdParam(documentId);
  if (!documentParsed.ok) {
    return domainFailureResponse(request, documentParsed.failure);
  }
  const localeParsed = parseLegalDocumentLocaleParam(locale);
  if (!localeParsed.ok) {
    return domainFailureResponse(request, localeParsed.failure);
  }

  const bodyResult = await readJsonObjectBody(request);
  if (!bodyResult.ok) return bodyResult.response;

  const parsed = legalDocumentWriteSchema.safeParse(bodyResult.body);
  if (!parsed.success) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Legal document payload failed validation',
      issues: zodIssues(parsed.error),
    });
  }

  if (containsImageNode(parsed.data.content)) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Legal documents do not support image nodes',
    });
  }

  const saved = await saveLegalDocument(
    getAuthDb(),
    authResult.identity.profileId,
    documentParsed.value,
    localeParsed.value,
    parsed.data,
  );
  return jsonResponse(request, 200, saved);
}
