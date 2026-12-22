import { describe, expect, test } from 'bun:test';
import { computeCatalogCollectionRevision } from '../../src/features/learning-content/catalog-revision';
import type { UnitCard } from '../../src/contracts/dto';
import {
  CATALOG_MUTATIONS,
  DEFAULT_CATALOG_PAGE_QUERY,
  EMPTY_SEARCH_TOKEN,
  SCALE_UNIT_COUNTS,
  availableActivitiesForUnit,
  buildCatalogDataset,
  buildMutationDataset,
  datasetManifest,
  expectedCard,
  expectedCatalogPage,
  isEligibleUnit,
  matchesCatalogSearch,
  normalizeSearch,
  sixEquivalentBenchmarkUnits,
  sortCatalogUnits,
  structuralWeight,
  visibleScenarios,
  type CatalogDataset,
} from './r02-catalog-fixtures';

function pageRevision(dataset: CatalogDataset, page: number): string {
  const query = {
    ...DEFAULT_CATALOG_PAGE_QUERY,
    page,
    pageSize: dataset.pageSize,
  };
  const { items, total } = expectedCatalogPage(dataset, query);
  return computeCatalogCollectionRevision(query, items, total);
}

describe('six equivalent benchmark units', () => {
  const units = sixEquivalentBenchmarkUnits();

  test('have identical structural weight', () => {
    expect(units).toHaveLength(6);
    const weights = units.map(structuralWeight);
    for (const weight of weights) expect(weight).toEqual(weights[0]!);
  });

  test('are all eligible and expose the same old-semantics card shape', () => {
    for (const unit of units) {
      expect(isEligibleUnit(unit)).toBe(true);
      const card: UnitCard | null = expectedCard(unit);
      expect(card).not.toBeNull();
      expect(card!.objectives).toHaveLength(2);
      expect(card!.objectiveCount).toBe(2);
      expect(card!.scenarioCount).toBe(1);
      expect(card!.availableActivities).toEqual(['conversation', 'activity']);
    }
  });

  test('differ only by identity and per-student progress', () => {
    const progress = units.map((unit) =>
      unit.progress.map((entry) => entry.completedActivities).join(','),
    );
    expect(new Set(progress).size).toBeGreaterThan(1);
  });
});

