import type { ServerEnvironment } from '../../infrastructure/config/env';

export type AiAccessPolicyMode = 'open' | 'internal_qa_only';

export interface AiAccessPolicy {
  mode: AiAccessPolicyMode;
  /** Exact opaque profile slugs allowed to create AI sessions in QA mode. */
  allowedProfileSlugs: ReadonlySet<string>;
}

export type AiAccessPolicyEnvironment = Pick<
  ServerEnvironment,
  | 'ISERVE_DEPLOYMENT_PROFILE'
  | 'ISERVE_AI_ACCESS_POLICY'
  | 'ISERVE_INTERNAL_QA_PROFILE_SLUGS'
>;

export interface AiAccessFailure {
  status: 403;
  code: 'PERMISSION_DENIED';
  detail: string;
}

export type AiAccessDecision =
  | { ok: true; mode: AiAccessPolicyMode }
  | { ok: false; failure: AiAccessFailure };

const PROFILE_SLUG_PATTERN = /^usr-[A-Za-z0-9_-]{22,}$/;

/**
 * Parses the server-owned paid-AI access policy.
 *
 * `client` deployments default fail-closed to `internal_qa_only` when the
 * policy variable is omitted, so adding a public client environment never
 * silently grants every self-registered account paid provider access. Other
 * profiles preserve the historical `open` default for local tests and demos.
 */
export function resolveAiAccessPolicy(
  environment: AiAccessPolicyEnvironment,
): AiAccessPolicy {
  const rawPolicy = environment.ISERVE_AI_ACCESS_POLICY.trim().toLowerCase();
  const mode: AiAccessPolicyMode =
    rawPolicy === 'open'
      ? 'open'
      : rawPolicy === 'internal_qa_only'
        ? 'internal_qa_only'
        : rawPolicy === ''
          ? environment.ISERVE_DEPLOYMENT_PROFILE === 'client'
            ? 'internal_qa_only'
            : 'open'
          : (() => {
              throw new Error(
                'ISERVE_AI_ACCESS_POLICY must be open or internal_qa_only',
              );
            })();
  const allowedProfileSlugs = new Set<string>();
  for (const token of environment.ISERVE_INTERNAL_QA_PROFILE_SLUGS.split(',')) {
    const slug = token.trim();
    if (slug === '') continue;
    if (!PROFILE_SLUG_PATTERN.test(slug)) {
      throw new Error(
        'ISERVE_INTERNAL_QA_PROFILE_SLUGS must contain comma-separated usr-... profile slugs',
      );
    }
    allowedProfileSlugs.add(slug);
  }
  return { mode, allowedProfileSlugs };
}

/**
 * Checks whether an authenticated profile may create an AI-backed learning
 * session. The caller must pass the server-loaded profile; no request body,
 * session storage or client header is consulted here.
 */
export function evaluateAiSessionAccess(
  profile: { slug: string; status: string },
  policy: AiAccessPolicy,
): AiAccessDecision {
  if (profile.status !== 'active') {
    return {
      ok: false,
      failure: {
        status: 403,
        code: 'PERMISSION_DENIED',
        detail: 'Account is inactive',
      },
    };
  }
  if (policy.mode === 'open') {
    return { ok: true, mode: 'open' };
  }
  if (policy.allowedProfileSlugs.has(profile.slug)) {
    return { ok: true, mode: 'internal_qa_only' };
  }
  return {
    ok: false,
    failure: {
      status: 403,
      code: 'PERMISSION_DENIED',
      detail: 'AI activity access is limited to approved internal QA accounts',
    },
  };
}
