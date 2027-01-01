import { describe, expect, it } from "vitest";
import { assertBridgeTies, assertLedgerTies, journalImbalance } from "../src/sim";
import type { SimRandomness } from "../src/sim/types";
import { PACKAGING_RESPONSES } from "./playabilityPackagingHarness";
import {
  simulateFuzzMonth,
  simulatePackagingMonthWithLedgerIdentity,
} from "./ledgerIdentityHarness";

const PINNED_SEEDS = [7, 21, 42, 99] as const;
const RANDOMNESS_MODES: readonly SimRandomness[] = ["rolled", "expected"];
const FUZZ_SEEDS = Array.from({ length: 100 }, (_, index) => 10_000 + index);

function matrixLabel(seed: number, response: string, randomness: SimRandomness): string {
  return `seed ${seed} ${response} ${randomness}`;
}

for (const seed of PINNED_SEEDS) {
  for (const response of PACKAGING_RESPONSES) {
    for (const randomness of RANDOMNESS_MODES) {
      it(`${matrixLabel(seed, response, randomness)} ledger daily and bridge at month close`, () => {
        const month = simulatePackagingMonthWithLedgerIdentity({
          seed,
          response,
          policy: "good",
          randomness,
        });
        assertLedgerTies(month);
        assertBridgeTies(month);
        for (const journal of month.ledger.journals) {
          if (journalImbalance(journal) !== 0) {
            throw new Error("Journal out of balance");
          }
        }
      });
    }
  }
}

for (let seed = 1; seed <= 30; seed += 1) {
  for (const response of PACKAGING_RESPONSES) {
    for (const randomness of RANDOMNESS_MODES) {
      it(`sweep ${matrixLabel(seed, response, randomness)}`, () => {
        simulatePackagingMonthWithLedgerIdentity({
          seed,
          response,
          policy: "good",
          randomness,
        });
      });
    }
  }
}

describe("step-2 bad policies", () => {
  it("dedicated 2-mold no-OT ties ledger daily and bridge at close", () => {
    simulatePackagingMonthWithLedgerIdentity({
      seed: 21,
      response: "dedicated-pack",
      policy: "bad",
    });
  });

  it("inline 2-mold ties ledger daily and bridge at close", () => {
    simulatePackagingMonthWithLedgerIdentity({
      seed: 21,
      response: "inline-pack",
      policy: "bad",
    });
  });

  it("outsource 72% due ties ledger daily and bridge at close", () => {
    simulatePackagingMonthWithLedgerIdentity({
      seed: 21,
      response: "outsource-pack",
      policy: "bad",
    });
  });
});

describe("fuzz player APIs", () => {
  for (const seed of FUZZ_SEEDS) {
    it(`fuzz seed ${seed} ties ledger daily and bridge at close`, () => {
      simulateFuzzMonth(seed);
    });
  }
});

describe("profit-to-cash bridge regression", () => {
  for (const seed of [10_000, 10_019] as const) {
    it(`fuzz seed ${seed} month-close bridge drift is exactly zero`, () => {
      const month = simulateFuzzMonth(seed);
      const close = month.monthClose;
      if (!close) {
        throw new Error("Month did not close");
      }
      expect(close.bridge.cashFromOperationsCents).toBe(close.cashFlow.changeCents);
      expect(close.bridge.cashFromOperationsCents - close.cashFlow.changeCents).toBe(0);
      for (const journal of month.ledger.journals) {
        const lower = journal.memo.toLowerCase();
        expect(lower.includes("bridge penny") || lower.includes("material usage bridge")).toBe(
          false,
        );
      }
    });
  }
});