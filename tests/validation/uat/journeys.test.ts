import { describe, expect, test } from 'bun:test';

import {
  J6_15_TO_J6_20,
  JOURNEY_IDS,
} from '../../../scripts/validation/uat/journeys';

describe('J6-15..J6-20 offline journey matrix', () => {
  test('defines exactly six journeys in order with required fields', () => {
    expect(JOURNEY_IDS).toEqual([
      'J6-15',
      'J6-16',
      'J6-17',
      'J6-18',
      'J6-19',
      'J6-20',
    ]);
    expect(J6_15_TO_J6_20).toHaveLength(6);
    for (const [index, journey] of J6_15_TO_J6_20.entries()) {
      expect(journey.id).toBe(JOURNEY_IDS[index]);
      expect(journey.title).toBeTruthy();
      expect(journey.acceptanceIds.length).toBeGreaterThan(0);
      expect(journey.scenarioIds.length).toBeGreaterThan(0);
      expect(journey.steps.length).toBeGreaterThan(0);
      expect(journey.expectedResult).toBeTruthy();
      expect(journey.evidence).toBeTruthy();
      expect(journey.status).toBe('NOT_RUN_OFFLINE');
    }
  });

  test('covers all participant-facing audience domains', () => {
    const audiences: Record<string, true> = {};
    for (const journey of J6_15_TO_J6_20) audiences[journey.audience] = true;
    expect(audiences).toEqual({ STUDENT: true, LECTURER: true, MIXED: true });
  });

  test('references only defined P24 acceptance and scenario ids', () => {
    const definedScenarios = new Set([
      'UAT-ST-01',
      'UAT-ST-02',
      'UAT-ST-03',
      'UAT-ST-04',
      'UAT-ST-05',
      'UAT-ST-06',
      'UAT-ST-07',
      'UAT-ST-08',
      'UAT-ST-09',
      'UAT-ST-10',
      'UAT-ST-11',
      'UAT-LC-01',
      'UAT-LC-02',
      'UAT-LC-03',
      'UAT-LC-04',
      'UAT-LC-05',
      'UAT-LC-06',
    ]);
    const definedAcceptance = new Set(
      Array.from(
        { length: 20 },
        (_, i) => `P24-A${String(i + 1).padStart(2, '0')}`,
      ),
    );
    for (const journey of J6_15_TO_J6_20) {
      for (const id of journey.acceptanceIds)
        expect(definedAcceptance.has(id)).toBe(true);
      for (const id of journey.scenarioIds)
        expect(definedScenarios.has(id)).toBe(true);
    }
  });
  test('covers every participant-facing P24 acceptance criterion via journeys', () => {
    const covered: Record<string, true> = {};
    for (const journey of J6_15_TO_J6_20) {
      for (const id of journey.acceptanceIds) covered[id] = true;
    }
    const isolation = new Set([
      'P24-A01',
      'P24-A02',
      'P24-A17',
      'P24-A18',
      'P24-A19',
      'P24-A20',
    ]);
    for (let i = 1; i <= 20; i++) {
      const id = `P24-A${String(i).padStart(2, '0')}`;
      if (!isolation.has(id)) expect(covered[id]).toBe(true);
    }
  });
  test('forbids real participant or approval claims', () => {
    for (const journey of J6_15_TO_J6_20) {
      expect(journey.status).toBe('NOT_RUN_OFFLINE');
      expect(journey.participantLimitation).toMatch(/[Ss]ynthetic/);
    }
  });
  test('provides a blank result template for every journey', () => {
    for (const journey of J6_15_TO_J6_20) {
      expect(journey.blankResultTemplate).toEqual({
        actual: '',
        evidence: '',
        outcome: '',
        defect: '',
        retest: '',
      });
      expect(Object.values(journey.blankResultTemplate).join('')).toBe('');
    }
  });
});
