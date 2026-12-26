import type { components } from '@/contracts/generated/api-types';
import type { Profile } from '@/contracts/dto';
import type { UiIdentity } from '@/lib/ui/types';
import type { TimeZone } from '@/lib/time-zone';

export type ActivityType = components['schemas']['ActivityType'];
export type SessionSummary = components['schemas']['SessionSummary'];
export type LecturerResultSummary =
  components['schemas']['LecturerResultSummary'];
export type StatisticsView = components['schemas']['StatisticsView'];
export type PilotStatistics = components['schemas']['PilotStatistics'];
export type ScoreSeries = components['schemas']['ScoreSeries'];
export type StatusCounts = components['schemas']['StatusCounts'];
export type ActivityBreakdown = components['schemas']['ActivityBreakdown'];

export const SYNTHETIC_FIXTURE_SOURCE = 'synthetic_fixture' as const;

export type DashboardDataSource = typeof SYNTHETIC_FIXTURE_SOURCE;

export type DashboardState = 'ready' | 'loading' | 'error' | 'empty';

export type DashboardIdentity = Profile | UiIdentity;

export function toUiIdentity(identity: DashboardIdentity): UiIdentity {
  if ('displayName' in identity) {
    return identity;
  }
  return {
    displayName: identity.name,
    email: identity.email,
    role: identity.role,
  };
}

export interface SyntheticFixtureMeta {
  readonly isSynthetic: true;
  readonly source: DashboardDataSource;
  readonly fixtureId: string;
  readonly persisted: false;
  readonly note: string;
}

export interface StudentActivitySummary {
  activityType: ActivityType;
  statistics: StatisticsView;
}

export type SyntheticStudentActivitySummary = StudentActivitySummary;

export type StudentBannerTone =
  'fuchsia' | 'conversation' | 'ai-activity' | 'vocab-focus';

export interface BannerImageMetadata {
  /** Public path of the banner artwork. */
  readonly src: string;
  /** Accessible alternative text, or an empty string for decorative art. */
  readonly alt: string;
  /** Intrinsic width in pixels, used to reserve layout space. */
  readonly width: number;
  readonly height: number;
}

export type StudentBannerRoute =
  '/app/learning' | '/app/history' | '/app/settings';

export type BannerAction =
  | {
      readonly kind: 'route';
      readonly label: string;
      readonly route: StudentBannerRoute;
    }
  | {
      readonly kind: 'custom';
      readonly label: string;
      readonly href: string;
      readonly openInNewTab?: boolean;
    };

/**
 * Normalizes a custom banner CTA URL, allowing relative app paths (`/…`) or
 * `http(s):` URLs while rejecting unsafe schemes such as `javascript:`.
 */
