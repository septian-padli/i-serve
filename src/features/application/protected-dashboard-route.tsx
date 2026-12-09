'use client';

import { createElement } from 'react';
import {
  useProtectedDashboardView,
  useProtectedSession,
} from './protected-dashboard';

export function ProtectedDashboardRoute() {
  const { profile, locale } = useProtectedSession();
  const Dashboard = useProtectedDashboardView();
  return createElement(Dashboard, { profile, locale });
}
