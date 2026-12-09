'use client';
import type { ReactNode } from 'react';
import { StudentShell } from '@/components/layout/student-shell';
import { StudentDashboard } from '@/features/dashboard/student-dashboard';
import type { Profile } from '@/contracts/dto/profile';
import type { UiLocale } from '@/lib/ui/types';
import { ProtectedDashboard } from './protected-dashboard';
const STUDENT_ROUTES = [
  '/app',
  '/app/learning',
  '/app/history',
  '/app/settings',
] as const;
/**
 * Student-only entry to the persistent prototype shell. Supplying the Student
 * shell and dashboard here keeps Lecturer components out of Student chunks.
 */
export function StudentProtectedDashboard({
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
      Shell={StudentShell}
      Dashboard={StudentDashboard}
      availableRoutes={STUDENT_ROUTES}
      focusedPractice
    >
      {children}
    </ProtectedDashboard>
  );
}
