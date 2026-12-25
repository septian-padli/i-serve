import { createHash } from 'node:crypto';
import type {
  Objective,
  UnitCard,
  UnitPublic,
  UnitPublicSummary,
} from '../../src/contracts/dto';

/**
 * Deterministic R02 catalog fixtures and the old-behaviour oracle.
 *
 * Everything here is pure: the benchmark read-only path never mutates a
 * database. Integration/E2E helpers consume the same specs to seed an isolated
 * PostgreSQL instance, so the oracle and the seeded rows cannot drift.
 */

export type FixtureActivityType = 'conversation' | 'activity' | 'vocab_focus';

/** Canonical UI order shared by the old catalog and the card contract. */
export const ACTIVITY_ORDER: readonly FixtureActivityType[] = [
  'conversation',
  'activity',
  'vocab_focus',
];

export interface FixtureActivitySpec {
  activityType: FixtureActivityType;
  /** `activity_configurations.enabled`. */
  enabled: boolean;
  /** `activity_configurations.published_version_id IS NOT NULL`. */
  published: boolean;
  versionNo: number;
}

export interface FixtureScenarioSpec {
  slug: string;
  title: string;
  summary: string | null;
  versionNo: number;
  /** `scenarios.published_version_id IS NOT NULL`. */
  published: boolean;
  activities: FixtureActivitySpec[];
}

export interface FixtureProgressSpec {
  /** Synthetic student key; never a real participant. */
  studentKey: string;
  completedActivities: number;
  totalActivities: number;
}

export interface FixtureUnitSpec {
  slug: string;
  title: string;
  summary: string | null;
  versionNo: number;
  /** `learning_units.published_version_id IS NOT NULL`. */
  published: boolean;
  objectives: Objective[];
  scenarios: FixtureScenarioSpec[];
  progress: FixtureProgressSpec[];
  /** Private payload that must never appear in a card response. */
  materials: { type: 'doc'; content: Array<Record<string, unknown>> };
}

export interface CatalogDataset {
  seed: number;
  unitCount: number;
  pageSize: number;
  units: FixtureUnitSpec[];
}

export interface CatalogDatasetManifest {
  seed: number;
  unitCount: number;
  pageSize: number;
  eligibleCount: number;
  pageCount: number;
  lastPageSize: number;
  checksum: string;
}

export interface CatalogPageQuery {
  page: number;
  pageSize: number;
  sort: 'title' | 'slug';
  direction: 'asc' | 'desc';
  search: string;
}

export const DEFAULT_CATALOG_PAGE_QUERY: CatalogPageQuery = {
  page: 1,
  pageSize: 6,
  sort: 'title',
  direction: 'asc',
  search: '',
};

export const BENCHMARK_PAGE_SIZE = 6;
export const BENCHMARK_UNIT_COUNT = 6;
export const SCALE_UNIT_COUNTS = [100, 1000] as const;
/** Matches no seeded title, slug or summary. */
export const EMPTY_SEARCH_TOKEN = 'zzz-no-such-catalog-entry-zzz';

const STUDENT_KEYS = ['student-a', 'student-b', 'student-c'] as const;

// ---------------------------------------------------------------------------
// Six equivalent benchmark units
// ---------------------------------------------------------------------------

const BENCHMARK_TITLES = [
  'Front Desk Check-in',
  'Restaurant Service',
  'Housekeeping Request',
  'Telephone Courtesy',
  'Menu Talk',
  'Concierge Directions',
] as const;

function benchmarkUnit(index: number): FixtureUnitSpec {
  const slug = `bench-unit-${String(index + 1).padStart(2, '0')}`;
  return {
    slug,
    title: BENCHMARK_TITLES[index]!,
    summary: `Synthetic benchmark summary ${index + 1} for equivalent catalog measurement.`,
    versionNo: 1,
    published: true,
    objectives: [
      {
        key: `objective-${index}-a`,
        text: `First synthetic objective ${index}.`,
      },
      {
        key: `objective-${index}-b`,
        text: `Second synthetic objective ${index}.`,
      },
    ],
    scenarios: [
      {
        slug: `bench-scenario-${String(index + 1).padStart(2, '0')}`,
        title: `Benchmark Scenario ${index + 1}`,
        summary: `Synthetic scenario summary ${index + 1}.`,
        versionNo: 1,
        published: true,
        activities: [
          {
            activityType: 'conversation',
            enabled: true,
            published: true,
            versionNo: 1,
          },
          {
            activityType: 'activity',
            enabled: true,
            published: true,
            versionNo: 1,
          },
        ],
      },
    ],
    progress: [
      {
        studentKey: 'student-a',
        completedActivities: index % 2,
        totalActivities: 2,
      },
      { studentKey: 'student-b', completedActivities: 2, totalActivities: 2 },
    ],
    materials: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: `PRIVATE benchmark material ${index}` },
          ],
        },
      ],
    },
  };
}

