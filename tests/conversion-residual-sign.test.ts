import { describe, expect, it } from "vitest";
import { miniaturesIndustry } from "../src/data/miniatures";
import { simulateMonth } from "../src/sim";
import {
  conversionLaborEfficiencyRoundingSignedCents,
  conversionVohSpendingRoundingSignedCents,
} from "../src/sim/conversionPosting";
import { ROUNDING_RESIDUAL_ACCOUNTS } from "../src/sim/ledger";

function industry1667SevenMinutes() {
  let industry = structuredClone(miniaturesIndustry);
  industry = {
    ...industry,
    standards: { ...industry.standards, laborRateCentsPerHour: 1667 },
    kits: [
      {
        ...industry.kits[0]!,
        routing: industry.kits[0]!.routing.map((step, index) =>
          index === 0 ? { ...step, laborMinutes: 7 } : { ...step, laborMinutes: 0 },
        ),
      },
    ],
  };
  return industry;
}

describe("Apply conversion rounding", () => {
  it("posts incurred-only plugs on conversion when a kit batch cannot cent-balance without them", () => {
    const month = simulateMonth(21, "schedule-true", industry1667SevenMinutes());
    const conversions = month.ledger.journals.filter((journal) =>
      journal.memo.startsWith("Apply conversion"),
    );
    expect(conversions.length).toBeGreaterThan(0);
    let plugJournals = 0;
    for (const journal of conversions) {
      const residual = journal.lines.filter(
        (line) =>
          line.account === "laborEfficiencyVariance" ||
          line.account === "variableOhSpendingVariance" ||
          line.account === "fixedOhControl",
      );
      if (residual.length === 0) {
        continue;
      }
      plugJournals += 1;
      for (const line of residual) {
        expect(ROUNDING_RESIDUAL_ACCOUNTS).toContain(line.account);
      }
    }
    expect(plugJournals).toBeGreaterThan(0);
    expect(conversionLaborEfficiencyRoundingSignedCents(month.ledger)).toBe(-2);
    expect(conversionVohSpendingRoundingSignedCents(month.ledger)).toBe(0);
  });
});