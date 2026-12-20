import type {
  Asset,
  AssetAccess,
  AssetPage,
  AssetUpload,
  AssetUploadRequest,
  AvailabilityPatch,
  ConfigList,
  ConfigManagement,
  ConfigWrite,
  Problem,
  PublicUnitPage,
  Question,
  QuestionAudioBatchResult,
  QuestionAudioSummary,
  QuestionBatchUpdate,
  QuestionBatchWrite,
  QuestionPage,
  QuestionWrite,
  Readiness,
  ScenarioCreate,
  ScenarioManagement,
  ScenarioManagementPage,
  ScenarioPatch,
  ScenarioPublic,
  UnitCardPage,
  UnitCreate,
  UnitManagement,
  UnitManagementPage,
  UnitPatch,
  UnitPublic,
  VocabReference,
  VocabReferencePage,
  VocabReferenceWrite,
} from '@/contracts/dto';

export class ApiProblemError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues: Array<{ path: string; code: string; message: string }>;
  /** Original response headers, kept so Retry-After can pace client retries. */
  readonly headers: Headers | null;
  constructor(
    problem: Partial<Problem> & { status: number; message?: string },
    headers?: Headers | null,
  ) {
    super(
      problem.detail ?? problem.title ?? problem.message ?? 'Request failed',
    );
    this.name = 'ApiProblemError';
    this.status = problem.status;
    this.code = problem.code ?? 'TECHNICAL_FAILURE';
    this.issues = problem.issues ?? [];
    this.headers = headers ?? null;
  }
}

export interface EtagResult<T> {
  data: T;
  etag: string | null;
}

export async function requestJson<T>(
  input: string,
  init?: RequestInit,
): Promise<EtagResult<T>> {
  const response = await fetch(input, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    let payload: Partial<Problem> = {};
    try {
      payload = (await response.json()) as Partial<Problem>;
    } catch {
      // Ignore malformed error body
    }
    throw new ApiProblemError(
      {
        ...payload,
        status: response.status,
        message: response.statusText,
      },
      response.headers,
    );
  }

  const etag = response.headers.get('etag');
  if (response.status === 204) {
    return { data: undefined as T, etag };
  }
  const data = (await response.json()) as T;
  return { data, etag };
}

export function buildQuery(
  params: Record<string, string | number | undefined>,
): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function makeIdempotencyKey(prefix: string): string {
  const raw = `${prefix}-${crypto.randomUUID()}`;
  return raw.slice(0, 120);
}

