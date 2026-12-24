import { sessionSlugSchema, slugSchema, uuidV7Schema } from '@/contracts/dto';
import {
  domainFailureResponse,
  jsonResponse,
  requireActiveIdentity,
} from '@/features/learning-content/http';
import { getAccessSnapshot } from '@/features/access/access-service';
import { parseCatalogQueryParam } from '@/features/learning-content/catalog-query';
import { getAuthDb } from '@/infrastructure/auth/database';

export const dynamic = 'force-dynamic';

const MAX_ITEMS_PER_GROUP = 20;
const MAX_PARAMETER_LENGTH = 512;

function parseGroup(
  raw: string | null,
  label: string,
): { ok: true; values: string[] } | { ok: false; detail: string } {
  if (!raw) return { ok: true, values: [] };
  if (raw.length > MAX_PARAMETER_LENGTH) {
    return {
      ok: false,
      detail: `${label} exceeds ${MAX_PARAMETER_LENGTH} characters`,
    };
  }
  const values = raw
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (values.length > MAX_ITEMS_PER_GROUP) {
    return {
      ok: false,
      detail: `${label} exceeds ${MAX_ITEMS_PER_GROUP} identifiers`,
    };
  }
  return { ok: true, values: [...new Set(values)].sort() };
}

function parseSlugs(
  raw: string | null,
  label: string,
): { ok: true; values: string[] } | { ok: false; detail: string } {
  const grouped = parseGroup(raw, label);
  if (!grouped.ok) return grouped;
  for (const value of grouped.values) {
    if (!slugSchema.safeParse(value).success) {
      return { ok: false, detail: `Malformed ${label} identifier` };
    }
  }
  return grouped;
}

function parseScenarioRefs(
  raw: string | null,
):
  | { ok: true; values: Array<{ unitSlug: string; scenarioSlug: string }> }
  | { ok: false; detail: string } {
  const grouped = parseGroup(raw, 'scenarioRefs');
  if (!grouped.ok) return grouped;
  const values: Array<{ unitSlug: string; scenarioSlug: string }> = [];
  for (const value of grouped.values) {
    const parts = value.split('/');
    if (parts.length !== 2) {
      return { ok: false, detail: 'Malformed scenarioRefs identifier' };
    }
    const [unitSlug, scenarioSlug] = parts;
    if (
      !slugSchema.safeParse(unitSlug).success ||
      !slugSchema.safeParse(scenarioSlug).success
    ) {
      return { ok: false, detail: 'Malformed scenarioRefs identifier' };
    }
    values.push({ unitSlug, scenarioSlug });
  }
  return { ok: true, values };
}

/** Minimal read-only fresh access/version validation for cached restricted views. */
export async function GET(request: Request): Promise<Response> {
  const authResult = await requireActiveIdentity(request);
  if (!authResult.ok) return authResult.response;
  const searchParams = new URL(request.url).searchParams;
  const unitSlugs = parseSlugs(searchParams.get('unitSlugs'), 'unitSlugs');
  if (!unitSlugs.ok) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: unitSlugs.detail,
    });
  }
  const scenarioRefs = parseScenarioRefs(searchParams.get('scenarioRefs'));
  if (!scenarioRefs.ok) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: scenarioRefs.detail,
    });
  }
  const bannerGroup = parseGroup(searchParams.get('bannerIds'), 'bannerIds');
  if (!bannerGroup.ok) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: bannerGroup.detail,
    });
  }
  if (bannerGroup.values.some((id) => !uuidV7Schema.safeParse(id).success)) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Malformed bannerIds identifier',
    });
  }
  const resultGroup = parseGroup(
    searchParams.get('resultSlugs'),
    'resultSlugs',
  );
  if (!resultGroup.ok) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: resultGroup.detail,
    });
  }
  if (
    resultGroup.values.some(
      (slug) => !sessionSlugSchema.safeParse(slug).success,
    )
  ) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: 'Malformed resultSlugs identifier',
    });
  }
  const catalogResult = parseCatalogQueryParam(searchParams.get('catalog'));
  if (!catalogResult.ok) {
    return domainFailureResponse(request, {
      status: 422,
      code: 'VALIDATION_FAILED',
      detail: catalogResult.detail,
    });
  }
  const snapshot = await getAccessSnapshot(
    getAuthDb(),
    authResult.identity.profile,
    authResult.identity.profileId,
    {
      unitSlugs: unitSlugs.values,
      scenarios: scenarioRefs.values,
      bannerIds: bannerGroup.values,
      resultSlugs: resultGroup.values,
      catalog: catalogResult.query,
    },
  );
  return jsonResponse(request, 200, snapshot);
}
