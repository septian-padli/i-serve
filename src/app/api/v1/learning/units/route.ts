import {
  domainFailureResponse,
  jsonResponse,
  requireStudentIdentity,
} from '@/features/learning-content/http';
import { listPublishedUnits } from '@/features/learning-content/student-catalog';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** List available published learning units (`listLearningUnits`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;

  const outcome = await listPublishedUnits(
    getAuthDb(),
    new URL(request.url).searchParams,
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }

  return jsonResponse(request, 200, outcome.page);
}
