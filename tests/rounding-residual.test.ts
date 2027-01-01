import { describe, expect, it } from "vitest";
import { miniaturesIndustry } from "../src/data/miniatures";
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

const INVENTORY_ROUND_PAIR_ACCOUNTS: readonly AccountId[] = [
  "wipInventory",
  "rawInventory",
  "finishedInventory",
  "returnedGoodsInventory",
];

const APPLIED_OVERHEAD_ACCOUNTS: readonly AccountId[] = [
  "laborApplied",
  "variableOhApplied",
  "fixedOhAbsorbed",
];

function journalAllowsAppliedOverhead(memo: string): boolean {
  return (
    memo.startsWith("Apply conversion") ||
    memo.startsWith("Clear ") ||
    memo === "Close fixed overhead"
  );
}

const CLEAR_LABOR_ACCOUNTS: readonly AccountId[] = ["laborApplied", "laborEfficiencyVariance"];
const CLEAR_VOH_ACCOUNTS: readonly AccountId[] = [
  "variableOhApplied",
  "variableOhSpendingVariance",
];
const CLOSE_FOH_COMPUTED_ACCOUNTS: readonly AccountId[] = [
  "fixedOhAbsorbed",
  "fixedOhSpendingVariance",
  "fixedOhVolumeVariance",
  "fixedOhControl",
];

function assertClearAndFohCloseLines(journals: readonly JournalEntry[], label: string): void {
  for (const journal of journals) {
    if (journal.memo === "Clear labor applied") {
      // Plug and remainder legs stay on labor applied + labor efficiency only.
      for (const line of journal.lines) {
        expect(CLEAR_LABOR_ACCOUNTS, `${label} ${journal.memo} ${line.account}`).toContain(
          line.account,
        );
      }
      const plugAccounts = journal.lines
        .filter((line) => line.account !== "laborApplied")
        .map((line) => line.account);
      for (const account of plugAccounts) {
        expect(account, `${label} labor clear plug`).toBe("laborEfficiencyVariance");
        expect(ROUNDING_RESIDUAL_ACCOUNTS, `${label} labor clear plug`).toContain(account);
      }
      continue;
    }
    if (journal.memo === "Clear variable overhead applied") {
      for (const line of journal.lines) {
        expect(CLEAR_VOH_ACCOUNTS, `${label} ${journal.memo} ${line.account}`).toContain(
          line.account,
        );
      }
      const plugAccounts = journal.lines
        .filter((line) => line.account !== "variableOhApplied")
        .map((line) => line.account);
      for (const account of plugAccounts) {
        expect(account, `${label} VOH clear plug`).toBe("variableOhSpendingVariance");
        expect(ROUNDING_RESIDUAL_ACCOUNTS, `${label} VOH clear plug`).toContain(account);
      }
      continue;
    }
    if (journal.memo === "Close fixed overhead") {
      for (const line of journal.lines) {
        expect(CLOSE_FOH_COMPUTED_ACCOUNTS, `${label} ${journal.memo} ${line.account}`).toContain(
          line.account,
        );
      }
      // Computed spending/volume stay on their variance lines. A rounding plug may only add fixedOhControl.
      const extra = journal.lines.filter(
        (line) =>
          line.account !== "fixedOhAbsorbed" &&
          line.account !== "fixedOhSpendingVariance" &&
          line.account !== "fixedOhVolumeVariance" &&
          line.account !== "fixedOhControl",
      );
      expect(extra, `${label} FOH close extra`).toHaveLength(0);
    }
  }
}

function conversionResidualLines(journal: JournalEntry): JournalEntry["lines"] {
  if (!journal.memo.startsWith("Apply conversion")) {
    return [];
  }
  return journal.lines.filter((line) => !CONVERSION_ACCOUNTS.includes(line.account));
}

const PAYROLL_ROUNDING_MEMO = "Pay payroll";
const VOH_ROUNDING_MEMO = "Variable overhead incurred";

