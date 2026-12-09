'use client';

import { LecturerDashboard, StudentDashboard } from '@/features/dashboard';
import { useProtectedSession } from './protected-dashboard';

export function ProtectedDashboardRoute() {
  const { profile, locale } = useProtectedSession();
  return profile.role === 'lecturer' ? (
    <LecturerDashboard profile={profile} locale={locale} />
  ) : (
    <StudentDashboard profile={profile} locale={locale} />
  );
}
