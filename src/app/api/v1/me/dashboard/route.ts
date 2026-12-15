import {
  domainFailureResponse,
  jsonResponse,
  requireStudentIdentity,
} from '@/features/learning-content/http';
import {
  getStudentDashboard,
  ProjectionValidationError,
} from '@/features/student/student-dashboard-service';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

/** Read the authorized Student dashboard aggregate (`getStudentDashboard`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireStudentIdentity(request);
  if (!authResult.ok) return authResult.response;
  try {
    const dashboard = await getStudentDashboard(
      getAuthDb(),
      authResult.identity.profileId,
      new URL(request.url).searchParams,
    );
    return jsonResponse(request, 200, dashboard);
  } catch (error) {
    if (error instanceof ProjectionValidationError) {
      return domainFailureResponse(request, error.failure);
    }
    throw error;
  }
}
