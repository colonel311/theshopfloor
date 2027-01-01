import { log } from "./actors";
import { debit, credit, post } from "./ledger";
import { addUnits, asUnits, laborUnits } from "./money";
import type { SimState } from "./types";

/** Paid crew time with no production — posts to labor efficiency variance (not WIP). */
export function postAbnormalIdleLaborMinutes(
  state: SimState,
  minutes: number,
  memo: string,
  causeId: string,
): SimState {
  if (minutes <= 0) {
    return state;
  }
  const payroll = laborUnits(minutes, state.industry.standards.laborRateCentsPerHour);
  let next: SimState = state;
  if (payroll !== asUnits(0)) {
    const ledger = post(next.ledger, next.clock.dayNumber, memo, causeId, [
      debit("laborEfficiencyVariance", payroll),
      credit("accruedPayroll", payroll),
    ]);
    next = {
      ...next,
      ledger,
      accruedPayrollUnits: addUnits(next.accruedPayrollUnits, payroll),
    };
  }
  next = {
    ...next,
    actuals: {
      ...next.actuals,
      laborMinutesIdle: next.actuals.laborMinutesIdle + minutes,
    },
  };
  return log(next, "hr", "abnormal-idle", null, `${memo}: ${minutes}m idle labor`);
}