/**
 * Six structurally equivalent units for every main benchmark run. Only the
 * identifying title/slug and the per-student progress variation differ.
 */
export function sixEquivalentBenchmarkUnits(): FixtureUnitSpec[] {
  return Array.from({ length: BENCHMARK_UNIT_COUNT }, (_, index) =>
    benchmarkUnit(index),
  );
}

/** Structural weight used to prove the six units are equivalent. */
export function structuralWeight(unit: FixtureUnitSpec): {
  objectives: number;
  scenarios: number;
  activities: number;
  summaryLength: number;
} {
  return {
    objectives: unit.objectives.length,
    scenarios: unit.scenarios.length,
    activities: unit.scenarios.reduce(
      (total, scenario) => total + scenario.activities.length,
      0,
    ),
    summaryLength: unit.summary?.length ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Deterministic scale datasets (100 / 1000 units)
// ---------------------------------------------------------------------------

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const SCALE_TOPICS = [
  'front-desk',
  'menu-service',
  'housekeeping',
  'telephone',
] as const;

const IDENTICAL_TITLE = 'Front Desk Essentials';
const UNICODE_TITLE = 'Café Réservation';
const MIXED_CASE_TITLE = 'VIP LOUNGE Welcoming';

function scaleUnit(index: number, random: () => number): FixtureUnitSpec {
  const topic = SCALE_TOPICS[index % SCALE_TOPICS.length]!;
  const slug = `scale-unit-${String(index + 1).padStart(4, '0')}-${topic}`;
  const title =
    index % 10 === 3
      ? IDENTICAL_TITLE
      : index % 17 === 5
        ? UNICODE_TITLE
        : index % 23 === 7
          ? MIXED_CASE_TITLE
          : `Unit ${String(index + 1).padStart(4, '0')} ${topic}`;
  const summary =
    index % 9 === 0
      ? null
      : index % 8 === 0
        ? `Room_#${index} literal underscore marker.`
        : index % 12 === 0
          ? `Backslash \\ marker for ${topic}.`
          : index % 4 === 0
            ? `Discount 50% literal marker for ${topic}.`
            : index % 17 === 5
              ? `Réservation spéciale ${topic}.`
              : `Synthetic summary ${index} for ${topic} operations.`;

  const objectiveCount = index % 4; // 0..3 -> exercises zero/one/two/many objectives.
  const objectives: Objective[] = Array.from(
    { length: objectiveCount },
    (_, objective) => ({
      key: `objective-${index}-${objective}`,
      text: `Objective ${objective + 1} of synthetic unit ${index}.`,
    }),
  );

  const scenarioCount = 1 + Math.floor(random() * 3);
  // Every 11th unit keeps all scenarios draft; every 13th keeps every activity
  // unavailable. Both stay published units but are ineligible.
  const forceDraftScenarios = index % 11 === 0;
  const forceUnavailableActivities = index % 13 === 0;
  const scenarios: FixtureScenarioSpec[] = Array.from(
    { length: scenarioCount },
    (_, scenarioIndex) => {
      const activityCount = Math.floor(random() * 4); // 0..3
      const activities: FixtureActivitySpec[] = Array.from(
        { length: activityCount },
        (_, activityIndex) => {
          const activityType =
            ACTIVITY_ORDER[(index + scenarioIndex + activityIndex) % 3]!;
          const published = !forceUnavailableActivities && random() > 0.25;
          return {
            activityType,
            enabled: published && random() > 0.2,
            published,
            versionNo: 1 + Math.floor(random() * 2),
          };
        },
      );
      return {
        slug: `scale-scenario-${index}-${scenarioIndex}`,
        title: `Scenario ${scenarioIndex + 1} of unit ${index}`,
        summary: scenarioIndex % 2 === 0 ? `Scenario summary ${index}.` : null,
        versionNo: 1 + Math.floor(random() * 2),
        // Second scenarios sometimes stay draft to exercise partial units.
        published:
          !forceDraftScenarios && !(scenarioIndex > 0 && index % 7 === 0),
        activities,
      };
    },
  );

  const published = index % 5 !== 0; // whole unit draft

  const progress: FixtureProgressSpec[] = STUDENT_KEYS.map((studentKey) => ({
    studentKey,
    completedActivities: Math.floor(random() * 6),
    totalActivities: 5,
  }));

  return {
    slug,
    title,
    summary,
    versionNo: 1 + Math.floor(random() * 3),
    published,
    objectives,
    scenarios,
    progress,
    materials: {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: `PRIVATE-MATERIAL-${index} ${topic}` },
          ],
        },
      ],
    },
  };
}

