import type { Role } from '@/infrastructure/auth/guard';

/** Workspace entry for each product role; shared by guards and public pages. */
export const WORKSPACE_PATH: Record<Role, string> = {
  student: '/app',
  lecturer: '/admin',
};
