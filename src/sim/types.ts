import type { ActorId, IndustryDef } from "../data/miniatures";
import type { RngState } from "./rng";

export type StrategyId = "schedule-true" | "greedy-build-ahead" | "scrap-overtime";

export type AccountId =
  | "cash"
  | "receivables"
  | "rawInventory"
  | "wipInventory"
  | "finishedInventory"
  | "payables"
  | "accruedPayroll"
  | "equity"
  | "retainedEarnings"
  | "revenue"
  | "cogs"
  | "materialPriceVariance"
  | "materialUsageVariance"
  | "laborRateVariance"
  | "laborEfficiencyVariance"
  | "variableOhSpendingVariance"
  | "variableOhEfficiencyVariance"
  | "fixedOhSpendingVariance"
  | "fixedOhVolumeVariance"
  | "roundingVariance"
  | "fixedOhControl"
  | "fixedOhAbsorbed"
  | "laborApplied"
  | "variableOhApplied"
  | "rentExpense"
  | "otherOperatingExpense";

export type VarianceId =
  | "materialPrice"
  | "materialUsage"
  | "laborRate"
  | "laborEfficiency"
  | "variableOhSpending"
  | "variableOhEfficiency"
  | "fixedOhSpending"
  | "fixedOhVolume"
  | "rounding";

export interface JournalLine {
  readonly account: AccountId;
  readonly debitCents: number;
  readonly creditCents: number;
}

export interface JournalEntry {
  readonly id: string;
  readonly day: number;
  readonly memo: string;
  readonly causeId: string;
  readonly lines: readonly JournalLine[];
}

export interface Invoice {
  readonly id: string;
  readonly dueDay: number;
  readonly amountCents: number;
  readonly remainingCents: number;
}

export interface Delivery {
  readonly id: string;
  readonly arriveDay: number;
  readonly gramsOrdered: number;
  readonly gramsFilled: number;
  readonly priceCentsPerKg: number;
}

export interface WeekPlan {
  readonly makeTarget: number | "capacity";
  readonly overtimeMinutes: number;
  readonly pace: number;
  readonly scrapBias: number;
}

export interface Clock {
  readonly monthIndex: number;
  readonly weekIndex: number;
  readonly dayIndex: number;
  readonly dayNumber: number;
}

export interface InventoryQty {
  readonly resinGrams: number;
  readonly wipKits: number;
  readonly finishedKits: number;
}

export interface CrewState {
  readonly headcount: number;
  readonly morale: number;
  readonly availability: number;
}

export interface MachineState {
  readonly wear: number;
  readonly currentKitId: string;
}

export interface StarvationConstraints {
  readonly level: "healthy" | "lean" | "starved";
  readonly deliveryFillRate: number;
  readonly overtimeAllowed: boolean;
  readonly maintenanceDeferred: boolean;
  readonly scrapAdder: number;
}

export interface ActorState {
  readonly id: ActorId;
  readonly lastDecisionId: string | null;
}

export interface DecisionEvent {
  readonly id: string;
  readonly day: number;
  readonly actor: ActorId | "floor";
  readonly kind: string;
  readonly causeId: string | null;
  readonly detail: string;
}

export interface PeriodActuals {
  readonly resinReceivedGrams: number;
  readonly resinPurchaseCents: number;
  readonly resinStandardReceiptCents: number;
  readonly resinIssuedGrams: number;
  readonly resinScrappedGrams: number;
  readonly goodKits: number;
  readonly scrapKits: number;
  readonly shippedKits: number;
  readonly laborMinutesRegular: number;
  readonly laborMinutesOvertime: number;
  readonly laborMinutesIdle: number;
  readonly laborMinutesChangeover: number;
  readonly laborAtStandardRateCents: number;
  readonly vohStandardOnActualCents: number;
  readonly machineMinutes: number;
  readonly variableOhCents: number;
  readonly fixedOhCents: number;
  readonly preventiveOhCents: number;
  readonly revenueCents: number;
  readonly collectionsCents: number;
  readonly supplierPaymentsCents: number;
  readonly payrollCents: number;
  readonly fixedOhPaidCents: number;
}