export const m02Client = {
  // Student Catalog
  async listPublicUnits(
    params?: {
      page?: number;
      pageSize?: number;
      sort?: 'title' | 'slug';
      direction?: 'asc' | 'desc';
      search?: string;
    },
    init?: { signal?: AbortSignal },
  ): Promise<PublicUnitPage> {
    const { data } = await requestJson<PublicUnitPage>(
      `/api/v1/learning/units${buildQuery(params ?? {})}`,
      { signal: init?.signal },
    );
    return data;
  },
  async listPublicUnitCards(
    params?: {
      page?: number;
      pageSize?: number;
      sort?: 'title' | 'slug';
      direction?: 'asc' | 'desc';
      search?: string;
    },
    init?: { signal?: AbortSignal },
  ): Promise<UnitCardPage> {
    const { data } = await requestJson<UnitCardPage>(
      `/api/v1/learning/units${buildQuery({ ...params, view: 'card' })}`,
      { signal: init?.signal },
    );
    return data;
  },
  async getPublicUnit(
    unitSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<UnitPublic> {
    const { data } = await requestJson<UnitPublic>(
      `/api/v1/learning/units/${encodeURIComponent(unitSlug)}`,
      { signal: init?.signal },
    );
    return data;
  },
  async getPublicScenario(
    unitSlug: string,
    scenarioSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<ScenarioPublic> {
    const { data } = await requestJson<ScenarioPublic>(
      `/api/v1/learning/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}`,
      { signal: init?.signal },
    );
    return data;
  },

  // Lecturer Units
  async listUnits(
    params?: {
      page?: number;
      pageSize?: number;
      sort?: 'title' | 'slug' | 'updatedAt';
      direction?: 'asc' | 'desc';
      status?: 'draft' | 'published';
      search?: string;
      include?: 'summary';
    },
    init?: { signal?: AbortSignal },
  ): Promise<UnitManagementPage> {
    const { data } = await requestJson<UnitManagementPage>(
      `/api/v1/units${buildQuery(params ?? {})}`,
      { signal: init?.signal },
    );
    return data;
  },

  createUnit(body: UnitCreate): Promise<EtagResult<UnitManagement>> {
    return requestJson<UnitManagement>('/api/v1/units', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  getUnit(
    unitSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<EtagResult<UnitManagement>> {
    return requestJson<UnitManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}`,
      { signal: init?.signal },
    );
  },

  editUnitDraft(
    unitSlug: string,
    etag: string,
    body: UnitPatch,
  ): Promise<EtagResult<UnitManagement>> {
    return requestJson<UnitManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}`,
      {
        method: 'PATCH',
        headers: { 'if-match': etag },
        body: JSON.stringify(body),
      },
    );
  },

  async deleteUnit(unitSlug: string, etag: string): Promise<void> {
    await requestJson<void>(`/api/v1/units/${encodeURIComponent(unitSlug)}`, {
      method: 'DELETE',
      headers: { 'if-match': etag },
    });
  },

  async checkUnitReadiness(
    unitSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<Readiness> {
    const { data } = await requestJson<Readiness>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/readiness`,
      { signal: init?.signal },
    );
    return data;
  },

  publishUnit(
    unitSlug: string,
    etag: string,
  ): Promise<EtagResult<UnitManagement>> {
    return requestJson<UnitManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/publish`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
      },
    );
  },

  unpublishUnit(
    unitSlug: string,
    etag: string,
  ): Promise<EtagResult<UnitManagement>> {
    return requestJson<UnitManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/unpublish`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
      },
    );
  },

  async discardUnitDraft(unitSlug: string, etag: string): Promise<void> {
    await requestJson<void>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/draft`,
      {
        method: 'DELETE',
        headers: { 'if-match': etag },
      },
    );
  },

  // Lecturer Scenarios
  async listScenarios(
    unitSlug: string,
    params?: {
      page?: number;
      pageSize?: number;
      sort?: 'title' | 'slug' | 'updatedAt';
      direction?: 'asc' | 'desc';
      status?: 'draft' | 'published';
      search?: string;
    },
    init?: { signal?: AbortSignal },
  ): Promise<ScenarioManagementPage> {
    const { data } = await requestJson<ScenarioManagementPage>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios${buildQuery(params ?? {})}`,
      { signal: init?.signal },
    );
    return data;
  },

  createScenario(
    unitSlug: string,
    body: ScenarioCreate,
  ): Promise<EtagResult<ScenarioManagement>> {
    return requestJson<ScenarioManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  getScenario(
    unitSlug: string,
    scenarioSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<EtagResult<ScenarioManagement>> {
    return requestJson<ScenarioManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}`,
      { signal: init?.signal },
    );
  },

  editScenarioDraft(
    unitSlug: string,
    scenarioSlug: string,
    etag: string,
    body: ScenarioPatch,
  ): Promise<EtagResult<ScenarioManagement>> {
    return requestJson<ScenarioManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}`,
      {
        method: 'PATCH',
        headers: { 'if-match': etag },
        body: JSON.stringify(body),
      },
    );
  },

  async deleteScenario(
    unitSlug: string,
    scenarioSlug: string,
    etag: string,
  ): Promise<void> {
    await requestJson<void>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}`,
      {
        method: 'DELETE',
        headers: { 'if-match': etag },
      },
    );
  },

  async checkScenarioReadiness(
    unitSlug: string,
    scenarioSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<Readiness> {
    const { data } = await requestJson<Readiness>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/readiness`,
      { signal: init?.signal },
    );
    return data;
  },

  publishScenario(
    unitSlug: string,
    scenarioSlug: string,
    etag: string,
  ): Promise<EtagResult<ScenarioManagement>> {
    return requestJson<ScenarioManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/publish`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
      },
    );
  },

  unpublishScenario(
    unitSlug: string,
    scenarioSlug: string,
    etag: string,
  ): Promise<EtagResult<ScenarioManagement>> {
    return requestJson<ScenarioManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/unpublish`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
      },
    );
  },

  async discardScenarioDraft(
    unitSlug: string,
    scenarioSlug: string,
    etag: string,
  ): Promise<void> {
    await requestJson<void>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/draft`,
      {
        method: 'DELETE',
        headers: { 'if-match': etag },
      },
    );
  },

  // Activity Configs
  async listActivityConfigs(
    unitSlug: string,
    scenarioSlug: string,
    init?: { signal?: AbortSignal },
  ): Promise<ConfigList> {
    const { data } = await requestJson<ConfigList>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities`,
      { signal: init?.signal },
    );
    return data;
  },

  getActivityConfig(
    unitSlug: string,
    scenarioSlug: string,
    activityType: ConfigWrite['activityType'],
  ): Promise<EtagResult<ConfigManagement>> {
    return requestJson<ConfigManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/${activityType}`,
    );
  },

  putActivityConfig(
    unitSlug: string,
    scenarioSlug: string,
    activityType: ConfigWrite['activityType'],
    precondition: { kind: 'create' } | { kind: 'update'; etag: string },
    body: ConfigWrite,
  ): Promise<EtagResult<ConfigManagement>> {
    return requestJson<ConfigManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/${activityType}`,
      {
        method: 'PUT',
        headers:
          precondition.kind === 'create'
            ? { 'if-none-match': '*' }
            : { 'if-match': precondition.etag },
        body: JSON.stringify(body),
      },
    );
  },

  publishActivityConfig(
    unitSlug: string,
    scenarioSlug: string,
    activityType: ConfigWrite['activityType'],
    etag: string,
  ): Promise<EtagResult<ConfigManagement>> {
    return requestJson<ConfigManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/${activityType}/publish`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
      },
    );
  },

  unpublishActivityConfig(
    unitSlug: string,
    scenarioSlug: string,
    activityType: ConfigWrite['activityType'],
    etag: string,
  ): Promise<EtagResult<ConfigManagement>> {
    return requestJson<ConfigManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/${activityType}/unpublish`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
      },
    );
  },

  setActivityAvailability(
    unitSlug: string,
    scenarioSlug: string,
    activityType: ConfigWrite['activityType'],
    etag: string,
    body: AvailabilityPatch,
  ): Promise<EtagResult<ConfigManagement>> {
    return requestJson<ConfigManagement>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/${activityType}/availability`,
      {
        method: 'PATCH',
        headers: { 'if-match': etag },
        body: JSON.stringify(body),
      },
    );
  },

  async checkActivityReadiness(
    unitSlug: string,
    scenarioSlug: string,
    activityType: ConfigWrite['activityType'],
  ): Promise<Readiness> {
    const { data } = await requestJson<Readiness>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/${activityType}/readiness`,
    );
    return data;
  },

  // Question Bank
  listQuestions(
    unitSlug: string,
    scenarioSlug: string,
    params?: {
      page?: number;
      pageSize?: number;
      sort?: 'position' | 'createdAt';
      direction?: 'asc' | 'desc';
    },
    init?: { signal?: AbortSignal },
  ): Promise<EtagResult<QuestionPage>> {
    return requestJson<QuestionPage>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/activity/questions${buildQuery(params ?? {})}`,
      { signal: init?.signal },
    );
  },

  createQuestion(
    unitSlug: string,
    scenarioSlug: string,
    etag: string,
    body: QuestionWrite,
  ): Promise<EtagResult<Question>> {
    return requestJson<Question>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/activity/questions`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
        body: JSON.stringify(body),
      },
    );
  },

  updateQuestion(
    unitSlug: string,
    scenarioSlug: string,
    questionKey: string,
    etag: string,
    body: QuestionWrite,
  ): Promise<EtagResult<Question>> {
    return requestJson<Question>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/activity/questions/${questionKey}`,
      {
        method: 'PUT',
        headers: { 'if-match': etag },
        body: JSON.stringify(body),
      },
    );
  },

  saveQuestionBatch(
    unitSlug: string,
    scenarioSlug: string,
    etag: string,
    body: QuestionBatchWrite,
  ): Promise<EtagResult<QuestionBatchUpdate>> {
    return requestJson<QuestionBatchUpdate>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/activity/questions`,
      {
        method: 'PUT',
        headers: { 'if-match': etag },
        body: JSON.stringify(body),
      },
    );
  },

  getQuestionAudioSummary(
    unitSlug: string,
    scenarioSlug: string,
  ): Promise<EtagResult<QuestionAudioSummary>> {
    return requestJson<QuestionAudioSummary>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/activity/questions/audio-summary`,
    );
  },

  generateMissingQuestionAudio(
    unitSlug: string,
    scenarioSlug: string,
    etag: string,
  ): Promise<EtagResult<QuestionAudioBatchResult>> {
    return requestJson<QuestionAudioBatchResult>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/activity/questions/generate-missing-audio`,
      {
        method: 'POST',
        headers: {
          'if-match': etag,
          'idempotency-key': makeIdempotencyKey('tts-question-batch'),
        },
        body: JSON.stringify({}),
      },
    );
  },

  approveQuestionBankAudio(
    unitSlug: string,
    scenarioSlug: string,
    etag: string,
  ): Promise<EtagResult<QuestionAudioBatchResult>> {
    return requestJson<QuestionAudioBatchResult>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/activity/questions/approve-audio`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
        body: JSON.stringify({}),
      },
    );
  },

  deleteQuestion(
    unitSlug: string,
    scenarioSlug: string,
    questionKey: string,
    etag: string,
  ): Promise<EtagResult<void>> {
    return requestJson<void>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/activity/questions/${questionKey}`,
      {
        method: 'DELETE',
        headers: { 'if-match': etag },
      },
    );
  },

  generateQuestionAudio(
    unitSlug: string,
    scenarioSlug: string,
    questionKey: string,
    etag: string,
  ): Promise<EtagResult<Asset>> {
    return requestJson<Asset>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/activity/questions/${questionKey}/generate-audio`,
      {
        method: 'POST',
        headers: {
          'if-match': etag,
          'idempotency-key': makeIdempotencyKey('tts-question'),
        },
        body: JSON.stringify({}),
      },
    );
  },

  // Vocab References
  listVocabReferences(
    unitSlug: string,
    scenarioSlug: string,
    params?: {
      page?: number;
      pageSize?: number;
      sort?: 'position' | 'createdAt';
      direction?: 'asc' | 'desc';
    },
    init?: { signal?: AbortSignal },
  ): Promise<EtagResult<VocabReferencePage>> {
    return requestJson<VocabReferencePage>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/vocab_focus/references${buildQuery(params ?? {})}`,
      { signal: init?.signal },
    );
  },

  createVocabReference(
    unitSlug: string,
    scenarioSlug: string,
    etag: string,
    body: VocabReferenceWrite,
  ): Promise<EtagResult<VocabReference>> {
    return requestJson<VocabReference>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/vocab_focus/references`,
      {
        method: 'POST',
        headers: { 'if-match': etag },
        body: JSON.stringify(body),
      },
    );
  },

  updateVocabReference(
    unitSlug: string,
    scenarioSlug: string,
    referenceKey: string,
    etag: string,
    body: VocabReferenceWrite,
  ): Promise<EtagResult<VocabReference>> {
    return requestJson<VocabReference>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/vocab_focus/references/${referenceKey}`,
      {
        method: 'PUT',
        headers: { 'if-match': etag },
        body: JSON.stringify(body),
      },
    );
  },

  deleteVocabReference(
    unitSlug: string,
    scenarioSlug: string,
    referenceKey: string,
    etag: string,
  ): Promise<EtagResult<void>> {
    return requestJson<void>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/vocab_focus/references/${referenceKey}`,
      {
        method: 'DELETE',
        headers: { 'if-match': etag },
      },
    );
  },

  generateVocabAudio(
    unitSlug: string,
    scenarioSlug: string,
    referenceKey: string,
    etag: string,
  ): Promise<EtagResult<Asset>> {
    return requestJson<Asset>(
      `/api/v1/units/${encodeURIComponent(unitSlug)}/scenarios/${encodeURIComponent(scenarioSlug)}/activities/vocab_focus/references/${referenceKey}/generate-audio`,
      {
        method: 'POST',
        headers: {
          'if-match': etag,
          'idempotency-key': makeIdempotencyKey('tts-vocab'),
        },
        body: JSON.stringify({}),
      },
    );
  },

  // Assets
  async listAssets(params?: {
    page?: number;
    pageSize?: number;
    kind?: Asset['kind'];
    state?: Asset['state'];
  }): Promise<AssetPage> {
    const { data } = await requestJson<AssetPage>(
      `/api/v1/assets${buildQuery(params ?? {})}`,
    );
    return data;
  },

  createAssetUpload(
    body: AssetUploadRequest,
  ): Promise<EtagResult<AssetUpload>> {
    return requestJson<AssetUpload>('/api/v1/assets/uploads', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  getAsset(assetId: string): Promise<EtagResult<Asset>> {
    return requestJson<Asset>(`/api/v1/assets/${assetId}`);
  },

  completeAssetUpload(assetId: string): Promise<EtagResult<Asset>> {
    return requestJson<Asset>(`/api/v1/assets/${assetId}/complete`, {
      method: 'POST',
      headers: {
        'idempotency-key': makeIdempotencyKey('asset-complete'),
      },
    });
  },

  reviewAsset(assetId: string, etag: string): Promise<EtagResult<Asset>> {
    return requestJson<Asset>(`/api/v1/assets/${assetId}/review`, {
      method: 'POST',
      headers: { 'if-match': etag },
    });
  },

  async accessAsset(assetId: string): Promise<AssetAccess> {
    const { data } = await requestJson<AssetAccess>(
      `/api/v1/assets/${assetId}/access`,
    );
    return data;
  },
};
