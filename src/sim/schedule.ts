import type { WeekResult } from "./types";

export interface WeekShipInput {
  readonly weekIndex: number;
  readonly scheduleKits: number;
  readonly backlogIn: number;
  readonly finishedBeforeShip: number;
  readonly madeKits: number;
}

export function weekDue(scheduleKits: number, backlogIn: number): number {
  return scheduleKits + backlogIn;
}

export function shipAgainstDue(finishedKits: number, dueKits: number): {
  shippedKits: number;
  backlogOut: number;
  bankedKits: number;
} {
  const shippedKits = Math.min(finishedKits, dueKits);
  return {
    shippedKits,
    backlogOut: dueKits - shippedKits,
    bankedKits: finishedKits - shippedKits,
  };
}

export function closeWeek(input: WeekShipInput): WeekResult {
  const dueKits = weekDue(input.scheduleKits, input.backlogIn);
  const shipped = shipAgainstDue(input.finishedBeforeShip, dueKits);
  return {
    weekIndex: input.weekIndex,
    scheduleKits: input.scheduleKits,
    backlogIn: input.backlogIn,
    dueKits,
    madeKits: input.madeKits,
    shippedKits: shipped.shippedKits,
    scrapKits: 0,
    backlogOut: shipped.backlogOut,
    bankedKits: shipped.bankedKits,
  };
}

export function changeoverMinutes(kitCount: number, fromKitId: string, toKitId: string, standardMinutes: number): number {
  if (kitCount <= 1 || fromKitId === toKitId) {
    return 0;
  }
  return standardMinutes;
}
