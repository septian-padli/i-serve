import {
  jsonResponse,
  requireStudentIdentity,
} from '@/features/learning-content/http';
import { getStudentDashboard } from '@/features/student/student-dashboard-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read the authorized Student dashboard aggregate (`getStudentDashboard`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;
  const dashboard = await getStudentDashboard(
    getAuthDb(),
    authResult.identity.profileId,
  );
  return jsonResponse(request, 200, dashboard);
}
