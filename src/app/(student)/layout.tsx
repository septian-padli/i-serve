import type { ReactNode } from 'react';
import { ProtectedDashboard } from '@/features/application/protected-dashboard';
import { ProtectedRoleGuard } from '@/features/application/protected-layout-guard';

export const dynamic = 'force-dynamic';

export default function StudentLayout({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoleGuard role="student">
      {(profile) => (
        <ProtectedDashboard
          profile={profile}
          preferredLocale={profile.preferredLocale}
        >
          {children}
        </ProtectedDashboard>
      )}
    </ProtectedRoleGuard>
  );
}
