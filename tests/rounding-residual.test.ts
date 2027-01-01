import { describe, expect, it } from "vitest";
import { simulateMonth } from "../src/sim";
import {
  assertRoundingResidualAccount,
  ROUNDING_RESIDUAL_ACCOUNTS,
} from "../src/sim/ledger";
import type { AccountId, JournalEntry } from "../src/sim/types";
import { simulateFuzzMonth } from "./ledgerIdentityHarness";

const FUZZ_SEEDS = Array.from({ length: 100 }, (_, index) => 10_000 + index);
const CONVERSION_ACCOUNTS: readonly AccountId[] = [
  "wipInventory",
  "laborApplied",
  "variableOhApplied",
  "fixedOhAbsorbed",
];

const APPLIED_OVERHEAD_ACCOUNTS: readonly AccountId[] = [
  "laborApplied",
  "variableOhApplied",
  "fixedOhAbsorbed",
];

/** Journals that may legitimately post applied/absorbed overhead lines. */
function journalAllowsAppliedOverhead(memo: string): boolean {
  return (
    memo.startsWith("Apply conversion") ||
    memo.startsWith("Clear ") ||
    memo === "Close fixed overhead"
  );
}

/** Extra cent-balance lines beyond the conversion posting skeleton. */
function conversionResidualLines(journal: JournalEntry): JournalEntry["lines"] {
  if (!journal.memo.startsWith("Apply conversion")) {
    return [];
  }
  return journal.lines.filter((line) => !CONVERSION_ACCOUNTS.includes(line.account));
}

function assertResidualsStayOnVariances(journals: readonly JournalEntry[], label: string): void {
  for (const journal of journals) {
    for (const line of conversionResidualLines(journal)) {
      expect(ROUNDING_RESIDUAL_ACCOUNTS, `${label} ${journal.memo}`).toContain(line.account);
      expect(line.account, `${label} ${journal.memo}`).not.toBe("equity");
    }
    if (journal.memo === "Opening balances") {
      continue;
    }
    for (const line of journal.lines) {
      if (line.account === "equity") {
        expect(journal.memo, label).toBe("Opening balances");
      }
      if (
        APPLIED_OVERHEAD_ACCOUNTS.includes(line.account) &&
        !journalAllowsAppliedOverhead(journal.memo)
      ) {
        expect.fail(`${label} ${journal.memo} posted ${line.account} outside conversion/clear/foh close`);
      }
    }
  }
}

describe("rounding residual accounts", () => {
  it("throws when a residual would land off the variance allowlist", () => {
    expect(() => assertRoundingResidualAccount("equity")).toThrow(/equity/);
    expect(() => assertRoundingResidualAccount("laborApplied")).toThrow(/laborApplied/);
    expect(() => assertRoundingResidualAccount("variableOhApplied")).toThrow(/variableOhApplied/);
    expect(() => assertRoundingResidualAccount("fixedOhAbsorbed")).toThrow(/fixedOhAbsorbed/);
    expect(() => assertRoundingResidualAccount("retainedEarnings")).toThrow(/retainedEarnings/);
    expect(() => assertRoundingResidualAccount("laborEfficiencyVariance")).not.toThrow();
  });

  it("keeps seed 21 and fuzz residuals off equity and other non-variance accounts", () => {
    const golden = simulateMonth(21, "schedule-true");
    assertResidualsStayOnVariances(golden.ledger.journals, "seed 21");
    for (const seed of FUZZ_SEEDS) {
      const month = simulateFuzzMonth(seed);
      assertResidualsStayOnVariances(month.ledger.journals, `fuzz ${seed}`);
    }
  });

  it("changes equity only in the opening journal", () => {
    const months = [simulateMonth(21, "schedule-true"), ...FUZZ_SEEDS.map((seed) => simulateFuzzMonth(seed))];
    for (const month of months) {
      const equityJournals = month.ledger.journals.filter((journal) =>
        journal.lines.some((line) => line.account === "equity"),
      );
      expect(equityJournals).toHaveLength(1);
      expect(equityJournals[0]?.memo).toBe("Opening balances");
      expect(equityJournals[0]?.day).toBe(0);
      for (const journal of month.ledger.journals) {
        if (journal.memo.startsWith("Close ") || journal.causeId === "close") {
          expect(journal.lines.some((line) => line.account === "equity")).toBe(false);
        }
      }
    }
  });
});
