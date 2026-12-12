export {
  StudentDashboard,
  type StudentDashboardProps,
} from './student-dashboard';
export {
  StudentBannerCarousel,
  type StudentBannerCarouselProps,
  type StudentBannerSlide,
  type StudentBannerTone,
} from './student-banner-carousel';
export {
  LecturerDashboard,
  type LecturerDashboardProps,
} from './lecturer-dashboard';
export {
  ActivityStatsGrid,
  ActivityTypeBadge,
  DashboardStateView,
  OverallCountsSummary,
  SessionOutcomeDisplay,
} from './dashboard-shared';
export { createSyntheticLecturerDashboardFixture } from './synthetic-fixtures';
export {
  getDashboardCommonCopy,
  type DashboardCommonCopy,
} from './dashboard-copy';
export {
  getStudentDashboardCopy,
  type StudentDashboardCopy,
} from './student-dashboard-copy';
export {
  getLecturerDashboardCopy,
  type LecturerDashboardCopy,
} from './lecturer-dashboard-copy';
export {
  SYNTHETIC_FIXTURE_SOURCE,
  toUiIdentity,
  type ActivityType,
  type DashboardDataSource,
  type DashboardIdentity,
  type DashboardState,
  type LecturerDashboardData,
  type LecturerResultSummary,
  type PilotStatistics,
  type ScoreSeries,
  type SessionSummary,
  type StatisticsView,
  type SyntheticContinueLearningItem,
  type SyntheticFixtureMeta,
  type SyntheticLecturerStudentStat,
  type SyntheticLecturerUnitStat,
  type SyntheticStudentActivitySummary,
} from './types';