export function buildCatalogDataset(options: {
  unitCount: number;
  seed: number;
  pageSize?: number;
}): CatalogDataset {
  const { unitCount, seed, pageSize = BENCHMARK_PAGE_SIZE } = options;
  const random = createRandom(seed);
  return {
    seed,
    unitCount,
    pageSize,
    units: Array.from({ length: unitCount }, (_, index) =>
      scaleUnit(index, random),
    ),
  };
}

// ---------------------------------------------------------------------------
// Compose specs for DB/browser fixtures
// ---------------------------------------------------------------------------

export function activitySpec(
  activityType: FixtureActivityType,
  options: { enabled?: boolean; published?: boolean; versionNo?: number } = {},
): FixtureActivitySpec {
  const published = options.published ?? true;
  return {
    activityType,
    // The database forbids enabled without a published version.
    enabled: published && (options.enabled ?? true),
    published,
    versionNo: options.versionNo ?? 1,
  };
}

export function scenarioSpec(input: {
  slug: string;
  title?: string;
  summary?: string | null;
  versionNo?: number;
  published?: boolean;
  activities?: FixtureActivitySpec[];
}): FixtureScenarioSpec {
  return {
    slug: input.slug,
    title: input.title ?? `Scenario ${input.slug}`,
    summary: input.summary ?? null,
    versionNo: input.versionNo ?? 1,
    published: input.published ?? true,
    activities: input.activities ?? [],
  };
}

export function unitSpec(
  input: Pick<FixtureUnitSpec, 'slug' | 'title'> & Partial<FixtureUnitSpec>,
): FixtureUnitSpec {
  return {
    slug: input.slug,
    title: input.title,
    summary:
      input.summary === undefined
        ? `Synthetic summary for ${input.title}.`
        : input.summary,
    versionNo: input.versionNo ?? 1,
    published: input.published ?? true,
    objectives: input.objectives ?? [],
    scenarios: input.scenarios ?? [
      scenarioSpec({ slug: `${input.slug}-scenario` }),
    ],
    progress: input.progress ?? [
      { studentKey: 'student-a', completedActivities: 0, totalActivities: 1 },
    ],
    materials: input.materials ?? {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: `PRIVATE-MATERIAL ${input.slug}` }],
        },
      ],
    },
  };
}

// ---------------------------------------------------------------------------
// Old-behaviour oracle
// ---------------------------------------------------------------------------

function activityAvailable(activity: FixtureActivitySpec): boolean {
  return activity.enabled && activity.published;
}

/** Published scenario with at least one enabled+published activity. */
export function visibleScenarios(unit: FixtureUnitSpec): FixtureScenarioSpec[] {
  return unit.scenarios.filter(
    (scenario) =>
      scenario.published &&
      scenario.activities.some((activity) => activityAvailable(activity)),
  );
}

export function isEligibleUnit(unit: FixtureUnitSpec): boolean {
  return unit.published && visibleScenarios(unit).length > 0;
}

/** Union across visible scenarios, in canonical UI order (old card behaviour). */
export function availableActivitiesForUnit(
  unit: FixtureUnitSpec,
): FixtureActivityType[] {
  const available = new Set<FixtureActivityType>();
  for (const scenario of visibleScenarios(unit)) {
    for (const activity of scenario.activities) {
      if (activityAvailable(activity)) available.add(activity.activityType);
    }
  }
  return ACTIVITY_ORDER.filter((activityType) => available.has(activityType));
}

export function expectedCard(unit: FixtureUnitSpec): UnitCard | null {
  if (!isEligibleUnit(unit)) return null;
  return {
    slug: unit.slug,
    title: unit.title,
    summary: unit.summary,
    objectives: unit.objectives.slice(0, 2),
    objectiveCount: unit.objectives.length,
    scenarioCount: visibleScenarios(unit).length,
    availableActivities: availableActivitiesForUnit(unit),
    version: unit.versionNo,
  };
}

/** Default (non-card) list item shape stayed unchanged in R02. */
export function expectedListSummary(unit: FixtureUnitSpec): UnitPublicSummary {
  return { slug: unit.slug, title: unit.title, summary: unit.summary };
}

/**
 * Independent oracle: derives the card from a detail payload using only the
 * old detail semantics (public scenarios already filtered by the API).
 */
