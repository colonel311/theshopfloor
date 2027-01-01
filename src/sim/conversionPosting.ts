import {
  assertRoundingResidualAccount,
  credit,
  debit,
  journalCentDrift,
} from "./ledger";
import { addUnits, asUnits, unitsToCents, type Units } from "./money";
import type { AccountId, JournalLine, LedgerState } from "./types";

const CONVERSION_RESIDUAL: readonly {
  applied: AccountId;
  variance: AccountId;
}[] = [
  { applied: "laborApplied", variance: "laborEfficiencyVariance" },
  { applied: "variableOhApplied", variance: "variableOhSpendingVariance" },
  { applied: "fixedOhAbsorbed", variance: "fixedOhVolumeVariance" },
];

export function buildConversionJournalLines(
  packedLabor: Units,
  packedVoh: Units,
  packedFoh: Units,
  debitAccount: AccountId = "wipInventory",
): JournalLine[] {
  const lines: JournalLine[] = [
    debit(debitAccount, addUnits(addUnits(packedLabor, packedVoh), packedFoh)),
    credit("laborApplied", packedLabor),
    credit("variableOhApplied", packedVoh),
    credit("fixedOhAbsorbed", packedFoh),
  ];
  return bookConversionRoundingResidual(lines);
}

/** Cent-rounding credits on variance from Apply conversion only (not rework standard-applied debits). */
export function conversionResidualUnitsOnLedger(ledger: LedgerState, account: AccountId): Units {
  let units = 0;
  for (const journal of ledger.journals) {
    if (!journal.memo.startsWith("Apply conversion")) {
      continue;
    }
    for (const line of journal.lines) {
      if (line.account === account && line.creditUnits > 0) {
        units += line.creditUnits;
      }
    }
  }
  return asUnits(units);
}

function bookConversionRoundingResidual(lines: JournalLine[]): JournalLine[] {
  const drift = journalCentDrift({ id: "", day: 0, memo: "", causeId: "", lines: [...lines] });
  if (drift === 0) {
    return lines;
  }
  for (const candidate of conversionResidualCandidates(lines, drift)) {
    const moved = moveAppliedUnitsToVariance(lines, candidate.applied, candidate.variance);
    if (moved) {
      return moved;
    }
  }
  throw new Error(`Apply conversion cent drift ${drift} has no variance residual`);
}

function conversionResidualCandidates(
  lines: readonly JournalLine[],
  drift: number,
): Array<{ applied: AccountId; variance: AccountId; remainder: number }> {
  const scored = CONVERSION_RESIDUAL.flatMap((spec) => {
    const line = lines.find((item) => item.account === spec.applied);
    const units = line?.creditUnits ?? 0;
    const remainder = units % 100;
    if (units < 2 || remainder === 0) {
      return [];
    }
    return [{ ...spec, remainder }];
  });
  const preferred = scored.filter((item) => (drift > 0 ? item.remainder < 50 : item.remainder >= 50));
  const pool = preferred.length > 0 ? preferred : scored;
  return [...pool].sort((left, right) => right.remainder - left.remainder);
}

function moveAppliedUnitsToVariance(
  lines: readonly JournalLine[],
  applied: AccountId,
  variance: AccountId,
): JournalLine[] | null {
  const index = lines.findIndex((line) => line.account === applied);
  if (index < 0) {
    return null;
  }
  const appliedUnits = lines[index]!.creditUnits;
  const limit = Math.min(appliedUnits - 1, 99);
  let fallback: JournalLine[] | null = null;
  for (let moved = 1; moved <= limit; moved += 1) {
    const trial = lines.map((line, lineIndex) =>
      lineIndex === index ? credit(applied, asUnits(appliedUnits - moved)) : line,
    );
    assertRoundingResidualAccount(variance);
    trial.push(credit(variance, asUnits(moved)));
    if (journalCentDrift({ id: "", day: 0, memo: "", causeId: "", lines: trial }) !== 0) {
      continue;
    }
    if (unitsToCents(asUnits(moved)) === 1) {
      return trial;
    }
    if (!fallback) {
      fallback = trial;
    }
  }
  return fallback;
}