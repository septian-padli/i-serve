import type { ReactNode } from 'react';
import { LecturerProtectedDashboard } from '@/features/application/lecturer-protected-dashboard';
import { ProtectedRoleGuard } from '@/features/application/protected-layout-guard';

export const dynamic = 'force-dynamic';

export default function LecturerLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoleGuard role="lecturer">
      {(profile) => (
        <LecturerProtectedDashboard
          profile={profile}
          preferredLocale={profile.preferredLocale}
        >
          {children}
        </LecturerProtectedDashboard>
      )}
    </ProtectedRoleGuard>
  );
}
