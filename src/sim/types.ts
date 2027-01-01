import type { SystemHabitId } from "../data/systemHabits";
import type { WeekMetricSample } from "./weekScorecardMetrics";
import type {
  PackagingResponseId,
  QualityReturnsResponseId,
  SecondKitResponseId,
} from "../data/events";
import type { KitInventory } from "./kitInventory";
import type { ActorId, IndustryDef } from "../data/miniatures";
import type { Cents, Units } from "./money";
import type { RngState } from "./rng";

export type StrategyId = "schedule-true" | "greedy-build-ahead" | "scrap-overtime";

export type SimRandomness = "rolled" | "expected";

export type ProductionLimiter = "mold" | "pack" | "resin" | "crew-unassigned" | "cash" | "none";

export interface SimDayDiagnostic {
  readonly dayIndex: number;
  readonly moldedGood: number;
  readonly packed: number;
  readonly shipped: number;
  readonly scrapKits: number;
  readonly limitedBy: ProductionLimiter;
}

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
  | "salesReturns"
  | "returnedGoodsInventory"
  | "qualityScrapLoss"
  | "cogs"
  | "materialPriceVariance"
  | "materialUsageVariance"
  | "laborRateVariance"
  | "laborEfficiencyVariance"
  | "variableOhSpendingVariance"
  | "variableOhEfficiencyVariance"
  | "fixedOhSpendingVariance"
  | "fixedOhVolumeVariance"
  | "outsourcePackVariance"
  | "fixedOhControl"
  | "fixedOhAbsorbed"
  | "laborApplied"
  | "variableOhApplied"
  | "rentExpense"
  | "otherOperatingExpense"
  | "severanceExpense";

export type VarianceId =
  | "materialPrice"
  | "materialUsage"
  | "laborRate"
  | "laborEfficiency"
  | "variableOhSpending"
  | "variableOhEfficiency"
  | "fixedOhSpending"
  | "fixedOhVolume"
  | "outsourcePack";

export interface JournalLine {
  readonly account: AccountId;
  readonly debitUnits: Units;
  readonly creditUnits: Units;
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
  readonly amountCents: Cents;
  readonly remainingCents: Cents;
}

export interface Delivery {
  readonly id: string;
  readonly arriveDay: number;
  readonly gramsOrdered: number;
  readonly gramsFilled: number;
  readonly priceCentsPerKg: number;
}

export type RunOrder = "trooper-first" | "captain-first" | "alternate";

export interface WeekPlan {
  readonly makeTarget: number | "capacity";
  readonly overtimeMinutes: number;
  readonly pace: number;
  readonly scrapBias: number;
  readonly materialRefillGrams: number;
  /** Kits to mold before switching when two kits are live. */
  readonly batchKits: number;
  readonly runOrder: RunOrder;
}

/** Week-board overtime intent before Run week; does not affect sim until committed. */
export interface PendingOvertimePlan {
  readonly weeks: number;
  readonly minutesPerWeek: number;
}

/** Week-board mold/pack split before Run week; `null` = not staged yet. */
export interface PendingCrewPlan {
  readonly atMold: number | null;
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
  readonly kits: KitInventory;
}

export type PlaybackZoomScene = "day" | "week";

export interface ZoomProgressState {
  readonly shiftLeadHired: boolean;
  /** Game month index when the current shift lead was hired or rehired; null when no lead. */
  readonly shiftLeadHiredMonthIndex: number | null;
  /** Sim day number when the current shift lead was hired or rehired; null when no lead. */
  readonly shiftLeadHiredDayNumber: number | null;
  readonly habits: Readonly<Partial<Record<SystemHabitId, true>>>;
  readonly playbackScene: PlaybackZoomScene;
  /** Stuck on floor playback until a mostly-green performance week clears it. */
  readonly floorBurnout: boolean;
  /** Last N closed-week metric samples for rolling unlock (bounded in data tuning). */
  readonly recentWeekMetrics: readonly WeekMetricSample[];
  /** Kaizen tier into `SCORECARD_TARGET_ROWS`. */
  readonly scorecardTier: number;
  /** Week-board access earned via rolling promotion; zoom-in clears until re-earned. */
  readonly boardEarned: boolean;
}

