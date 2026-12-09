'use client';

import type { ReactNode } from 'react';
import type { Profile } from '@/contracts/dto/profile';
import { createInitialLecturerScenarioConfigs } from '@/features/prototype/lecturer-fixtures';
import { applyLecturerAction } from '@/features/prototype/lecturer-store';
import type { UiLocale } from '@/lib/ui/types';
import { ProtectedDashboard } from './protected-dashboard';

const LECTURER_CONFIGS = createInitialLecturerScenarioConfigs();
const INITIAL_STATE = { lecturerScenarioConfigs: LECTURER_CONFIGS };

/**
 * Lecturer-only entry to the persistent prototype shell. Keeping the Lecturer
 * fixture import in this module keeps hidden config out of Student route chunks.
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
    >
      {children}
    </ProtectedDashboard>
  );
}
