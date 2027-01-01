import {
  assertRoundingResidualAccount,
  centPreservingLegs,
  credit,
  debit,
  journalCentDrift,
  signedJournalCents,
} from "./ledger";
import { addUnits, asUnits, unitsToCents, type Units } from "./money";
import type { AccountId, JournalLine, LedgerState } from "./types";

const CONVERSION_DRIVERS: readonly {
  applied: AccountId;
  incurred: AccountId;
}[] = [
  { applied: "laborApplied", incurred: "laborEfficiencyVariance" },
  { applied: "variableOhApplied", incurred: "variableOhSpendingVariance" },
  { applied: "fixedOhAbsorbed", incurred: "fixedOhControl" },
];

export function conversionJournalDrift(
  packedLabor: Units,
  packedVoh: Units,
  packedFoh: Units,
): number {
  return journalCentDrift({
    id: "",
    day: 0,
    memo: "",
    causeId: "",
    lines: simpleConversionLines(packedLabor, packedVoh, packedFoh),
  });
}

export function buildConversionJournalLines(
  packedLabor: Units,
  packedVoh: Units,
  packedFoh: Units,
  debitAccount: AccountId = "wipInventory",
): JournalLine[] {
  let lines = simpleConversionLines(packedLabor, packedVoh, packedFoh, debitAccount);
  let drift = journalCentDrift({ id: "", day: 0, memo: "", causeId: "", lines: [...lines] });
  if (drift === 0) {
    return lines;
  }
  const incurred = pickIncurredDriver(lines, drift);
  assertRoundingResidualAccount(incurred);
  const chunk = asUnits(Math.abs(drift) * 100);
  lines = [
    ...lines,
    ...centPreservingLegs(incurred, -chunk, -drift),
    ...centPreservingLegs(incurred, chunk, 0),
  ];
  drift = journalCentDrift({ id: "", day: 0, memo: "", causeId: "", lines: [...lines] });
  if (drift !== 0) {
    throw new Error(`Apply conversion cent drift ${drift} after incurred plug`);
  }
  return lines;
}

function simpleConversionLines(
  packedLabor: Units,
  packedVoh: Units,
  packedFoh: Units,
  debitAccount: AccountId = "wipInventory",
): JournalLine[] {
  return [
    debit(debitAccount, addUnits(addUnits(packedLabor, packedVoh), packedFoh)),
    credit("laborApplied", packedLabor),
    credit("variableOhApplied", packedVoh),
    credit("fixedOhAbsorbed", packedFoh),
  ];
}

/** Signed P&L cents from labor-efficiency lines on Apply conversion rounding plugs only. */
export function conversionLaborEfficiencyRoundingSignedCents(ledger: LedgerState): number {
  let debitMinusCredit = 0;
  for (const journal of ledger.journals) {
    if (!journal.memo.startsWith("Apply conversion")) {
      continue;
    }
    for (const line of journal.lines) {
      if (line.account !== "laborEfficiencyVariance") {
        continue;
      }
      debitMinusCredit += unitsToCents(line.debitUnits) - unitsToCents(line.creditUnits);
    }
  }
  return signedJournalCents("laborEfficiencyVariance", debitMinusCredit);
}

/** Signed P&L cents from VOH spending lines on Apply conversion rounding plugs only. */
export function conversionVohSpendingRoundingSignedCents(ledger: LedgerState): number {
  let debitMinusCredit = 0;
  for (const journal of ledger.journals) {
    if (!journal.memo.startsWith("Apply conversion")) {
      continue;
    }
    for (const line of journal.lines) {
      if (line.account !== "variableOhSpendingVariance") {
        continue;
      }
      debitMinusCredit += unitsToCents(line.debitUnits) - unitsToCents(line.creditUnits);
    }
  }
  return signedJournalCents("variableOhSpendingVariance", debitMinusCredit);
}

function pickIncurredDriver(lines: readonly JournalLine[], drift: number): AccountId {
  const scored = CONVERSION_DRIVERS.flatMap((spec) => {
    const line = lines.find((item) => item.account === spec.applied);
    const units = line?.creditUnits ?? 0;
    if (units < 1) {
      return [];
    }
    return [{ ...spec, remainder: units % 100 }];
  });
  const preferred = scored.filter((item) => (drift > 0 ? item.remainder < 50 : item.remainder >= 50));
  const pool = preferred.length > 0 ? preferred : scored;
  if (pool.length === 0) {
    throw new Error("Apply conversion cent drift has no cost driver to absorb rounding");
  }
  return [...pool].sort((left, right) => right.remainder - left.remainder)[0]!.incurred;
}