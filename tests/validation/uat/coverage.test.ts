import { describe, expect, test } from "bun:test";

import { P24_UAT_COVERAGE } from "../../../scripts/validation/uat/coverage";

describe("P24 A01-A20 UAT coverage", () => {
  test("defines exactly twenty acceptance criteria with required fields", () => {
    expect(P24_UAT_COVERAGE).toHaveLength(20);
    for (const [index, row] of P24_UAT_COVERAGE.entries()) {
      expect(row.id).toBe(`P24-A${String(index + 1).padStart(2, "0")}`);
      expect(row.area).toBeTruthy();
      expect(row.requirement).toBeTruthy();
      expect(row.acceptanceCriteria).toBeTruthy();
      expect(row.evidence).toBeTruthy();
      expect(row.audience).toBeTruthy();
      expect(row.status).toBe("PROPOSED");
      expect(row.owner).toBeTruthy();
    }
  });

  test("maps acceptance criteria to required scenario and prerequisite ids", () => {
    const covered = new Map<string, string[]>();
    for (const row of P24_UAT_COVERAGE) covered.set(row.id, []);
    const audienceIsolation = P24_UAT_COVERAGE.filter((r) => r.audience === "ISOLATION");
    expect(audienceIsolation.map((r) => r.id)).toEqual([
      "P24-A01",
      "P24-A02",
      "P24-A18",
      "P24-A19",
      "P24-A20",
    ]);

    const planLevel = new Set(["P24-A01", "P24-A02", "P24-A20"]);
    for (const row of P24_UAT_COVERAGE) {
      if (planLevel.has(row.id)) continue;
      if (row.audience === "ISOLATION") {
        expect(row.scenarioIds.length + row.prerequisiteIds.length).toBeGreaterThan(0);
      } else {
        expect(row.scenarioIds.length).toBeGreaterThan(0);
      }
    }
  });
});