export function cardFromPublicUnit(unit: UnitPublic): UnitCard {
  const available = new Set<FixtureActivityType>();
  for (const scenario of unit.scenarios) {
    for (const activity of scenario.activities) {
      if (activity.available) available.add(activity.activityType);
    }
  }
  return {
    slug: unit.slug,
    title: unit.title,
    summary: unit.summary,
    objectives: unit.objectives.slice(0, 2),
    objectiveCount: unit.objectives.length,
    scenarioCount: unit.scenarios.length,
    availableActivities: ACTIVITY_ORDER.filter((type) => available.has(type)),
    version: unit.version,
  };
}

export function normalizeSearch(search: string): string {
  return search.trim().toLowerCase();
}

/** Old list search: literal substring over title, slug and summary. */
export function matchesCatalogSearch(
  unit: FixtureUnitSpec,
  search: string,
): boolean {
  const normalized = normalizeSearch(search);
  if (!normalized) return true;
  return (
    unit.title.toLowerCase().includes(normalized) ||
    unit.slug.toLowerCase().includes(normalized) ||
    (unit.summary ?? '').toLowerCase().includes(normalized)
  );
}

/**
 * Stable ordering with a unique slug tie-breaker. Direction applies to the
 * primary field; the tie-breaker stays ascending so the order is total.
 */
export function sortCatalogUnits(
  units: readonly FixtureUnitSpec[],
  sort: 'title' | 'slug',
  direction: 'asc' | 'desc',
): FixtureUnitSpec[] {
  return [...units].sort((left, right) => {
    const primary =
      sort === 'title'
        ? left.title.localeCompare(right.title)
        : left.slug.localeCompare(right.slug);
    const directed = direction === 'desc' ? -primary : primary;
    if (directed !== 0) return directed;
    return left.slug.localeCompare(right.slug);
  });
}

export function expectedCatalogPage(
  dataset: CatalogDataset,
  query: CatalogPageQuery = DEFAULT_CATALOG_PAGE_QUERY,
): { items: UnitCard[]; total: number } {
  const eligible = dataset.units
    .filter(isEligibleUnit)
    .filter((unit) => matchesCatalogSearch(unit, query.search));
  const ordered = sortCatalogUnits(eligible, query.sort, query.direction);
  const offset = (query.page - 1) * query.pageSize;
  return {
    items: ordered
      .slice(offset, offset + query.pageSize)
      .map((unit) => expectedCard(unit)!),
    total: eligible.length,
  };
}