function assertPayrollAndVohRounding(journals: readonly JournalEntry[], label: string): void {
  for (const journal of journals) {
    if (journal.memo === PAYROLL_ROUNDING_MEMO) {
      for (const line of journal.lines) {
        if (line.account === "accruedPayroll" || line.account === "cash") {
          continue;
        }
        expect(ROUNDING_RESIDUAL_ACCOUNTS, `${label} ${journal.memo}`).toContain(line.account);
      }
    }
    if (journal.memo === VOH_ROUNDING_MEMO && journal.causeId === "voh") {
      for (const line of journal.lines) {
        if (line.account === "cash") {
          continue;
        }
        expect(ROUNDING_RESIDUAL_ACCOUNTS, `${label} ${journal.memo}`).toContain(line.account);
      }
    }
  }
}

function assertEveryJournalResidualRules(journals: readonly JournalEntry[], label: string): void {
  for (const journal of journals) {
    for (const line of conversionResidualLines(journal)) {
      expect(ROUNDING_RESIDUAL_ACCOUNTS, `${label} ${journal.memo}`).toContain(line.account);
      expect(line.account, `${label} ${journal.memo}`).not.toBe("equity");
    }

    if (journal.causeId === "round") {
      for (const line of journal.lines) {
        if (INVENTORY_ROUND_PAIR_ACCOUNTS.includes(line.account)) {
          continue;
        }
        expect(ROUNDING_RESIDUAL_ACCOUNTS, `${label} round ${journal.memo}`).toContain(line.account);
      }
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
        expect.fail(`${label} ${journal.memo} posted ${line.account} outside allowed overhead journals`);
      }
    }
  }
}

function assertRetainedEarningsCloseOnly(journals: readonly JournalEntry[], label: string): void {
  const withRetained = journals.filter((journal) =>
    journal.lines.some((line) => line.account === "retainedEarnings"),
  );
  expect(withRetained, label).toHaveLength(1);
  expect(withRetained[0]?.memo).toBe("Close profit to retained earnings");
  for (const line of withRetained[0]?.lines ?? []) {
    if (line.account === "retainedEarnings") {
      continue;
    }
    const allowedNominal = [
      "revenue",
      "salesReturns",
      "cogs",
      "qualityScrapLoss",
      "rentExpense",
      "otherOperatingExpense",
    ] as const;
    expect(allowedNominal, `${label} unexpected nominal in retained close`).toContain(line.account);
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

  it("keeps seed 21 and fuzz residuals on variance accounts only", () => {
    const golden = simulateMonth(21, "schedule-true");
    assertEveryJournalResidualRules(golden.ledger.journals, "seed 21");
    assertClearAndFohCloseLines(golden.ledger.journals, "seed 21");
    assertPayrollAndVohRounding(golden.ledger.journals, "seed 21");
    assertRetainedEarningsCloseOnly(golden.ledger.journals, "seed 21");
    const oddBase = structuredClone(miniaturesIndustry);
    const oddRate = {
      ...oddBase,
      standards: { ...oddBase.standards, laborRateCentsPerHour: 1667 },
      kits: [
        {
          ...oddBase.kits[0]!,
          routing: oddBase.kits[0]!.routing.map((step, index) =>
            index === 0 ? { ...step, laborMinutes: 7 } : { ...step, laborMinutes: 0 },
          ),
        },
      ],
    };
    const oddMonth = simulateMonth(21, "schedule-true", oddRate);
    assertEveryJournalResidualRules(oddMonth.ledger.journals, "1667/7");
    assertClearAndFohCloseLines(oddMonth.ledger.journals, "1667/7");
    assertPayrollAndVohRounding(oddMonth.ledger.journals, "1667/7");
    for (const seed of FUZZ_SEEDS) {
      const month = simulateFuzzMonth(seed);
      assertEveryJournalResidualRules(month.ledger.journals, `fuzz ${seed}`);
      assertClearAndFohCloseLines(month.ledger.journals, `fuzz ${seed}`);
      assertPayrollAndVohRounding(month.ledger.journals, `fuzz ${seed}`);
      assertRetainedEarningsCloseOnly(month.ledger.journals, `fuzz ${seed}`);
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