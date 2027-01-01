import { centPreservingLegs, credit, journalCentDrift } from "./ledger";
import { addUnits, asUnits, unitsToCents, type Units } from "./money";
import type { AccountId, JournalLine, LedgerState } from "./types";

export function buildConversionJournalLines(
  packedLabor: Units,
  packedVoh: Units,
  packedFoh: Units,
  debitAccount: AccountId = "wipInventory",
): JournalLine[] {
  const totalUnits = addUnits(addUnits(packedLabor, packedVoh), packedFoh);
  const absorbedCents =
    unitsToCents(packedLabor) + unitsToCents(packedVoh) + unitsToCents(packedFoh);
  const lines: JournalLine[] = [
    ...centPreservingLegs(debitAccount, totalUnits, absorbedCents),
    credit("laborApplied", packedLabor),
    credit("variableOhApplied", packedVoh),
    credit("fixedOhAbsorbed", packedFoh),
  ];
  const drift = journalCentDrift({ id: "", day: 0, memo: "", causeId: "", lines: [...lines] });
  if (drift !== 0) {
    throw new Error(`Apply conversion cent drift ${drift} after cent-preserving WIP`);
  }
  return lines;
}

export function conversionResidualUnitsOnLedger(_ledger: LedgerState, _account: AccountId): Units {
  return asUnits(0);
}