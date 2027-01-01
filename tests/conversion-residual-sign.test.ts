import { describe, expect, it } from "vitest";
import { miniaturesIndustry } from "../src/data/miniatures";
import { simulateMonth } from "../src/sim";
import { conversionResidualUnitsOnLedger } from "../src/sim/conversionPosting";
import { asUnits } from "../src/sim/money";
import type { AccountId, LedgerState } from "../src/sim/types";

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

function signedResidualOnConversion(ledger: LedgerState, account: AccountId): number {
  let units = 0;
  for (const journal of ledger.journals) {
    if (!journal.memo.startsWith("Apply conversion")) {
      continue;
    }
    for (const line of journal.lines) {
      if (line.account === account) {
        units += line.debitUnits - line.creditUnits;
      }
    }
  }
  return units;
}

describe("conversion residual sign", () => {
  it("matches debit-minus-credit on variance lines (credit residuals are negative)", () => {
    const month = simulateMonth(21, "schedule-true", industry1667SevenMinutes());
  const account = "laborEfficiencyVariance" as const;
  const signed = signedResidualOnConversion(month.ledger, account);
  expect(signed).toBeLessThan(0);
  expect(conversionResidualUnitsOnLedger(month.ledger, account)).toBe(asUnits(signed));

    let creditsOnly = 0;
    for (const journal of month.ledger.journals) {
      if (!journal.memo.startsWith("Apply conversion")) {
        continue;
      }
      for (const line of journal.lines) {
        if (line.account === account && line.creditUnits > 0) {
          creditsOnly += line.creditUnits;
        }
      }
    }
    expect(creditsOnly).toBeGreaterThan(0);
    expect(conversionResidualUnitsOnLedger(month.ledger, account)).not.toBe(creditsOnly);
  });
});