// ---------------------------------------------------------------------------
// Deterministic manifest / checksum
// ---------------------------------------------------------------------------

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(',')}]`;
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export function datasetChecksum(dataset: CatalogDataset): string {
  return createHash('sha256').update(canonicalJson(dataset)).digest('hex');
}

export function datasetManifest(
  dataset: CatalogDataset,
): CatalogDatasetManifest {
  const eligibleCount = dataset.units.filter(isEligibleUnit).length;
  const pageCount = Math.ceil(eligibleCount / dataset.pageSize);
  return {
    seed: dataset.seed,
    unitCount: dataset.unitCount,
    pageSize: dataset.pageSize,
    eligibleCount,
    pageCount,
    lastPageSize:
      eligibleCount === 0
        ? 0
        : eligibleCount % dataset.pageSize || dataset.pageSize,
    checksum: datasetChecksum(dataset),
  };
}

// ---------------------------------------------------------------------------
// Collection mutations (kept separate from the read-only benchmark dataset)
// ---------------------------------------------------------------------------

const MUTATION_PAGE_SIZE = 6;
const MUTATION_UNIT_COUNT = 12;

/** Twelve eligible units with distinct titles: pages 1-2 full, page 3 empty. */
export function buildMutationDataset(): CatalogDataset {
  const units = Array.from({ length: MUTATION_UNIT_COUNT }, (_, index) => {
    const unit = benchmarkUnit(index % BENCHMARK_UNIT_COUNT);
    return {
      ...unit,
      slug: `mutation-unit-${String(index + 1).padStart(2, '0')}`,
      title: `Mutation Unit ${String(index + 1).padStart(2, '0')}`,
      scenarios: unit.scenarios.map((scenario) => ({
        ...scenario,
        slug: `${scenario.slug}-${index + 1}`,
      })),
    };
  });
  return {
    seed: 0,
    unitCount: MUTATION_UNIT_COUNT,
    pageSize: MUTATION_PAGE_SIZE,
    units,
  };
}

export interface CatalogMutationCase {
  id: string;
  description: string;
  /** Page whose revision must change after the mutation. */
  targetPage: number;
  /** Pages that must keep their revision (total unchanged, members unchanged). */
  stablePages: number[];
  apply: (dataset: CatalogDataset) => CatalogDataset;
}

function replaceUnit(
  dataset: CatalogDataset,
  index: number,
  change: (unit: FixtureUnitSpec) => FixtureUnitSpec,
): CatalogDataset {
  return {
    ...dataset,
    units: dataset.units.map((unit, current) =>
      current === index ? change(unit) : unit,
    ),
  };
}

/** Index of a unit that lands on the second page (offset 6). */
const SECOND_PAGE_INDEX = 6;

export const CATALOG_MUTATIONS: readonly CatalogMutationCase[] = [
  {
    id: 'rename-unit',
    description: 'Rename a page-2 unit: page 2 revision changes, page 1 stays.',
    targetPage: 2,
    stablePages: [1, 3],
    apply: (dataset) =>
      replaceUnit(dataset, SECOND_PAGE_INDEX, (unit) => ({
        ...unit,
        title: `${unit.title} renamed`,
      })),
  },
  {
    id: 'change-summary',
    description: 'Summary change on page 2 only affects page 2.',
    targetPage: 2,
    stablePages: [1, 3],
    apply: (dataset) =>
      replaceUnit(dataset, SECOND_PAGE_INDEX, (unit) => ({
        ...unit,
        summary: 'Changed synthetic summary.',
      })),
  },
  {
    id: 'change-objective',
    description: 'Objective text change on page 2 only affects page 2.',
    targetPage: 2,
    stablePages: [1, 3],
    apply: (dataset) =>
      replaceUnit(dataset, SECOND_PAGE_INDEX, (unit) => ({
        ...unit,
        objectives: [
          { key: 'changed-objective', text: 'Changed objective text.' },
          ...unit.objectives.slice(1),
        ],
      })),
  },
  {
    id: 'bump-version',
    description: 'Unit version bump on page 2 only affects page 2.',
    targetPage: 2,
    stablePages: [1, 3],
    apply: (dataset) =>
      replaceUnit(dataset, SECOND_PAGE_INDEX, (unit) => ({
        ...unit,
        versionNo: unit.versionNo + 1,
      })),
  },
  {
    id: 'disable-activity',
    description:
      'Disable one of two activities on a page-2 unit: unit stays eligible, card changes.',
    targetPage: 2,
    stablePages: [1, 3],
    apply: (dataset) =>
      replaceUnit(dataset, SECOND_PAGE_INDEX, (unit) => ({
        ...unit,
        scenarios: unit.scenarios.map((scenario, index) =>
          index === 0
            ? {
                ...scenario,
                activities: scenario.activities.map(
                  (activity, activityIndex) =>
                    activityIndex === 0
                      ? { ...activity, enabled: false }
                      : activity,
                ),
              }
            : scenario,
        ),
      })),
  },
  {
    id: 'disable-last-activity',
    description:
      'Disable every activity of a page-2 unit: it leaves the collection and total changes.',
    targetPage: 2,
    stablePages: [],
    apply: (dataset) =>
      replaceUnit(dataset, SECOND_PAGE_INDEX, (unit) => ({
        ...unit,
        scenarios: unit.scenarios.map((scenario) => ({
          ...scenario,
          activities: scenario.activities.map((activity) => ({
            ...activity,
            enabled: false,
          })),
        })),
      })),
  },
  {
    id: 'publish-unit',
    description:
      'Publish a new member into the empty page 3: page 3 changes; total changes every page.',
    targetPage: 3,
    stablePages: [],
    apply: (dataset) => ({
      ...dataset,
      unitCount: dataset.unitCount + 1,
      units: [
        ...dataset.units,
        {
          ...benchmarkUnit(0),
          slug: 'mutation-unit-13',
          title: 'Mutation Unit 13',
        },
      ],
    }),
  },
  {
    id: 'move-page-member',
    description:
      'Rename a page-2 unit to sort first: page 1 membership changes, page 2 changes.',
    targetPage: 1,
    stablePages: [3],
    apply: (dataset) =>
      replaceUnit(dataset, SECOND_PAGE_INDEX, (unit) => ({
        ...unit,
        title: 'AAA moved to the front',
      })),
  },
  {
    id: 'unrelated-page-change',
    description: 'Page-2 change leaves page 1 and page 3 revisions untouched.',
    targetPage: 2,
    stablePages: [1, 3],
    apply: (dataset) =>
      replaceUnit(dataset, SECOND_PAGE_INDEX + 1, (unit) => ({
        ...unit,
        title: `${unit.title} unrelated change`,
      })),
  },
];