describe('deterministic scale datasets', () => {
  test('same seed reproduces the same checksum, different seed does not', () => {
    const first = buildCatalogDataset({ unitCount: 100, seed: 42 });
    const second = buildCatalogDataset({ unitCount: 100, seed: 42 });
    const other = buildCatalogDataset({ unitCount: 100, seed: 43 });
    expect(datasetManifest(first).checksum).toBe(
      datasetManifest(second).checksum,
    );
    expect(datasetManifest(first).checksum).not.toBe(
      datasetManifest(other).checksum,
    );
  });

  test('100 and 1000 unit manifests are pinned', () => {
    for (const unitCount of SCALE_UNIT_COUNTS) {
      const manifest = datasetManifest(
        buildCatalogDataset({ unitCount, seed: 2026 }),
      );
      expect(manifest).toMatchObject({ seed: 2026, unitCount, pageSize: 6 });
      expect(manifest.eligibleCount).toBeGreaterThan(0);
      expect(manifest.eligibleCount).toBeLessThan(unitCount);
      // pageSize 6 rarely divides the eligible count evenly.
      expect(manifest.lastPageSize).toBe(manifest.eligibleCount % 6 || 6);
      if (unitCount === 100) {
        expect(manifest.checksum).toBe(
          'ff2490a6ba5068dded7a8534e124c74765c19d34ee1ca25e43885896ae9095c2',
        );
      }
      if (unitCount === 1000) {
        expect(manifest.checksum).toBe(
          'b12abbe3835e31ee266da3bcc2c218cdb92d8492cda8c602260be1835e7cd843',
        );
      }
    }
  });

  test('mix eligible/ineligible units and keep identical titles', () => {
    const dataset = buildCatalogDataset({ unitCount: 100, seed: 2026 });
    expect(dataset.units.some(isEligibleUnit)).toBe(true);
    expect(dataset.units.some((unit) => !isEligibleUnit(unit))).toBe(true);
    const titles = dataset.units.map((unit) => unit.title);
    const duplicates = titles.filter(
      (title, index) => titles.indexOf(title) !== index,
    );
    expect(duplicates.length).toBeGreaterThan(0);
  });

  test('last page is partial and out-of-range pages stay empty', () => {
    const dataset = buildCatalogDataset({ unitCount: 100, seed: 2026 });
    const manifest = datasetManifest(dataset);
    const lastPage = expectedCatalogPage(dataset, {
      ...DEFAULT_CATALOG_PAGE_QUERY,
      page: manifest.pageCount,
    });
    expect(lastPage.items).toHaveLength(manifest.lastPageSize);
    const beyond = expectedCatalogPage(dataset, {
      ...DEFAULT_CATALOG_PAGE_QUERY,
      page: manifest.pageCount + 1,
    });
    expect(beyond.items).toEqual([]);
    expect(beyond.total).toBe(manifest.eligibleCount);
  });

  test('per-student progress varies inside the dataset', () => {
    const dataset = buildCatalogDataset({ unitCount: 100, seed: 2026 });
    const byStudent = new Map<string, Set<number>>();
    for (const unit of dataset.units) {
      for (const entry of unit.progress) {
        const values = byStudent.get(entry.studentKey) ?? new Set<number>();
        values.add(entry.completedActivities);
        byStudent.set(entry.studentKey, values);
      }
    }
    expect([...byStudent.keys()].sort()).toEqual([
      'student-a',
      'student-b',
      'student-c',
    ]);
    for (const values of byStudent.values()) {
      expect(values.size).toBeGreaterThan(1);
    }
  });
});

describe('search oracle', () => {
  const dataset = buildCatalogDataset({ unitCount: 1000, seed: 2026 });

  test('empty search token matches nothing', () => {
    const page = expectedCatalogPage(dataset, {
      ...DEFAULT_CATALOG_PAGE_QUERY,
      search: EMPTY_SEARCH_TOKEN,
    });
    expect(page).toEqual({ items: [], total: 0 });
  });

  test('literal % and _ are not SQL wildcards', () => {
    const percent = expectedCatalogPage(dataset, {
      ...DEFAULT_CATALOG_PAGE_QUERY,
      search: '%',
      pageSize: 100,
    });
    expect(percent.total).toBeGreaterThan(0);
    expect(percent.total).toBeLessThan(manifestEligible(dataset));
    for (const card of percent.items) {
      expect(`${card.title} ${card.slug} ${card.summary ?? ''}`).toContain('%');
    }
    const underscore = expectedCatalogPage(dataset, {
      ...DEFAULT_CATALOG_PAGE_QUERY,
      search: '_',
      pageSize: 100,
    });
    expect(underscore.total).toBeGreaterThan(0);
    expect(underscore.total).toBeLessThan(manifestEligible(dataset));
  });

  test('trim, case-insensitive and Unicode parity', () => {
    expect(normalizeSearch('  CAFÉ  ')).toBe('café');
    const unicode = expectedCatalogPage(dataset, {
      ...DEFAULT_CATALOG_PAGE_QUERY,
      search: '  CAFÉ RÉSERVATION ',
    });
    expect(unicode.total).toBeGreaterThan(0);
    for (const card of unicode.items)
      expect(card.title).toBe('Café Réservation');
    const mixed = expectedCatalogPage(dataset, {
      ...DEFAULT_CATALOG_PAGE_QUERY,
      search: ' vip lounge ',
    });
    expect(mixed.total).toBeGreaterThan(0);
  });

  test('null summary never breaks search', () => {
    const noSummary = dataset.units.filter((unit) => unit.summary === null);
    expect(noSummary.length).toBeGreaterThan(0);
    for (const unit of noSummary) {
      expect(matchesCatalogSearch(unit, unit.slug)).toBe(true);
    }
  });
});

