import { describe, expect, test } from 'bun:test';
import { loadSchemaRegistry } from '../../../scripts/contracts/lib/contracts';
import { createReferenceValidator } from '../../../scripts/contracts/lib/validation';
import {
  toHistoryPage,
  toLecturerResultDetail,
  toResultDetail,
  toScenarioPublicSummary,
  toSessionSummary,
  toUnitPublic,
  toUnitPublicSummary,
} from './adapters';
import { PROTOTYPE_FIXTURES, PROTOTYPE_SLUGS } from './fixtures';

const validator = createReferenceValidator(loadSchemaRegistry());

function expectCanonical(schemaId: string, data: unknown): void {
  if (!validator.validate(schemaId, data)) {
    throw new Error(`${schemaId}: ${validator.errors()}`);
  }
  expect(true).toBe(true);
}

function canonicalPayloads(): unknown[] {
  return [
    ...PROTOTYPE_FIXTURES.units.map(toUnitPublicSummary),
    ...PROTOTYPE_FIXTURES.units.map((unit) =>
      toUnitPublic(unit, PROTOTYPE_FIXTURES.scenarios),
    ),
    ...PROTOTYPE_FIXTURES.scenarios.map(toScenarioPublicSummary),
    ...PROTOTYPE_FIXTURES.sessions.map(toSessionSummary),
    toHistoryPage(PROTOTYPE_FIXTURES.sessions),
    ...PROTOTYPE_FIXTURES.results.map(toResultDetail),
    ...PROTOTYPE_FIXTURES.results.map(toLecturerResultDetail),
  ];
}

describe('canonical adapter validation', () => {
  test('unit summaries and public units validate against canonical schemas', () => {
    for (const unit of PROTOTYPE_FIXTURES.units) {
      expectCanonical(
        'urn:iserve:contract:1:UnitPublicSummary',
        toUnitPublicSummary(unit),
      );
      expectCanonical(
        'urn:iserve:contract:1:UnitPublic',
        toUnitPublic(unit, PROTOTYPE_FIXTURES.scenarios),
      );
    }
  });

  test('scenario summaries validate and expose availability flags', () => {
    for (const scenario of PROTOTYPE_FIXTURES.scenarios) {
      const summary = toScenarioPublicSummary(scenario);
      expect(summary.activities).toHaveLength(3);
      expectCanonical('urn:iserve:contract:1:ScenarioPublicSummary', summary);
    }
  });

  test('session summaries and history pages validate with null scores intact', () => {
    for (const session of PROTOTYPE_FIXTURES.sessions) {
      const summary = toSessionSummary(session);
      expect(summary.finalScore).toBe(session.finalScore);
      expectCanonical('urn:iserve:contract:1:SessionSummary', summary);
    }
    const history = toHistoryPage(PROTOTYPE_FIXTURES.sessions);
    expect(history.pagination).toEqual({ nextCursor: null, hasMore: false });
    expectCanonical('urn:iserve:contract:1:HistoryPage', history);
  });

  test('history pagination reports a cursor only when one is supplied', () => {
    const page = toHistoryPage(PROTOTYPE_FIXTURES.sessions, {
      nextCursor: 'synthetic-cursor-1',
    });
    expect(page.pagination).toEqual({
      nextCursor: 'synthetic-cursor-1',
      hasMore: true,
    });
    expectCanonical('urn:iserve:contract:1:HistoryPage', page);
  });

  test('student and lecturer result details validate', () => {
    for (const result of PROTOTYPE_FIXTURES.results) {
      expectCanonical(
        'urn:iserve:contract:1:ResultDetail',
        toResultDetail(result),
      );
      expectCanonical(
        'urn:iserve:contract:1:LecturerResultDetail',
        toLecturerResultDetail(result),
      );
    }
  });

  test('withheld and pending results keep every academic field unresolved', () => {
    const withheld = PROTOTYPE_FIXTURES.results.find(
      (result) => result.sessionSlug === PROTOTYPE_SLUGS.sessions.vocab,
    );
    const pending = PROTOTYPE_FIXTURES.results.find(
      (result) => result.sessionSlug === PROTOTYPE_SLUGS.sessions.pending,
    );
    expect(withheld?.assessment?.finalScore).toBeNull();
    expect(withheld?.assessment?.cefrLevel).toBeNull();
    expect(withheld?.assessment?.weightedMean).toBeNull();
    expect(pending?.assessment?.finalScore).toBeNull();
    expect(pending?.assessment?.assessedAt).toBeNull();
    expect(withheld?.provenance).toBeNull();
  });
});

describe('wrapper and canonical separation', () => {
  test('canonical payloads never carry wrapper metadata', () => {
    const serialized = JSON.stringify(canonicalPayloads());
    expect(serialized).not.toContain('"isSynthetic"');
    expect(serialized).not.toContain('"persisted"');
    expect(serialized).not.toContain('"fixtureId"');
    expect(serialized).not.toContain('"illustrativeNote"');
  });

  test('wrapper fixtures carry explicit synthetic metadata', () => {
    for (const item of [
      ...PROTOTYPE_FIXTURES.units,
      ...PROTOTYPE_FIXTURES.scenarios,
      ...PROTOTYPE_FIXTURES.sessions,
      ...PROTOTYPE_FIXTURES.results,
      ...PROTOTYPE_FIXTURES.users,
    ]) {
      expect(item.meta).toEqual({
        isSynthetic: true,
        source: 'synthetic_fixture',
        persisted: false,
        fixtureId: expect.any(String),
      });
    }
  });

  test('public units expose only published scenarios', () => {
    const telephone = PROTOTYPE_FIXTURES.units.find(
      (unit) => unit.slug === PROTOTYPE_SLUGS.units.telephoneCourtesy,
    );
    const menu = PROTOTYPE_FIXTURES.units.find(
      (unit) => unit.slug === PROTOTYPE_SLUGS.units.menuTalk,
    );
    expect(telephone).toBeDefined();
    expect(menu).toBeDefined();
    const telephonePublic = toUnitPublic(
      telephone!,
      PROTOTYPE_FIXTURES.scenarios,
    );
    const menuPublic = toUnitPublic(menu!, PROTOTYPE_FIXTURES.scenarios);
    expect(telephonePublic.scenarios.map((scenario) => scenario.slug)).toEqual([
      PROTOTYPE_SLUGS.scenarios.reservationCall,
    ]);
    expect(menuPublic.scenarios.map((scenario) => scenario.slug)).toEqual([
      PROTOTYPE_SLUGS.scenarios.menuExplanation,
    ]);
  });
});
