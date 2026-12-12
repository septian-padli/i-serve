import {
  domainFailureResponse,
  jsonResponse,
  parseActivityTypeParam,
  parseUserSlugParam,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import {
  getStudentActivityStatisticsView,
  resolveStudentIdBySlug,
} from '@/features/statistics/statistics-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read authorized persisted student activity statistics (`getStudentActivityStatistics`). */
export async function GET(
  request: Request,
  context: { params: Promise<{ userSlug: string; activityType: string }> },
): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;

  const { userSlug, activityType } = await context.params;
  const userParsed = parseUserSlugParam(userSlug);
  if (!userParsed.ok) return domainFailureResponse(request, userParsed.failure);
  const actParsed = parseActivityTypeParam(activityType);
  if (!actParsed.ok) return domainFailureResponse(request, actParsed.failure);

  const db = getAuthDb();
  const student = await resolveStudentIdBySlug(db, userParsed.slug);
  if (!student.ok) return domainFailureResponse(request, student.failure);

  const outcome = await getStudentActivityStatisticsView(
    db,
    student.studentId,
    actParsed.activityType,
  );
  if (!outcome.ok) return domainFailureResponse(request, outcome.failure);

  return jsonResponse(request, 200, outcome.view);
}
