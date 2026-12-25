import {
  domainFailureResponse,
  jsonResponse,
  requireStudentIdentity,
} from '@/features/learning-content/http';
import {
  listPublishedUnitCards,
  listPublishedUnits,
  parseCatalogView,
} from '@/features/learning-content/student-catalog';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** List available published learning units (`listLearningUnits`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { searchParams } = new URL(request.url);
  const viewResult = parseCatalogView(searchParams);
  if (!viewResult.ok) return domainFailureResponse(request, viewResult.failure);

  const db = getAuthDb();
  const outcome =
    viewResult.view === 'card'
      ? await listPublishedUnitCards(db, searchParams)
      : await listPublishedUnits(db, searchParams);
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.page);
}
