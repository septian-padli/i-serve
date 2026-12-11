import {
  domainFailureResponse,
  jsonResponse,
  parseSlugParam,
  parseUserSlugParam,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import {
  getStudentUnitStatisticsView,
  resolveStudentIdBySlug,
} from '@/features/statistics/statistics-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read authorized persisted student unit statistics (`getStudentUnitStatistics`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ userSlug: string; unitSlug: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { userSlug, unitSlug } = await context.params;
  const userParsed = parseUserSlugParam(userSlug);
  if (!userParsed.ok) return domainFailureResponse(request, userParsed.failure);
  const unitParsed = parseSlugParam(unitSlug, 'unitSlug');
  if (!unitParsed.ok) return domainFailureResponse(request, unitParsed.failure);

  const db = getAuthDb();
  const student = await resolveStudentIdBySlug(db, userParsed.slug);
  if (!student.ok) return domainFailureResponse(request, student.failure);

  const outcome = await getStudentUnitStatisticsView(
    db,
    student.studentId,
    unitParsed.slug,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.view);
}
