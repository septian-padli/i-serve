import type {
  ActivityType,
  AssessmentStatus,
  InteractionStatus,
  LecturerDashboard,
  LecturerResultDetail,
  PilotStatistics,
  Problem,
  ResultPage,
  StatisticsView,
  StudentDashboard,
} from '@/contracts/dto';
import {
  ApiProblemError,
  requestJson,
} from '@/features/learning-content/api-client';

export { ApiProblemError };

export interface ListResultsQuery {
  page?: number;
  pageSize?: number;
  sort?: 'createdAt' | 'updatedAt' | 'studentName' | 'activityType';
  direction?: 'asc' | 'desc';
  unitSlug?: string;
  scenarioSlug?: string;
  activityType?: ActivityType;
  from?: string;
  to?: string;
  interactionStatus?: InteractionStatus;
  assessmentStatus?: AssessmentStatus;
  studentSlug?: string;
  search?: string;
}

function buildResultsQueryString(query: ListResultsQuery): string {
  const params = new URLSearchParams();
  if (query.page !== undefined) params.set('page', String(query.page));
  if (query.pageSize !== undefined)
    params.set('pageSize', String(query.pageSize));
  if (query.sort) params.set('sort', query.sort);
  if (query.direction) params.set('direction', query.direction);
  if (query.unitSlug) params.set('unitSlug', query.unitSlug);
  if (query.scenarioSlug) params.set('scenarioSlug', query.scenarioSlug);
  if (query.activityType) params.set('activityType', query.activityType);
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.interactionStatus) {
    params.set('interactionStatus', query.interactionStatus);
  }
  if (query.assessmentStatus) {
    params.set('assessmentStatus', query.assessmentStatus);
  }
  if (query.studentSlug) params.set('studentSlug', query.studentSlug);
  if (query.search && query.search.trim().length > 0) {
    params.set('search', query.search.trim());
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export const m06Client = {
  async listResults(
    query: ListResultsQuery = {},
    init?: { signal?: AbortSignal },
  ): Promise<ResultPage> {
    const qs = buildResultsQueryString(query);
    const { data } = await requestJson<ResultPage>(`/api/v1/results${qs}`, {
      signal: init?.signal,
    });
    return data;
  },

  async getLecturerResult(
    sessionSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<LecturerResultDetail> {
    const { data } = await requestJson<LecturerResultDetail>(
      `/api/v1/results/${encodeURIComponent(sessionSlug)}`,
      { signal: init?.signal },
    );
    return data;
  },

  async getPilotStatistics(init?: {
    signal?: AbortSignal;
  }): Promise<PilotStatistics> {
    const { data } = await requestJson<PilotStatistics>('/api/v1/statistics', {
      signal: init?.signal,
    });
    return data;
  },
  async getStudentDashboard(
    query: { unitSlugs?: readonly string[] } = {},
    init?: { signal?: AbortSignal },
  ): Promise<StudentDashboard> {
    const params = new URLSearchParams();
    if (query.unitSlugs && query.unitSlugs.length > 0) {
      params.set('unitSlugs', query.unitSlugs.join(','));
    }
    const qs = params.toString();
    const { data } = await requestJson<StudentDashboard>(
      `/api/v1/me/dashboard${qs ? `?${qs}` : ''}`,
      { signal: init?.signal },
    );
    return data;
  },
  async getLecturerDashboard(
    query: {
      from?: string;
      to?: string;
    } = {},
    init?: { signal?: AbortSignal },
  ): Promise<LecturerDashboard> {
    const params = new URLSearchParams();
    if (query.from) params.set('from', query.from);
    if (query.to) params.set('to', query.to);
    const qs = params.toString();
    const { data } = await requestJson<LecturerDashboard>(
      `/api/v1/statistics/dashboard${qs ? `?${qs}` : ''}`,
      { signal: init?.signal },
    );
    return data;
  },
  async getMyStatistics(init?: {
    signal?: AbortSignal;
  }): Promise<StatisticsView> {
    const { data } = await requestJson<StatisticsView>(
      '/api/v1/me/statistics',
      {
        signal: init?.signal,
      },
    );
    return data;
  },
  async getMyActivityStatistics(
    activityType: ActivityType,
    init?: { signal?: AbortSignal },
  ): Promise<StatisticsView> {
    const { data } = await requestJson<StatisticsView>(
      `/api/v1/me/statistics/activities/${encodeURIComponent(activityType)}`,
      { signal: init?.signal },
    );
    return data;
  },
  async getUnitStatistics(
    unitSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<StatisticsView> {
    const { data } = await requestJson<StatisticsView>(
      `/api/v1/statistics/units/${encodeURIComponent(unitSlug)}`,
      { signal: init?.signal },
    );
    return data;
  },
  async getScenarioStatistics(
    unitSlug: string,
    scenarioSlug: string,
  ): Promise<StatisticsView> {
    const { data } = await requestJson<StatisticsView>(
      `/api/v1/statistics/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}`,
    );
    return data;
  },

  async exportResultsCsv(
    query: Omit<
      ListResultsQuery,
      'page' | 'pageSize' | 'sort' | 'direction'
    > = {},
  ): Promise<{ csv: string; filename: string }> {
    const qs = buildResultsQueryString(query);
    const response = await fetch(`/api/v1/results/export${qs}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    });

    if (!response.ok) {
      let payload: Partial<Problem> = {};
      try {
        payload = (await response.json()) as Partial<Problem>;
      } catch {
        // Ignore malformed problem payload
      }
      throw new ApiProblemError({
        ...payload,
        status: response.status,
        message: response.statusText,
      });
    }

    const csv = await response.text();
    const disposition = response.headers.get('content-disposition') ?? '';
    const match = /filename="([^"]+)"/.exec(disposition);
    return {
      csv,
      filename: match?.[1] ?? 'i-serve-results.csv',
    };
  },
};
