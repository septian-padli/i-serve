import { describe, expect, test } from 'bun:test';
import { problemSchema } from '../../src/contracts/dto';
import {
  evaluateAiSessionAccess,
  resolveAiAccessPolicy,
  type AiAccessPolicyEnvironment,
} from '../../src/features/access/ai-access-policy';
import { authorizeAiAccess } from '../../src/features/access/session-access';
import { domainFailureResponse } from '../../src/features/conversation/http';

const QA_SLUG = 'usr-abcdefghijklmnopqrstuv';
const OTHER_SLUG = 'usr-zyxwvutsrqponmlkjihgfe';

function environment(
  overrides: Partial<Record<keyof AiAccessPolicyEnvironment, string>> = {},
): AiAccessPolicyEnvironment {
  return {
    ISERVE_DEPLOYMENT_PROFILE: 'local',
    ISERVE_AI_ACCESS_POLICY: '',
    ISERVE_INTERNAL_QA_PROFILE_SLUGS: '',
    ...overrides,
  } as AiAccessPolicyEnvironment;
}

describe('resolveAiAccessPolicy', () => {
  test('keeps the open default for local, ci and demo profiles', () => {
    for (const profile of ['local', 'ci', 'demo'] as const) {
      const policy = resolveAiAccessPolicy(
        environment({ ISERVE_DEPLOYMENT_PROFILE: profile }),
      );
      expect(policy.mode).toBe('open');
      expect(policy.allowedProfileSlugs.size).toBe(0);
    }
  });

  test('client profile fails closed to internal_qa_only when the policy is unset', () => {
    for (const raw of ['', '   ']) {
      const policy = resolveAiAccessPolicy(
        environment({
          ISERVE_DEPLOYMENT_PROFILE: 'client',
          ISERVE_AI_ACCESS_POLICY: raw,
        }),
      );
      expect(policy.mode).toBe('internal_qa_only');
      expect(policy.allowedProfileSlugs.size).toBe(0);
    }
  });

  test('parses explicit policies and refuses unknown values', () => {
    expect(
      resolveAiAccessPolicy(environment({ ISERVE_AI_ACCESS_POLICY: ' open ' }))
        .mode,
    ).toBe('open');
    expect(
      resolveAiAccessPolicy(
        environment({ ISERVE_AI_ACCESS_POLICY: 'internal_qa_only' }),
      ).mode,
    ).toBe('internal_qa_only');
    for (const raw of ['everyone', 'internal-qa-only', 'admin']) {
      expect(() =>
        resolveAiAccessPolicy(environment({ ISERVE_AI_ACCESS_POLICY: raw })),
      ).toThrow('ISERVE_AI_ACCESS_POLICY must be open or internal_qa_only');
    }
  });

  test('parses comma-separated opaque slugs and rejects malformed entries', () => {
    const policy = resolveAiAccessPolicy(
      environment({
        ISERVE_AI_ACCESS_POLICY: 'internal_qa_only',
        ISERVE_INTERNAL_QA_PROFILE_SLUGS: ` ${QA_SLUG} , ,${OTHER_SLUG} `,
      }),
    );
    expect([...policy.allowedProfileSlugs].sort()).toEqual(
      [QA_SLUG, OTHER_SLUG].sort(),
    );

    for (const raw of [
      'usr-short',
      'qa@example.com',
      `good,${'x'.repeat(30)}`,
    ]) {
      expect(() =>
        resolveAiAccessPolicy(
          environment({
            ISERVE_AI_ACCESS_POLICY: 'internal_qa_only',
            ISERVE_INTERNAL_QA_PROFILE_SLUGS: raw,
          }),
        ),
      ).toThrow(
        'ISERVE_INTERNAL_QA_PROFILE_SLUGS must contain comma-separated usr-... profile slugs',
      );
    }
  });
});