describe('old-semantics card oracle', () => {
  test('preview is capped at two objectives while the count stays complete', () => {
    const dataset = buildCatalogDataset({ unitCount: 100, seed: 2026 });
    const eligible = dataset.units.filter(isEligibleUnit);
    const zero = eligible.filter((unit) => unit.objectives.length === 0);
    const many = eligible.filter((unit) => unit.objectives.length > 2);
    expect(zero.length).toBeGreaterThan(0);
    expect(many.length).toBeGreaterThan(0);
    for (const unit of many) {
      const card = expectedCard(unit)!;
      expect(card.objectives).toEqual(unit.objectives.slice(0, 2));
      expect(card.objectiveCount).toBe(unit.objectives.length);
    }
    for (const unit of zero) {
      expect(expectedCard(unit)!.objectives).toEqual([]);
      expect(expectedCard(unit)!.objectiveCount).toBe(0);
    }
  });

  test('scenario count and activity union follow the old detail semantics', () => {
    const dataset = buildCatalogDataset({ unitCount: 100, seed: 2026 });
    for (const unit of dataset.units.filter(isEligibleUnit)) {
      const card = expectedCard(unit)!;
      expect(card.scenarioCount).toBe(visibleScenarios(unit).length);
      expect(card.availableActivities).toEqual(
        availableActivitiesForUnit(unit),
      );
    }
  });

  test('duplicate titles order deterministically with a unique tie-breaker', () => {
    const dataset = buildCatalogDataset({ unitCount: 1000, seed: 2026 });
    const once = sortCatalogUnits(
      dataset.units.filter(isEligibleUnit),
      'title',
      'asc',
    ).map((unit) => unit.slug);
    const twice = sortCatalogUnits(
      dataset.units.filter(isEligibleUnit),
      'title',
      'asc',
    ).map((unit) => unit.slug);
    expect(once).toEqual(twice);
    const titled = sortCatalogUnits(
      dataset.units.filter(isEligibleUnit),
      'title',
      'desc',
    );
    for (let index = 1; index < titled.length; index += 1) {
      const previous = titled[index - 1]!;
      const current = titled[index]!;
      const comparison = previous.title.localeCompare(current.title);
      expect(comparison).toBeGreaterThanOrEqual(0);
      if (comparison === 0) {
        expect(previous.slug.localeCompare(current.slug)).toBeLessThan(0);
      }
    }
  });
});

describe('collection mutations are isolated from the read-only dataset', () => {
  test('base mutation dataset has two full pages and an empty third page', () => {
    const dataset = buildMutationDataset();
    expect(dataset.units.filter(isEligibleUnit)).toHaveLength(12);
    expect(
      expectedCatalogPage(dataset, { ...DEFAULT_CATALOG_PAGE_QUERY, page: 3 })
        .items,
    ).toEqual([]);
  });

  for (const mutation of CATALOG_MUTATIONS) {
    test(`${mutation.id}: ${mutation.description}`, () => {
      const before = buildMutationDataset();
      const snapshot = datasetManifest(before).checksum;
      const after = mutation.apply(before);
      const targetBefore = pageRevision(before, mutation.targetPage);
      const targetAfter = pageRevision(after, mutation.targetPage);
      expect(targetAfter).not.toBe(targetBefore);
      for (const page of mutation.stablePages) {
        expect(pageRevision(after, page)).toBe(pageRevision(before, page));
      }
      // Mutation cases return a new dataset and never mutate their input.
      expect(datasetManifest(before).checksum).toBe(snapshot);
    });
  }

  test('cards stay page-scoped: an unrelated page keeps its revision', () => {
    const dataset = buildMutationDataset();
    const changed = CATALOG_MUTATIONS.find(
      (mutation) => mutation.id === 'unrelated-page-change',
    )!;
    expect(pageRevision(changed.apply(dataset), 1)).toBe(
      pageRevision(dataset, 1),
    );
  });
});

function manifestEligible(dataset: CatalogDataset): number {
  return datasetManifest(dataset).eligibleCount;
}
