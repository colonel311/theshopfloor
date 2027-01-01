import { describe, expect, it } from "vitest";
import { miniaturesIndustry } from "../src/data/miniatures";
import { simulateMonth } from "../src/sim";
import { conversionResidualUnitsOnLedger } from "../src/sim/conversionPosting";
import { asUnits } from "../src/sim/money";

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

describe("Apply conversion absorption", () => {
  it("posts no incurred rounding lines on conversion journals (1667 / 7 min)", () => {
    const month = simulateMonth(21, "schedule-true", industry1667SevenMinutes());
    const conversions = month.ledger.journals.filter((journal) =>
      journal.memo.startsWith("Apply conversion"),
    );
    expect(conversions.length).toBeGreaterThan(0);
    for (const journal of conversions) {
      for (const line of journal.lines) {
        if (
          line.account === "laborEfficiencyVariance" ||
          line.account === "variableOhSpendingVariance" ||
          line.account === "fixedOhControl"
        ) {
          expect.fail(`unexpected incurred line on ${journal.memo}`);
        }
      }
    }
    expect(conversionResidualUnitsOnLedger(month.ledger, "laborEfficiencyVariance")).toBe(asUnits(0));
  });
});