describe('evaluateAiSessionAccess', () => {
  test('open mode allows active profiles and denies inactive ones', () => {
    const policy = resolveAiAccessPolicy(environment());
    expect(
      evaluateAiSessionAccess({ slug: OTHER_SLUG, status: 'active' }, policy),
    ).toEqual({ ok: true, mode: 'open' });
    expect(
      evaluateAiSessionAccess({ slug: OTHER_SLUG, status: 'inactive' }, policy),
    ).toEqual({
      ok: false,
      failure: {
        status: 403,
        code: 'PERMISSION_DENIED',
        detail: 'Account is inactive',
      },
    });
  });

  test('internal_qa_only allows only exact allowlisted active slugs', () => {
    const policy = resolveAiAccessPolicy(
      environment({
        ISERVE_AI_ACCESS_POLICY: 'internal_qa_only',
        ISERVE_INTERNAL_QA_PROFILE_SLUGS: QA_SLUG,
      }),
    );
    expect(
      evaluateAiSessionAccess({ slug: QA_SLUG, status: 'active' }, policy),
    ).toEqual({ ok: true, mode: 'internal_qa_only' });
    expect(
      evaluateAiSessionAccess({ slug: QA_SLUG, status: 'inactive' }, policy),
    ).toMatchObject({
      ok: false,
      failure: { status: 403, code: 'PERMISSION_DENIED' },
    });
    for (const slug of [
      OTHER_SLUG,
      `${QA_SLUG}-extra`,
      QA_SLUG.toUpperCase(),
      ` ${QA_SLUG}`,
    ]) {
      expect(
        evaluateAiSessionAccess({ slug, status: 'active' }, policy),
      ).toEqual({
        ok: false,
        failure: {
          status: 403,
          code: 'PERMISSION_DENIED',
          detail:
            'AI activity access is limited to approved internal QA accounts',
        },
      });
    }
  });

  test('client-controlled attributes never grant QA access', () => {
    const policy = resolveAiAccessPolicy(
      environment({
        ISERVE_DEPLOYMENT_PROFILE: 'client',
        ISERVE_AI_ACCESS_POLICY: '',
        ISERVE_INTERNAL_QA_PROFILE_SLUGS: QA_SLUG,
      }),
    );
    const spoofed = {
      slug: OTHER_SLUG,
      status: 'active',
      email: 'dosen@example.com',
      role: 'lecturer',
      isInternalQa: true,
      internalQa: true,
      model: 'gemini-real',
      lesson: 'meet-the-guest',
    };
    expect(evaluateAiSessionAccess(spoofed, policy)).toMatchObject({
      ok: false,
      failure: { status: 403, code: 'PERMISSION_DENIED' },
    });
    const allowlisted = {
      slug: QA_SLUG,
      status: 'active',
      isInternalQa: false,
    };
    expect(evaluateAiSessionAccess(allowlisted, policy)).toEqual({
      ok: true,
      mode: 'internal_qa_only',
    });
  });
});

describe('authorizeAiAccess route composition', () => {
  test('client environment without a policy denies a public Student with RFC 9457', async () => {
    const environmentSource = environment({
      ISERVE_DEPLOYMENT_PROFILE: 'client',
      ISERVE_AI_ACCESS_POLICY: '',
    });
    const decision = authorizeAiAccess(environmentSource, {
      slug: OTHER_SLUG,
      status: 'active',
    });
    expect(decision.ok).toBe(false);
    if (decision.ok) throw new Error('expected denial');

    const request = new Request('http://localhost:3000/api/v1/sessions', {
      method: 'POST',
    });
    const response = domainFailureResponse(request, decision.failure);
    expect(response.status).toBe(403);
    expect(response.headers.get('content-type')).toBe(
      'application/problem+json',
    );
    const problem = problemSchema.parse(await response.json());
    expect(problem.type).toBe('/problems/permission-denied');
    expect(problem.code).toBe('PERMISSION_DENIED');
    expect(problem.detail).toBe(
      'AI activity access is limited to approved internal QA accounts',
    );
  });

  test('allowlisted QA and open local profiles are authorized', () => {
    expect(
      authorizeAiAccess(
        environment({
          ISERVE_DEPLOYMENT_PROFILE: 'client',
          ISERVE_AI_ACCESS_POLICY: 'internal_qa_only',
          ISERVE_INTERNAL_QA_PROFILE_SLUGS: QA_SLUG,
        }),
        { slug: QA_SLUG, status: 'active' },
      ),
    ).toEqual({ ok: true, mode: 'internal_qa_only' });
    expect(
      authorizeAiAccess(environment(), {
        slug: OTHER_SLUG,
        status: 'active',
      }),
    ).toEqual({ ok: true, mode: 'open' });
  });
});
