import { describe, expect, test } from 'bun:test';
import {
  P24_ACCEPTANCE_IDS,
  P24_UAT_COVERAGE,
} from '../../../scripts/validation/uat/coverage';
import { P01_TO_P24_TRACEABILITY } from '../../../scripts/validation/uat/roadmap-trace';
describe('P24 A01-A20 UAT coverage', () => {
  test('defines exactly twenty acceptance criteria with required fields', () => {
    expect(P24_UAT_COVERAGE).toHaveLength(20);
    for (const [index, row] of P24_UAT_COVERAGE.entries()) {
      expect(row.id).toBe(`P24-A${String(index + 1).padStart(2, '0')}`);
      expect(row.area).toBeTruthy();
      expect(row.requirement).toBeTruthy();
      expect(row.acceptanceCriteria).toBeTruthy();
      expect(row.evidence).toBeTruthy();
      expect(row.audience).toBeTruthy();
      expect(row.status).toBe('PROPOSED');
      expect(row.owner).toBeTruthy();
    }
  });
  test('uses exact Run 6A brief definitions for A01-A20', () => {
    expect(P24_ACCEPTANCE_IDS).toHaveLength(20);
    expect(P24_UAT_COVERAGE.map((r) => r.area)).toEqual([
      'UAT scope and entry criteria',
      'Versioned environment and release-candidate identification',
      'Artificial test account requirements',
      'Student invitation and authentication journey',
      'Learning catalog and scenario discovery',
      'Meet the Guest normal completion',
      'Meet the Guest alternative resolution and manual completion',
      'Microphone denial, recovery and interruption',
      'Conversation reconnect and timeout',
      'Catch the Point mixed-answer journey',
      'Contextual eligibility and insufficient-question handling subject to approved mappings',
      'Language Boost item attempts, retry and result handling',
      'Student results, history and withheld states',
      'Lecturer monitoring and authorized result inspection',
      'Research export authorization and privacy boundaries',
      'Indonesian and English UX',
      'Mobile and desktop physical-device checklist',
      'Incident reporting, defect severity and retest procedure',
      'UAT evidence collection and sign-off templates',
      'Traceability matrix covering P01-P24',
    ]);
  });
  test('maps acceptance criteria to required scenario and prerequisite ids', () => {
    const audienceIsolation = P24_UAT_COVERAGE.filter(
      (r) => r.audience === 'ISOLATION',
    );
    expect(audienceIsolation.map((r) => r.id)).toEqual([
      'P24-A01',
      'P24-A02',
      'P24-A17',
      'P24-A18',
      'P24-A19',
      'P24-A20',
    ]);
    const planLevel = new Set([
      'P24-A01',
      'P24-A02',
      'P24-A17',
      'P24-A18',
      'P24-A19',
      'P24-A20',
    ]);
    for (const row of P24_UAT_COVERAGE) {
      expect(row.prerequisiteIds.length).toBeGreaterThan(0);
      if (planLevel.has(row.id)) continue;
      expect(row.scenarioIds.length).toBeGreaterThan(0);
    }
  });
  test('traces P01-P24 with accurate non-approval statuses', () => {
    expect(P01_TO_P24_TRACEABILITY).toHaveLength(24);
    for (const [index, row] of P01_TO_P24_TRACEABILITY.entries()) {
      expect(row.id).toBe(`P${String(index + 1).padStart(2, '0')}`);
      expect(row.area).toBeTruthy();
      expect(row.status).toBeTruthy();
      expect(row.evidenceOrDecision).toBeTruthy();
      expect(row.status).not.toMatch(/APPROVED|SIGNED|EXECUTED_UAT|PRODUCTION/);
    }
  });
});
