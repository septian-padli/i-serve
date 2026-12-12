import {
  BookOpen,
  ChartNoAxesCombined,
  History,
  House,
  Images,
  LayoutDashboard,
  Mic,
  Route,
  Settings,
  Users,
} from 'lucide-react';
import type { NavIconKey } from '@/lib/ui/types';

export interface NavIconProps {
  name: NavIconKey;
  className?: string;
}

export function NavIcon({ name, className }: NavIconProps) {
  switch (name) {
    case 'house':
      return <House className={className} aria-hidden="true" />;
    case 'book-open':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'history':
      return <History className={className} aria-hidden="true" />;
    case 'settings':
      return <Settings className={className} aria-hidden="true" />;
    case 'layout-dashboard':
      return <LayoutDashboard className={className} aria-hidden="true" />;
    case 'images':
      return <Images className={className} aria-hidden="true" />;
    case 'users':
      return <Users className={className} aria-hidden="true" />;
    case 'chart-no-axes-combined':
      return <ChartNoAxesCombined className={className} aria-hidden="true" />;
    case 'mic':
      return <Mic className={className} aria-hidden="true" />;
    case 'route':
      return <Route className={className} aria-hidden="true" />;
  }
}
