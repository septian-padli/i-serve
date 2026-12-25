import { getLegalDocumentAdmin } from '@/features/legal/legal-document-service';
import { parseLegalDocumentIdParam } from '@/features/legal/legal-params';
import {
  domainFailureResponse,
  jsonResponse,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read both language versions of one legal document for the Lecturer editor. */
export async function GET(
  request: Request,
  context: { params: Promise<{ documentId: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { documentId } = await context.params;
  const parsed = parseLegalDocumentIdParam(documentId);
  if (!parsed.ok) return domainFailureResponse(request, parsed.failure);

  const outcome = await getLegalDocumentAdmin(getAuthDb(), parsed.value);
  return jsonResponse(request, 200, outcome);
}