export interface VarianceLine {
  readonly id: VarianceId;
  readonly amountCents: number;
}

export interface ProfitAndLoss {
  readonly revenueCents: number;
  readonly cogsStandardCents: number;
  readonly variances: readonly VarianceLine[];
  readonly varianceTotalCents: number;
  readonly grossMarginCents: number;
  readonly operatingExpenseCents: number;
  readonly operatingProfitCents: number;
  readonly kitsSold: number;
  readonly kitsMade: number;
}

export interface CashFlow {
  readonly openingCashCents: number;
  readonly collectionsCents: number;
  readonly supplierPaymentsCents: number;
  readonly payrollCents: number;
  readonly overheadCents: number;
  readonly closingCashCents: number;
  readonly changeCents: number;
}

export interface ProfitToCashBridge {
  readonly operatingProfitCents: number;
  readonly receivablesIncreaseCents: number;
  readonly inventoryIncreaseCents: number;
  readonly payablesIncreaseCents: number;
  readonly accruedPayrollIncreaseCents: number;
  readonly cashFromOperationsCents: number;
}

export interface InventoryRollforward {
  readonly openingResinGrams: number;
  readonly receivedGrams: number;
  readonly issuedGrams: number;
  readonly closingResinGrams: number;
  readonly openingWipKits: number;
  readonly startedKits: number;
  readonly completedKits: number;
  readonly scrappedKits: number;
  readonly closingWipKits: number;
  readonly openingFinishedKits: number;
  readonly shippedKits: number;
  readonly closingFinishedKits: number;
  readonly openingInventoryCents: number;
  readonly closingInventoryCents: number;
}

export interface WeekResult {
  readonly weekIndex: number;
  readonly scheduleKits: number;
  readonly backlogIn: number;
  readonly dueKits: number;
  readonly madeKits: number;
  readonly shippedKits: number;
  readonly backlogOut: number;
  readonly bankedKits: number;
}

export interface MonthClose {
  readonly pnl: ProfitAndLoss;
  readonly cashFlow: CashFlow;
  readonly bridge: ProfitToCashBridge;
  readonly inventory: InventoryRollforward;
  readonly variancesClosed: boolean;
}

export interface OpeningSnapshot {
  readonly cashCents: number;
  readonly receivablesCents: number;
  readonly payablesCents: number;
  readonly accruedPayrollCents: number;
  readonly inventoryCents: number;
  readonly resinGrams: number;
  readonly wipKits: number;
  readonly finishedKits: number;
}

export interface LedgerState {
  readonly journals: readonly JournalEntry[];
  readonly nextJournal: number;
}

export interface SimState {
  readonly industry: IndustryDef;
  readonly seed: number;
  readonly rng: RngState;
  readonly clock: Clock;
  readonly strategy: StrategyId;
  readonly weekPlan: WeekPlan;
  readonly schedule: readonly number[];
  readonly backlog: number;
  readonly weekMade: number;
  readonly weekShipped: number;
  readonly weekDue: number;
  readonly inventory: InventoryQty;
  readonly crew: CrewState;
  readonly machine: MachineState;
  readonly cashCents: number;
  readonly receivables: readonly Invoice[];
  readonly payables: readonly Invoice[];
  readonly accruedPayrollCents: number;
  readonly inbound: readonly Delivery[];
  readonly actors: readonly ActorState[];
  readonly log: readonly DecisionEvent[];
  readonly nextEvent: number;
  readonly starvation: StarvationConstraints;
  readonly ledger: LedgerState;
  readonly actuals: PeriodActuals;
  readonly opening: OpeningSnapshot;
  readonly weekResults: readonly WeekResult[];
  readonly monthClose: MonthClose | null;
  readonly finished: boolean;
}
