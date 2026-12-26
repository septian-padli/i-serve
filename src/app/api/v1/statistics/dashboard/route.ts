import {
  domainFailureResponse,
  jsonResponse,
  requireLecturerIdentity,
} from '@/features/learning-content/http';
import { getLecturerDashboard } from '@/features/lecturer/lecturer-dashboard-service';
import { getAuthDb } from '@/infrastructure/auth/database';
import { toTimeZone } from '@/lib/time-zone';

export const dynamic = 'force-dynamic';

/** Read the period-filtered Lecturer dashboard aggregate (`getLecturerDashboard`). */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireLecturerIdentity(request);
  if (!authResult.ok) return authResult.response;
  const outcome = await getLecturerDashboard(
    getAuthDb(),
    new URL(request.url).searchParams,
    toTimeZone(authResult.identity.profile.preferredTimeZone),
  );
  if (!outcome.ok) {
    return domainFailureResponse(request, outcome.failure);
  }
  return jsonResponse(request, 200, outcome.dashboard);
}
