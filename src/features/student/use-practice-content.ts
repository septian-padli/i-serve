'use client';

import { useQuery } from '@tanstack/react-query';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import type { ScenarioPublic, UnitPublic } from '@/contracts/dto';
import { CACHE_TTL_MS } from '@/lib/query/query-client';
import { keys } from '@/lib/query/keys';

/**
 * Shared published unit + scenario content for focused-practice views
 * (Activity, Conversation, Vocab Focus). It uses the same cache keys as Unit
 * Detail and the catalog so opening practice after viewing the unit is warm,
 * while every session start still performs its own server-authoritative
 * publication and access check through the existing session endpoints.
 */
export function usePracticeContent(input: {
  readonly unitSlug: string;
  readonly scenarioSlug: string;
  readonly initialUnit?: UnitPublic | null;
  readonly initialScenario?: ScenarioPublic | null;
}): {
  publicUnit: UnitPublic | null;
  publicScenario: ScenarioPublic | null;
  loadState: 'loading' | 'ready' | 'not_found' | 'error';
  retry: () => void;
} {
  const { profile } = useProtectedSession();
  const hasInitial =
    input.initialUnit !== undefined && input.initialScenario !== undefined;
  const unitQuery = useQuery({
    queryKey: keys.publicUnit(profile.slug, input.unitSlug),
    queryFn: ({ signal }) =>
      m02Client.getPublicUnit(input.unitSlug, { signal }),
    enabled: !hasInitial && profile.role === 'student',
    staleTime: CACHE_TTL_MS.publishedContent,
    retry: false,
  });
  const scenarioQuery = useQuery({
    queryKey: keys.publicScenario(
      profile.slug,
      input.unitSlug,
      input.scenarioSlug,
    ),
    queryFn: ({ signal }) =>
      m02Client.getPublicScenario(input.unitSlug, input.scenarioSlug, {
        signal,
      }),
    enabled: !hasInitial && profile.role === 'student',
    staleTime: CACHE_TTL_MS.publishedContent,
    retry: false,
  });
  const retry = () => {
    void unitQuery.refetch();
    void scenarioQuery.refetch();
  };
  if (hasInitial) {
    const ok = Boolean(input.initialUnit && input.initialScenario);
    return {
      publicUnit: input.initialUnit ?? null,
      publicScenario: input.initialScenario ?? null,
      loadState: ok ? 'ready' : 'not_found',
      retry: () => {},
    };
  }
  const error = unitQuery.error ?? scenarioQuery.error;
  const notFound =
    error instanceof ApiProblemError &&
    (error.status === 404 || error.status === 400);
  const loadState: 'loading' | 'ready' | 'not_found' | 'error' = error
    ? notFound
      ? 'not_found'
      : 'error'
    : unitQuery.data && scenarioQuery.data
      ? 'ready'
      : 'loading';
  return {
    publicUnit: unitQuery.data ?? null,
    publicScenario: scenarioQuery.data ?? null,
    loadState,
    retry,
  };
}
