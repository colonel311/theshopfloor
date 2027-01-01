import {
  displayMonthNumber,
  fiscalYearNumber,
} from "./calendar";
import type { SimState, WeekResult } from "./types";

export interface MonthWeekPhysicalRow {
  readonly weekNumber: number;
  readonly dueKits: number;
  readonly shippedKits: number;
  readonly scheduleMet: boolean;
  readonly missKits: number;
}

/** Floor/weekly zoom month-end projection — no money fields. */
export interface MonthEndPhysicalView {
  readonly monthNumber: number;
  readonly fiscalYearNumber: number;
  readonly weeks: readonly MonthWeekPhysicalRow[];
  readonly totalDueKits: number;
  readonly totalShippedKits: number;
  readonly monthScheduleMet: boolean;
  readonly monthMissKits: number;
  readonly backlogCarried: number;
  readonly scrapKits: number;
  readonly crewAtMold: number;
  readonly crewAtPack: number;
  readonly crewMorale: number;
  readonly finishedOnHand: number;
  readonly resinKg: number;
  readonly zoomReadiness: string;
}

export const MONTH_END_PHYSICAL_FIELD_KEYS = [
  "monthNumber",
  "fiscalYearNumber",
  "weeks",
  "totalDueKits",
  "totalShippedKits",
  "monthScheduleMet",
  "monthMissKits",
  "backlogCarried",
  "scrapKits",
  "crewAtMold",
  "crewAtPack",
  "crewMorale",
  "finishedOnHand",
  "resinKg",
  "zoomReadiness",
] as const satisfies readonly (keyof MonthEndPhysicalView)[];

const FINANCIAL_TEXT =
  /\$|operatingProfit|profit|revenue|payable|receivable|variance|gross margin|cogs|absorption|cash flow|p&l|balance sheet|\bcash\b/i;

export function assertMonthEndPhysicalNoMoneyLeak(view: MonthEndPhysicalView): void {
  const text = JSON.stringify(view);
  if (FINANCIAL_TEXT.test(text)) {
    throw new Error("Month-end physical view must not contain financial text");
  }
}

export function projectMonthEndPhysical(state: SimState): MonthEndPhysicalView | null {
  if (!state.monthClose) {
    return null;
  }
  const weeks = state.weekResults.map((row) => weekRow(row));
  const totalDueKits = state.weekResults.reduce((s, row) => s + row.scheduleKits, 0);
  const totalShippedKits = weeks.reduce((s, w) => s + w.shippedKits, 0);
  const monthMissKits = state.backlog;
  const view: MonthEndPhysicalView = {
    monthNumber: displayMonthNumber(state.clock.monthIndex),
    fiscalYearNumber: fiscalYearNumber(state.clock.monthIndex),
    weeks,
    totalDueKits,
    totalShippedKits,
    monthScheduleMet: monthMissKits === 0,
    monthMissKits,
    backlogCarried: state.backlog,
    scrapKits: state.actuals.scrapKits,
    crewAtMold: state.crew.atMold,
    crewAtPack: state.crew.atPack,
    crewMorale: state.crew.morale,
    finishedOnHand: state.inventory.finishedKits,
    resinKg: Math.round(state.inventory.resinGrams / 1000),
    zoomReadiness: zoomReadinessCopy(state),
  };
  assertMonthEndPhysicalNoMoneyLeak(view);
  return view;
}

function weekRow(row: WeekResult): MonthWeekPhysicalRow {
  const missKits = Math.max(0, row.dueKits - row.shippedKits);
  return {
    weekNumber: row.weekIndex + 1,
    dueKits: row.dueKits,
    shippedKits: row.shippedKits,
    scheduleMet: missKits === 0,
    missKits,
  };
}

function zoomReadinessCopy(state: SimState): string {
  const { starvation } = state;
  if (starvation.level === "starved" || starvation.level === "lean") {
    return "Deliveries and overtime still look tight. Keep the schedule before easing up.";
  }
  return "";
}