export interface CrewState {
  readonly headcount: number;
  /** False until the first Run-week commit; unassigned crew do not work. */
  readonly assigned: boolean;
  readonly atMold: number;
  readonly atPack: number;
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
  /** New system or habit investments blocked; cash-driven. */
  readonly systemsBlocked: boolean;
}

export interface ActorState {
  readonly id: ActorId;
  readonly lastDecisionId: string | null;
}

export interface DecisionEvent {
  readonly id: string;
  readonly day: number;
  /** Set when trimming or persisting for monthly summaries. */
  readonly monthIndex?: number;
  readonly actor: ActorId | "floor";
  readonly kind: string;
  readonly causeId: string | null;
  readonly detail: string;
}

/** Compact actor decision trail kept after event-log pruning (management reveal). */
export interface MonthDecisionLogSummary {
  readonly monthIndex: number;
  readonly eventCount: number;
  readonly kinds: readonly string[];
  readonly actors: readonly string[];
}

export interface PeriodActuals {
  readonly resinReceivedGrams: number;
  readonly resinPurchaseCents: Cents;
  readonly resinStandardReceiptUnits: Units;
  readonly resinIssuedGrams: number;
  readonly resinScrappedGrams: number;
  readonly goodKits: number;
  readonly scrapKits: number;
  readonly returnKits: number;
  readonly qcScrapKits: number;
  readonly reworkKits: number;
  readonly shippedKits: number;
  readonly laborMinutesRegular: number;
  readonly laborMinutesRework: number;
  readonly laborMinutesOvertime: number;
  readonly laborMinutesIdle: number;
  readonly laborMinutesChangeover: number;
  readonly laborAtStandardRateUnits: Units;
  readonly vohStandardOnActualUnits: Units;
  readonly machineMinutes: number;
  readonly variableOhUnits: Units;
  readonly fixedOhCents: Cents;
  readonly preventiveOhCents: Cents;
  readonly revenueCents: Cents;
  readonly collectionsCents: Cents;
  readonly supplierPaymentsCents: Cents;
  readonly payrollCents: Cents;
  readonly fixedOhPaidCents: Cents;
  readonly packagingFeeCents: Cents;
}

export interface PackagingEventState {
  readonly arrived: boolean;
  readonly response: PackagingResponseId | null;
  readonly hintSeen: boolean;
}

export interface SecondKitEventState {
  readonly arrived: boolean;
  readonly response: SecondKitResponseId | null;
  readonly hintSeen: boolean;
}

export interface QualityReturnsEventState {
  readonly arrived: boolean;
  readonly response: QualityReturnsResponseId | null;
  readonly hintSeen: boolean;
  /** Kits waiting to arrive at QC the next production day. */
  readonly pendingReturnArrivals: number;
}

export interface ProductionRunState {
  readonly kitId: string;
  readonly nextKitId: string;
  readonly batchRemaining: number;
}

export interface VarianceLine {
  readonly id: VarianceId;
  readonly amountCents: Cents;
}

export interface ProfitAndLoss {
  readonly revenueCents: Cents;
  readonly cogsStandardCents: Cents;
  readonly variances: readonly VarianceLine[];
  readonly varianceTotalCents: Cents;
  readonly grossMarginCents: Cents;
  readonly operatingExpenseCents: Cents;
  readonly operatingProfitCents: Cents;
  readonly kitsSold: number;
  readonly kitsMade: number;
}

export interface CashFlow {
  readonly openingCashCents: Cents;
  readonly collectionsCents: Cents;
  readonly supplierPaymentsCents: Cents;
  readonly payrollCents: Cents;
  readonly overheadCents: Cents;
  /** Cash journals in the period not in collections, payables, payroll, or overhead memos. */
  readonly otherCents: Cents;
  readonly closingCashCents: Cents;
  readonly changeCents: Cents;
}

export interface ProfitToCashBridge {
  readonly operatingProfitCents: Cents;
  readonly receivablesIncreaseCents: Cents;
  readonly inventoryIncreaseCents: Cents;
  readonly payablesIncreaseCents: Cents;
  readonly accruedPayrollIncreaseCents: Cents;
  readonly cashFromOperationsCents: Cents;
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
  readonly openingInventoryCents: Cents;
  readonly closingInventoryCents: Cents;
}

