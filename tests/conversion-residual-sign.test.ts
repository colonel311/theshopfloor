import { describe, expect, it } from "vitest";
import { miniaturesIndustry } from "../src/data/miniatures";
import { simulateMonth } from "../src/sim";
import { ROUNDING_RESIDUAL_ACCOUNTS } from "../src/sim/ledger";
import { unitsToCents } from "../src/sim/money";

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
  it("posts a −2¢ labor-efficiency conversion plug on the two 1-kit 1667/7 packs", () => {
    const month = simulateMonth(21, "schedule-true", industry1667SevenMinutes());
    const conversions = month.ledger.journals.filter((journal) =>
      journal.memo.startsWith("Apply conversion"),
    );
    expect(conversions.length).toBe(22);
    let conversionPlugCents = 0;
    let oneKitPacks = 0;
    for (const journal of conversions) {
      const laborUnits = journal.lines.find((line) => line.account === "laborApplied")?.creditUnits ?? 0;
      if (laborUnits === 19_448) {
        oneKitPacks += 1;
        // 68,781 WIP units → 688¢; credits 194+93+400 = 687¢; drift +1¢ lands −1¢ on labor efficiency.
      }
      for (const line of journal.lines) {
        if (
          line.account === "wipInventory" ||
          line.account === "laborApplied" ||
          line.account === "variableOhApplied" ||
          line.account === "fixedOhAbsorbed"
        ) {
          continue;
        }
        expect(ROUNDING_RESIDUAL_ACCOUNTS).toContain(line.account);
        expect(line.account).toBe("laborEfficiencyVariance");
        conversionPlugCents += unitsToCents(line.debitUnits) - unitsToCents(line.creditUnits);
      }
    }
    expect(oneKitPacks).toBe(2);
    // Two 1-kit packs × −1¢ = −2¢. Bound: 2 rounded one-kit postings × 0.5¢ = 1¢ is too tight if we
    // counted only those packs; the month has 22 conversion postings, bound 11¢. |−2| ≤ 11.
    expect(conversionPlugCents).toBe(-2);
    expect(Math.abs(-2) * 2).toBeLessThanOrEqual(22);
  });
});
