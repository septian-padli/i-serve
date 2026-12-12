'use client';

import type { ReactNode } from 'react';
import { LecturerShell } from '@/components/layout/lecturer-shell';
import type { Profile } from '@/contracts/dto/profile';
import { LecturerDashboard } from '@/features/dashboard/lecturer-dashboard';
import { createInitialLecturerScenarioConfigs } from '@/features/prototype/lecturer-fixtures';
import { applyLecturerAction } from '@/features/prototype/lecturer-store';
import type { UiLocale } from '@/lib/ui/types';
import { ProtectedDashboard } from './protected-dashboard';

const LECTURER_CONFIGS = createInitialLecturerScenarioConfigs();
const INITIAL_STATE = { lecturerScenarioConfigs: LECTURER_CONFIGS };
const LECTURER_ROUTES = [
  '/admin',
  '/admin/learning',
  '/admin/banners',
  '/admin/users',
  '/admin/results',
  '/admin/settings',
] as const;

/**
 * Lecturer-only entry to the persistent prototype shell. Keeping the Lecturer
 * fixture, shell and dashboard imports in this module keeps them out of Student
 * route chunks.
 */
export function LecturerProtectedDashboard({
  profile,
  preferredLocale,
  children,
}: {
  profile: Profile;
  preferredLocale: UiLocale | null;
  children: ReactNode;
}) {
  return (
    <ProtectedDashboard
      profile={profile}
      preferredLocale={preferredLocale}
      initialStateExtension={INITIAL_STATE}
      lecturerHandler={applyLecturerAction}
      Shell={LecturerShell}
      Dashboard={LecturerDashboard}
      availableRoutes={LECTURER_ROUTES}
    >
      {children}
    </ProtectedDashboard>
  );
}