export interface WeekResult {
  readonly weekIndex: number;
  readonly scheduleKits: number;
  readonly backlogIn: number;
  readonly dueKits: number;
  readonly madeKits: number;
  readonly shippedKits: number;
  readonly scrapKits: number;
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

/** Locked snapshot appended to history on continue; not the live review object. */
export type RunEndReason = "insolvent" | "sold" | "prestige";
export type RunEnd = RunEndReason | null;

export interface ClosedMonthRecord {
  readonly monthIndex: number;
  readonly fiscalYearIndex: number;
  readonly totalShippedKits: number;
  readonly totalDueKits: number;
  readonly close: MonthClose;
}

export interface OpeningSnapshot {
  readonly cashCents: Cents;
  readonly receivablesCents: Cents;
  readonly payablesCents: Cents;
  readonly accruedPayrollUnits: Units;
  readonly inventoryCents: Cents;
  readonly resinGrams: number;
  readonly wipKits: number;
  readonly finishedKits: number;
}

export interface LedgerState {
  readonly journals: readonly JournalEntry[];
  readonly nextJournal: number;
}

export type { DayTimeline, HourTick, HourTickStatus } from "./dayTimeline";

export interface SimState {
  readonly industry: IndustryDef;
  readonly seed: number;
  readonly randomness: SimRandomness;
  readonly rng: RngState;
  /** Populated during expected-mode weeks (forecast path). */
  readonly dayDiagnostics: readonly SimDayDiagnostic[];
  /** Last completed production day decomposition (no ledger). */
  readonly lastDayTimeline: import("./dayTimeline").DayTimeline | null;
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
  readonly cashCents: Cents;
  readonly receivables: readonly Invoice[];
  readonly payables: readonly Invoice[];
  readonly accruedPayrollUnits: Units;
  readonly inbound: readonly Delivery[];
  readonly actors: readonly ActorState[];
  readonly log: readonly DecisionEvent[];
  readonly decisionLogSummaries: readonly MonthDecisionLogSummary[];
  readonly nextEvent: number;
  /** Test harness only: skip ledger/log compaction at month close. */
  readonly disableStorageCompaction?: boolean;
  readonly starvation: StarvationConstraints;
  readonly ledger: LedgerState;
  readonly actuals: PeriodActuals;
  readonly opening: OpeningSnapshot;
  readonly weekResults: readonly WeekResult[];
  readonly monthClose: MonthClose | null;
  readonly monthPnlHistory: readonly ClosedMonthRecord[];
  /** null while the run continues; v0.9c/v0.9d set insolvent | sold | prestige. */
  readonly runEnd: RunEnd;
  /** Legacy field; endless runs stay false. */
  readonly finished: boolean;
  readonly playerOverridesMakeTarget: boolean;
  readonly playerOverridesOvertime: boolean;
  readonly playerOverridesRefill: boolean;
  readonly playerMaintenanceDefer: boolean;
  readonly overtimeCommittedWeeksRemaining: number;
  readonly overtimeCommittedMinutesPerWeek: number;
  readonly pendingOvertime: PendingOvertimePlan;
  readonly pendingCrew: PendingCrewPlan;
  readonly consecutiveOvertimeCommits: number;
  readonly consecutiveOvertimeWeeks: number;
  readonly weekResinOrderPlaced: boolean;
  readonly weekScrapAtStart: number;
  readonly packaging: PackagingEventState;
  readonly secondKit: SecondKitEventState;
  readonly qualityReturns: QualityReturnsEventState;
  readonly productionRun: ProductionRunState;
  readonly applyHeadlessStrategyCrew: boolean;
  readonly autoEventDefaults: boolean;
  readonly packagingResponseOverride: PackagingResponseId | null;
  readonly secondKitResponseOverride: SecondKitResponseId | null;
  readonly qualityReturnsResponseOverride: QualityReturnsResponseId | null;
  readonly zoomProgress: ZoomProgressState;
  readonly crewAbsentToday: import("./absenteeism").CrewAbsentToday;
}
