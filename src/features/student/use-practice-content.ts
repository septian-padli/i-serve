'use client';
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useProtectedSession } from '@/features/application/protected-dashboard';
import {
  ApiProblemError,
  m02Client,
} from '@/features/learning-content/api-client';
import type { ScenarioPublic, UnitPublic } from '@/contracts/dto';
import { useAuthorizedQuery } from '@/lib/query/scoped-queries';
import { keys } from '@/lib/query/keys';
import { consumeIntentPrefetch } from '@/lib/query/intent-prefetch';
import { unitAccessRequest } from './unit-cache';

/**
 * Shared published unit + scenario content for focused-practice views
 * (Activity, Conversation, Vocab Focus). It uses the same authorized cache
 * keys as Unit Detail and the catalog so opening practice after viewing the
 * unit is warm, while a fresh access snapshot still gates every cached entry.
 * Each session start keeps its own server-authoritative publication and
 * access check through the existing session endpoints.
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
  const queryClient = useQueryClient();
  const { profile } = useProtectedSession();
  const hasInitial =
    input.initialUnit !== undefined && input.initialScenario !== undefined;
  const allowInitial = typeof window === 'undefined';
  const scenarioQueryKey = React.useMemo(
    () => keys.publicScenario(profile.slug, input.unitSlug, input.scenarioSlug),
    [profile.slug, input.unitSlug, input.scenarioSlug],
  );
  const scenarioFetcher = React.useCallback(
    ({ signal }: { signal: AbortSignal }) => {
      const prefetched = consumeIntentPrefetch<ScenarioPublic>(
        queryClient,
        scenarioQueryKey,
        signal,
      );
      return (
        prefetched ??
        m02Client.getPublicScenario(input.unitSlug, input.scenarioSlug, {
          signal,
        })
      );
    },
    [queryClient, scenarioQueryKey, input.unitSlug, input.scenarioSlug],
  );
  const unitQuery = useAuthorizedQuery<UnitPublic>({
    profileSlug: profile.slug,
    role: 'student',
    queryKey: keys.publicUnit(profile.slug, input.unitSlug),
    fetch: ({ signal }) => m02Client.getPublicUnit(input.unitSlug, { signal }),
    access: unitAccessRequest(input.unitSlug),
    validateBeforeFetch: true,
    ttl: 'publishedContent',
    enabled: profile.role === 'student',
  });
  const scenarioQuery = useAuthorizedQuery<ScenarioPublic>({
    profileSlug: profile.slug,
    role: 'student',
    queryKey: scenarioQueryKey,
    fetch: scenarioFetcher,
    access: {
      unitSlugs: [input.unitSlug],
      scenarioRefs: [
        { unitSlug: input.unitSlug, scenarioSlug: input.scenarioSlug },
      ],
    },
    validateBeforeFetch: true,
    ttl: 'publishedContent',
    enabled: profile.role === 'student',
  });
  const retry = () => {
    unitQuery.refetch();
    scenarioQuery.refetch();
  };
  const error =
    unitQuery.status === 'error'
      ? unitQuery.error
      : scenarioQuery.status === 'error'
        ? scenarioQuery.error
        : null;
  const notFound =
    error instanceof ApiProblemError &&
    (error.status === 404 || error.status === 400 || error.status === 403);
  // SSR fixture props may fill server markup, but client revisits require a
  // fresh validated query response before restricted content is displayed.
  const initialUnitDisplay = allowInitial ? input.initialUnit : undefined;
  const initialScenarioDisplay = allowInitial
    ? input.initialScenario
    : undefined;
  const publicUnit = error
    ? null
    : (unitQuery.data ?? initialUnitDisplay ?? null);
  const publicScenario = error
    ? null
    : (scenarioQuery.data ?? initialScenarioDisplay ?? null);
  const loadState: 'loading' | 'ready' | 'not_found' | 'error' = error
    ? notFound
      ? 'not_found'
      : 'error'
    : unitQuery.status === 'ready' && scenarioQuery.status === 'ready'
      ? 'ready'
      : allowInitial && hasInitial
        ? input.initialUnit && input.initialScenario
          ? 'ready'
          : 'not_found'
        : 'loading';
  return {
    publicUnit,
    publicScenario,
    loadState,
    retry,
  };
}
