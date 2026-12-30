import type {
  ActivityType,
  AssessmentStatus,
  InteractionStatus,
} from '@/contracts/dto';
import type { ListResultsQuery } from '@/features/results/api-client';
import {
  LECTURER_XLSX_MIME,
  type LecturerXlsxScope,
} from '@/features/results/lecturer-xlsx-types';

/** Bulk export filters mirror monitoring filters, including active sorting. */
export interface LecturerXlsxBulkQuery {
  unitSlug?: string;
  scenarioSlug?: string;
  activityType?: ActivityType;
  from?: string;
  to?: string;
  interactionStatus?: InteractionStatus;
  assessmentStatus?: AssessmentStatus;
  studentSlug?: string;
  search?: string;
  sort?: ListResultsQuery['sort'];
  direction?: ListResultsQuery['direction'];
}

export type LecturerXlsxRequest =
  | { scope: 'bulk'; query?: LecturerXlsxBulkQuery }
  | { scope: 'detail'; sessionSlug: string };

export type LecturerXlsxFailureKind =
  | 'unauthorized'
  | 'forbidden'
  | 'policy_unavailable'
  | 'not_found'
  | 'payload_too_large'
  | 'validation'
  | 'empty'
  | 'network'
  | 'unexpected';

export type LecturerXlsxDownloadOutcome =
  { ok: true; filename: string } | { ok: false; kind: LecturerXlsxFailureKind };

export type LecturerXlsxFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface LecturerXlsxDownloadOptions {
  request: LecturerXlsxRequest;
  signal?: AbortSignal;
  fetchImpl?: LecturerXlsxFetch;
  save?: (blob: Blob, filename: string) => void;
}

const BULK_EXPORT_PATH = '/api/v1/results/export/xlsx';
const DEFAULT_FILENAMES: Record<LecturerXlsxScope, string> = {
  bulk: 'i-serve-lecturer-export.xlsx',
  detail: 'i-serve-session-summary.xlsx',
};
const SAFE_FILENAME_RE = /^[A-Za-z0-9._-]+\.xlsx$/i;

export function buildLecturerXlsxUrl(request: LecturerXlsxRequest): string {
  if (request.scope === 'detail') {
    return `/api/v1/results/${encodeURIComponent(request.sessionSlug)}/export/xlsx`;
  }
  const params = new URLSearchParams();
  const query = request.query ?? {};
  const set = (key: string, value: string | undefined) => {
    if (value) params.set(key, value);
  };
  set('sort', query.sort);
  set('direction', query.direction);
  set('unitSlug', query.unitSlug);
  set('scenarioSlug', query.scenarioSlug);
  set('activityType', query.activityType);
  set('from', query.from);
  set('to', query.to);
  set('interactionStatus', query.interactionStatus);
  set('assessmentStatus', query.assessmentStatus);
  set('studentSlug', query.studentSlug);
  const search = query.search?.trim();
  if (search) params.set('search', search);
  const qs = params.toString();
  return `${BULK_EXPORT_PATH}${qs ? `?${qs}` : ''}`;
}

export function lecturerXlsxFilename(
  scope: LecturerXlsxScope,
  contentDisposition: string | null,
): string {
  const fallback = DEFAULT_FILENAMES[scope];
  if (!contentDisposition) return fallback;
  const match = /filename="([^"]+)"|filename=([^;\s]+)/i.exec(
    contentDisposition,
  );
  const candidate = (match?.[1] ?? match?.[2] ?? '').trim();
  const cleaned = candidate
    .replace(/[\u0000-\u001f\u007f"\\/]+/g, '')
    .replace(/^\.+/, '');
  return SAFE_FILENAME_RE.test(cleaned) ? cleaned : fallback;
}

/** XLSX files are ZIP archives; a JSON/HTML body can never pass this check. */
function isXlsxArchive(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

export function classifyLecturerXlsxFailure(
  status: number,
  code: string | null,
): LecturerXlsxFailureKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 413) return 'payload_too_large';
  if (status === 400 || status === 422) return 'validation';
  if (status === 503 && code === 'EXPORT_POLICY_REQUIRED') {
    return 'policy_unavailable';
  }
  return 'unexpected';
}

async function readProblemCode(response: Response): Promise<string | null> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('json')) return null;
  try {
    const payload: unknown = await response.json();
    if (payload && typeof payload === 'object' && 'code' in payload) {
      const code = payload.code;
      if (typeof code === 'string') return code;
    }
  } catch {
    // Malformed problem payloads are classified by status only.
  }
  return null;
}

export function saveXlsxBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  try {
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}

export async function downloadLecturerXlsx({
  request,
  signal,
  fetchImpl = fetch,
  save = saveXlsxBlob,
}: LecturerXlsxDownloadOptions): Promise<LecturerXlsxDownloadOutcome> {
  let response: Response;
  try {
    response = await fetchImpl(buildLecturerXlsxUrl(request), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { accept: LECTURER_XLSX_MIME },
      signal,
    });
  } catch {
    return { ok: false, kind: 'network' };
  }

  if (response.status === 204) {
    return { ok: false, kind: 'empty' };
  }

  if (!response.ok) {
    const code = await readProblemCode(response);
    return {
      ok: false,
      kind: classifyLecturerXlsxFailure(response.status, code),
    };
  }

  const contentType = (response.headers.get('content-type') ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (contentType !== LECTURER_XLSX_MIME) {
    return { ok: false, kind: 'unexpected' };
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await response.arrayBuffer();
  } catch {
    return { ok: false, kind: 'network' };
  }
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    return { ok: false, kind: 'empty' };
  }
  if (!isXlsxArchive(bytes)) {
    return { ok: false, kind: 'unexpected' };
  }

  const filename = lecturerXlsxFilename(
    request.scope,
    response.headers.get('content-disposition'),
  );
  try {
    save(new Blob([buffer], { type: LECTURER_XLSX_MIME }), filename);
  } catch {
    return { ok: false, kind: 'unexpected' };
  }
  return { ok: true, filename };
}