export function normalizeBannerCustomHref(
  raw: string | null | undefined,
): string | null {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? null : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface StudentBannerSlide {
  readonly id: string;
  readonly tone: StudentBannerTone;
  readonly badgeLabel?: string;
  readonly title: string;
  readonly description: string;
  /** Optional call to action rendered as a button on the banner. */
  readonly action?: BannerAction;
  /** Optional artwork; slides without it fall back to the editorial surface. */
  readonly image?: BannerImageMetadata;
}

export interface LocalizedBannerText {
  readonly badgeLabel: string;
  readonly title: string;
  readonly description: string;
  readonly actionLabel: string;
  readonly imageAlt: string;
}

export interface BannerImageDraft extends BannerImageMetadata {
  /** Original uncropped source URL so the 4:1 crop can be adjusted anytime. */
  readonly originalSrc?: string;
  /** Original uploaded file name for display in the dropzone summary. */
  readonly fileName?: string;
}

export interface StudentBannerDraft {
  readonly id: string;
  readonly isActive: boolean;
  readonly tone: StudentBannerTone;
  readonly actionEnabled: boolean;
  readonly actionKind: 'route' | 'custom';
  readonly actionRoute: StudentBannerRoute;
  readonly actionCustomHref: string;
  readonly actionOpenInNewTab: boolean;
  readonly image?: BannerImageDraft;
  readonly locales: Record<'en' | 'id', LocalizedBannerText>;
}

export type DashboardResourceState = 'ready' | 'loading' | 'error';

export interface StudentProgressSummary {
  status: 'ready' | 'empty' | 'unavailable';
  completedActivities: number | null;
  totalActivities: number | null;
  percent: number | null;
  byUnit: Readonly<
    Record<
      string,
      {
        status: 'ready' | 'empty' | 'unavailable';
        completedActivities: number | null;
        totalActivities: number | null;
        percent: number | null;
      }
    >
  >;
}

export interface StudentLearningUnitView {
  unitSlug: string;
  unitTitle: string;
  unitSummary: string | null;
  scenarioCount: number;
  objectivesCount: number;
  enabledActivities: readonly ActivityType[];
  href: string;
}

export interface StudentAttemptSummary {
  sessionCount: number;
  scoredCount: number;
  withoutScoreCount: number;
  pendingCount: number;
  withheldCount: number;
  pendingOrWithheldCount: number;
  failedOrCancelledCount: number;
}

export interface StudentDashboardData {
  progress: StudentProgressSummary;
  learningUnits: readonly StudentLearningUnitView[];
  activityStatistics: readonly StudentActivitySummary[];
  recentActivities: readonly SessionSummary[];
  attemptSummary: StudentAttemptSummary | null;
  sectionStates: {
    learning: DashboardResourceState;
    history: DashboardResourceState;
    statistics: DashboardResourceState;
  };
}

export interface LecturerDashboardSummary {
  calculatedAt: string;
  participantCount: number;
  totalSessions: number;
  completedInteractionCount: number;
  scoredSessionCount: number;
  statusCounts: StatusCounts;
  activityBreakdown: readonly ActivityBreakdown[];
}

export interface LecturerStudentStat {
  studentSlug: string;
  studentLabel: string;
  sessionCount: number;
  completedInteractionCount: number;
  conversationSessions: number;
  activitySessions: number;
  vocabFocusSessions: number;
  nonScoredSessions: number;
  lastActivityAt: string;
}

export interface LecturerUnitStat {
  unitSlug: string;
  unitTitle: string;
  publicationStatus: 'draft' | 'published' | 'unavailable';
  scenarioCount: number | null;
  sessionCount: number;
  conversationSessions: number;
  activitySessions: number;
  vocabFocusSessions: number;
  href: string;
}

export interface LecturerReportingPeriod {
  from: string | null;
  to: string | null;
  timezone: TimeZone;
}

export type CefrLevel =
  components['schemas']['LecturerDashboard']['cefrDistribution'][number]['cefrLevel'];

export interface LecturerDailyTrendPoint {
  date: string;
  totalSessions: number;
  conversationSessions: number;
  activitySessions: number;
  vocabFocusSessions: number;
  completedInteractions: number;
}

export interface LecturerCefrBucket {
  cefrLevel: CefrLevel;
  totalCount: number;
  conversationCount: number;
  activityCount: number;
  vocabFocusCount: number;
}

export interface LecturerWorkspaceSummary {
  activeStudents: number;
  inactiveStudents: number;
  activeLecturers: number;
  pendingInvitations: number;
  publishedUnits: number;
  draftUnits: number;
  publishedScenarios: number;
  draftScenarios: number;
  activeBanners: number;
  totalBanners: number;
}

export interface LecturerTableLimit {
  returnedCount: number;
  totalCount: number;
  truncated: boolean;
}
export interface LecturerDashboardData {
  calculatedAt: string;
  reportingPeriod?: LecturerReportingPeriod;
  summary: LecturerDashboardSummary;
  activityStatistics: PilotStatistics;
  unitStatistics: readonly LecturerUnitStat[];
  studentStatistics: readonly LecturerStudentStat[];
  recentActivities: readonly LecturerResultSummary[];
  dailyActivityTrend: readonly LecturerDailyTrendPoint[];
  cefrDistribution: readonly LecturerCefrBucket[];
  workspaceSummary: LecturerWorkspaceSummary;
  tableLimits: {
    unitStatistics: LecturerTableLimit;
    studentStatistics: LecturerTableLimit;
    dailyActivityTrend: LecturerTableLimit;
  };
}
