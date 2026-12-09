import type { ReactNode } from 'react';
import { StudentProtectedDashboard } from '@/features/application/student-protected-dashboard';
import { ProtectedRoleGuard } from '@/features/application/protected-layout-guard';

export const dynamic = 'force-dynamic';

export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoleGuard role="student">
      {(profile) => (
        <StudentProtectedDashboard
          profile={profile}
          preferredLocale={profile.preferredLocale}
        >
          {children}
        </StudentProtectedDashboard>
      )}
    </ProtectedRoleGuard>
  );
}
