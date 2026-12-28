import type { SimState } from "./types";

export interface FloorView {
  readonly weekIndex: number;
  readonly dayIndex: number;
  readonly scheduleKits: number;
  readonly backlog: number;
  readonly dueKits: number;
  readonly shippedKits: number;
  readonly finishedKits: number;
  readonly wipKits: number;
  readonly resinGrams: number;
  readonly scrapKits: number;
  readonly crewHeadcount: number;
  readonly machineWear: number;
  readonly deliveryFillRate: number;
  readonly overtimeAllowed: boolean;
  readonly maintenanceDeferred: boolean;
}

export interface DebugView {
  readonly floor: FloorView;
  readonly cashCents: number;
  readonly receivablesCents: number;
  readonly payablesCents: number;
  readonly accruedPayrollCents: number;
  readonly starvationLevel: SimState["starvation"]["level"];
  readonly monthClose: SimState["monthClose"];
  readonly log: SimState["log"];
}

export function projectFloor(state: SimState): FloorView {
  return {
    weekIndex: state.clock.weekIndex,
    dayIndex: state.clock.dayIndex,
    scheduleKits: state.schedule[state.clock.weekIndex] ?? 0,
    backlog: state.backlog,
    dueKits: state.weekDue,
    shippedKits: state.weekShipped,
    finishedKits: state.inventory.finishedKits,
    wipKits: state.inventory.wipKits,
    resinGrams: state.inventory.resinGrams,
    scrapKits: state.actuals.scrapKits,
    crewHeadcount: state.crew.headcount,
    machineWear: state.machine.wear,
    deliveryFillRate: state.starvation.deliveryFillRate,
    overtimeAllowed: state.starvation.overtimeAllowed,
    maintenanceDeferred: state.starvation.maintenanceDeferred,
  };
}

export function projectDebug(state: SimState): DebugView {
  return {
    floor: projectFloor(state),
    cashCents: state.cashCents,
    receivablesCents: remaining(state.receivables),
    payablesCents: remaining(state.payables),
    accruedPayrollCents: state.accruedPayrollCents,
    starvationLevel: state.starvation.level,
    monthClose: state.monthClose,
    log: state.log,
  };
}

function remaining(invoices: SimState["receivables"]): number {
  return invoices.reduce((sum, invoice) => sum + invoice.remainingCents, 0);
}
