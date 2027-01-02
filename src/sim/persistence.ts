import { SCORECARD_ROLLING_WINDOW_WEEKS } from "../data/scorecardTargets";
import { miniaturesIndustry, type IndustryDef } from "../data/miniatures";
import { asCents, asUnits } from "./money";
import type { GamePhase } from "./scene";
import { sanitizeHabitFlags } from "../data/systemHabits";
import type { Clock, SimState, ZoomProgressState } from "./types";
import type { WeekMetricSample } from "./weekScorecardMetrics";
import { emptyCrewAbsentToday } from "./absenteeism";
import { defaultZoomProgress, grandfatherBoardEarned } from "./zoomProgress";

export const SAVE_FORMAT_VERSION = 2 as const;

export interface PersistedGameV1 {
  readonly version: typeof SAVE_FORMAT_VERSION;
  readonly savedAt: number;
  readonly seed: number;
  readonly phase: GamePhase;
  readonly msPerDay: number;
  readonly sim: PersistedSimV1;
}

/** Sim snapshot without industry def or transient playback fields. */
export type PersistedSimV1 = Omit<SimState, "industry" | "lastDayTimeline"> & {
  readonly industryId: string;
};

const INDUSTRIES: Readonly<Record<string, IndustryDef>> = {
  [miniaturesIndustry.id]: miniaturesIndustry,
};

export function industryForId(id: string): IndustryDef {
  const industry = INDUSTRIES[id];
  if (!industry) {
    throw new Error(`Unknown industry id: ${id}`);
  }
  return industry;
}

export function serializeSimState(state: SimState): PersistedSimV1 {
  const { industry, lastDayTimeline: _timeline, ...rest } = state;
  void _timeline;
  return {
    ...rest,
    industryId: industry.id,
  };
}

function coerceWeekMetrics(value: unknown): readonly WeekMetricSample[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const rows: WeekMetricSample[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") {
      continue;
    }
    const row = item as Record<string, unknown>;
    if (typeof row.scheduleRatio === "number" && typeof row.scrapRate === "number") {
      rows.push({
        scheduleRatio: row.scheduleRatio,
        scrapRate: row.scrapRate,
        weekIndex: typeof row.weekIndex === "number" ? row.weekIndex : null,
        dueKits: typeof row.dueKits === "number" ? row.dueKits : null,
        madeKits: typeof row.madeKits === "number" ? row.madeKits : null,
        shippedKits: typeof row.shippedKits === "number" ? row.shippedKits : null,
      });
    }
  }
  if (rows.length <= SCORECARD_ROLLING_WINDOW_WEEKS) {
    return rows;
  }
  return rows.slice(rows.length - SCORECARD_ROLLING_WINDOW_WEEKS);
}

function coerceZoomProgress(value: unknown, clock: Clock): ZoomProgressState {
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    const rawHabits =
      row.habits && typeof row.habits === "object"
        ? (row.habits as ZoomProgressState["habits"])
        : {};
    const playbackScene = row.playbackScene === "week" ? "week" : "day";
    const floorBurnout = row.floorBurnout === true;
    const shiftLeadHired = row.shiftLeadHired === true;
    let shiftLeadHiredMonthIndex: number | null = null;
    let shiftLeadHiredDayNumber: number | null = null;
    if (shiftLeadHired) {
      shiftLeadHiredMonthIndex =
        typeof row.shiftLeadHiredMonthIndex === "number"
          ? row.shiftLeadHiredMonthIndex
          : clock.monthIndex;
      shiftLeadHiredDayNumber =
        typeof row.shiftLeadHiredDayNumber === "number"
          ? row.shiftLeadHiredDayNumber
          : clock.dayNumber;
    }
    const scorecardTier =
      typeof row.scorecardTier === "number" && Number.isFinite(row.scorecardTier)
        ? Math.max(0, Math.floor(row.scorecardTier))
        : 0;
    const recentWeekMetrics = coerceWeekMetrics(row.recentWeekMetrics);
    const partial: ZoomProgressState = {
      shiftLeadHired,
      shiftLeadHiredMonthIndex,
      shiftLeadHiredDayNumber,
      habits: sanitizeHabitFlags(rawHabits),
      playbackScene,
      floorBurnout,
      recentWeekMetrics,
      scorecardTier,
      boardEarned: false,
    };
    const boardEarned =
      row.boardEarned === true
        ? true
        : row.boardEarned === false
          ? false
          : grandfatherBoardEarned(partial);
    return {
      ...partial,
      boardEarned,
      scorecardTier: row.boardEarned === undefined ? 0 : partial.scorecardTier,
    };
  }
  return defaultZoomProgress();
}

export function deserializeSimState(snapshot: PersistedSimV1): SimState {
  const { industryId, zoomProgress: rawZoom, ...rest } = snapshot as PersistedSimV1 & {
    zoomProgress?: unknown;
    monthPnlHistory?: SimState["monthPnlHistory"];
  };
  const monthPnlHistory = Array.isArray(rest.monthPnlHistory) ? rest.monthPnlHistory : [];
  const finished = false;
  const runEnd =
    rest.runEnd === "insolvent" || rest.runEnd === "sold" || rest.runEnd === "prestige"
      ? rest.runEnd
      : null;
  const decisionLogSummaries = Array.isArray(rest.decisionLogSummaries)
    ? rest.decisionLogSummaries
    : [];
  const clock: Clock = {
    monthIndex:
      typeof rest.clock.monthIndex === "number" && Number.isFinite(rest.clock.monthIndex)
        ? rest.clock.monthIndex
        : 0,
    weekIndex: rest.clock.weekIndex,
    dayIndex: rest.clock.dayIndex,
    dayNumber: rest.clock.dayNumber,
  };
  return {
    ...rest,
    clock,
    monthPnlHistory,
    decisionLogSummaries,
    runEnd,
    finished,
    disableStorageCompaction: false,
    industry: industryForId(industryId),
    zoomProgress: coerceZoomProgress(rawZoom, rest.clock),
    crewAbsentToday: emptyCrewAbsentToday(),
    lastDayTimeline: null,
    cashCents: asCents(rest.cashCents),
    opening: {
      ...rest.opening,
      cashCents: asCents(rest.opening.cashCents),
      receivablesCents: asCents(rest.opening.receivablesCents),
      payablesCents: asCents(rest.opening.payablesCents),
      accruedPayrollUnits: asUnits(rest.opening.accruedPayrollUnits),
      inventoryCents: asCents(rest.opening.inventoryCents),
    },
    accruedPayrollUnits: asUnits(rest.accruedPayrollUnits),
    actuals: {
      ...rest.actuals,
      resinPurchaseCents: asCents(rest.actuals.resinPurchaseCents),
      fixedOhCents: asCents(rest.actuals.fixedOhCents),
      preventiveOhCents: asCents(rest.actuals.preventiveOhCents),
      revenueCents: asCents(rest.actuals.revenueCents),
      collectionsCents: asCents(rest.actuals.collectionsCents),
      supplierPaymentsCents: asCents(rest.actuals.supplierPaymentsCents),
      payrollCents: asCents(rest.actuals.payrollCents),
      fixedOhPaidCents: asCents(rest.actuals.fixedOhPaidCents),
      packagingFeeCents: asCents(rest.actuals.packagingFeeCents),
    },
    receivables: rest.receivables.map((inv) => ({
      ...inv,
      amountCents: asCents(inv.amountCents),
      remainingCents: asCents(inv.remainingCents),
    })),
    payables: rest.payables.map((inv) => ({
      ...inv,
      amountCents: asCents(inv.amountCents),
      remainingCents: asCents(inv.remainingCents),
    })),
  };
}

export function serializeGame(
  seed: number,
  phase: GamePhase,
  msPerDay: number,
  state: SimState,
): PersistedGameV1 {
  return {
    version: SAVE_FORMAT_VERSION,
    savedAt: Date.now(),
    seed,
    phase,
    msPerDay,
    sim: serializeSimState(state),
  };
}

export function deserializeGame(blob: PersistedGameV1): {
  seed: number;
  phase: GamePhase;
  msPerDay: number;
  state: SimState;
} {
  if (blob.version !== SAVE_FORMAT_VERSION) {
    throw new Error(`Unsupported save version ${blob.version}`);
  }
  return {
    seed: blob.seed,
    phase: blob.phase,
    msPerDay: blob.msPerDay,
    state: deserializeSimState(blob.sim),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

const GAME_PHASES: readonly GamePhase[] = [
  "week-plan",
  "playback",
  "week-review",
  "month-complete",
];

const STRATEGIES = new Set(["schedule-true", "greedy-build-ahead", "scrap-overtime"]);
const RUN_ORDERS = new Set(["trooper-first", "captain-first", "alternate"]);

function requireNumber(value: unknown, label: string): void {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(label);
  }
}

function requireBoolean(value: unknown, label: string): void {
  if (typeof value !== "boolean") {
    throw new Error(label);
  }
}

function validateWeekResults(value: unknown): void {
  if (!Array.isArray(value)) {
    throw new Error("Save sim missing weekResults");
  }
  for (const row of value) {
    if (!isRecord(row)) {
      throw new Error("Save sim invalid weekResults row");
    }
    requireNumber(row.weekIndex, "Save sim invalid weekResults");
    requireNumber(row.scheduleKits, "Save sim invalid weekResults");
    requireNumber(row.backlogIn, "Save sim invalid weekResults");
    requireNumber(row.dueKits, "Save sim invalid weekResults");
    requireNumber(row.madeKits, "Save sim invalid weekResults");
    requireNumber(row.shippedKits, "Save sim invalid weekResults");
    requireNumber(row.scrapKits, "Save sim invalid weekResults");
    requireNumber(row.backlogOut, "Save sim invalid weekResults");
    requireNumber(row.bankedKits, "Save sim invalid weekResults");
  }
}

function validatePersistedSimV1(sim: Record<string, unknown>): void {
  if (typeof sim.industryId !== "string" || sim.industryId.length === 0) {
    throw new Error("Save missing industryId");
  }
  if (typeof sim.seed !== "number" || !Number.isFinite(sim.seed)) {
    throw new Error("Save sim missing seed");
  }
  if (typeof sim.strategy !== "string" || !STRATEGIES.has(sim.strategy)) {
    throw new Error("Save sim missing strategy");
  }
  requireBoolean(sim.finished, "Save sim missing finished");
  if (
    sim.runEnd !== undefined &&
    sim.runEnd !== null &&
    sim.runEnd !== "insolvent" &&
    sim.runEnd !== "sold" &&
    sim.runEnd !== "prestige"
  ) {
    throw new Error("Save sim invalid runEnd");
  }
  if (!isRecord(sim.rng) || typeof sim.rng.state !== "number") {
    throw new Error("Save sim missing rng");
  }
  if (!isRecord(sim.clock)) {
    throw new Error("Save sim missing clock");
  }
  if (sim.clock.monthIndex !== undefined) {
    requireNumber(sim.clock.monthIndex, "Save sim invalid clock");
  }
  requireNumber(sim.clock.weekIndex, "Save sim invalid clock");
  requireNumber(sim.clock.dayIndex, "Save sim invalid clock");
  requireNumber(sim.clock.dayNumber, "Save sim invalid clock");
  if (!Array.isArray(sim.schedule)) {
    throw new Error("Save sim missing schedule");
  }
  for (const kits of sim.schedule) {
    requireNumber(kits, "Save sim invalid schedule");
  }
  validateWeekResults(sim.weekResults);
  if (sim.monthPnlHistory !== undefined) {
    if (!Array.isArray(sim.monthPnlHistory)) {
      throw new Error("Save sim invalid monthPnlHistory");
    }
    for (const row of sim.monthPnlHistory) {
      if (!isRecord(row)) {
        throw new Error("Save sim invalid monthPnlHistory row");
      }
      requireNumber(row.monthIndex, "Save sim invalid monthPnlHistory");
      requireNumber(row.fiscalYearIndex, "Save sim invalid monthPnlHistory");
      requireNumber(row.totalShippedKits, "Save sim invalid monthPnlHistory");
      requireNumber(row.totalDueKits, "Save sim invalid monthPnlHistory");
      if (!isRecord(row.close)) {
        throw new Error("Save sim invalid monthPnlHistory close");
      }
    }
  }
  if (!isRecord(sim.weekPlan)) {
    throw new Error("Save sim missing weekPlan");
  }
  const makeTarget = sim.weekPlan.makeTarget;
  if (
    makeTarget !== "capacity" &&
    (typeof makeTarget !== "number" || !Number.isFinite(makeTarget))
  ) {
    throw new Error("Save sim invalid weekPlan makeTarget");
  }
  requireNumber(sim.weekPlan.overtimeMinutes, "Save sim invalid weekPlan");
  requireNumber(sim.weekPlan.pace, "Save sim invalid weekPlan");
  requireNumber(sim.weekPlan.scrapBias, "Save sim invalid weekPlan");
  requireNumber(sim.weekPlan.materialRefillGrams, "Save sim invalid weekPlan");
  requireNumber(sim.weekPlan.batchKits, "Save sim invalid weekPlan");
  if (typeof sim.weekPlan.runOrder !== "string" || !RUN_ORDERS.has(sim.weekPlan.runOrder)) {
    throw new Error("Save sim invalid weekPlan runOrder");
  }
  if (!isRecord(sim.inventory)) {
    throw new Error("Save sim missing inventory");
  }
  requireNumber(sim.inventory.resinGrams, "Save sim invalid inventory");
  requireNumber(sim.inventory.wipKits, "Save sim invalid inventory");
  requireNumber(sim.inventory.finishedKits, "Save sim invalid inventory");
  if (!isRecord(sim.inventory.kits)) {
    throw new Error("Save sim missing kit inventory");
  }
  if (!isRecord(sim.crew)) {
    throw new Error("Save sim missing crew");
  }
  requireNumber(sim.crew.headcount, "Save sim invalid crew");
  requireBoolean(sim.crew.assigned, "Save sim invalid crew");
  requireNumber(sim.crew.atMold, "Save sim invalid crew");
  requireNumber(sim.crew.atPack, "Save sim invalid crew");
  requireNumber(sim.crew.morale, "Save sim invalid crew");
  requireNumber(sim.crew.availability, "Save sim invalid crew");
  if (!isRecord(sim.ledger) || !Array.isArray(sim.ledger.journals)) {
    throw new Error("Save sim missing ledger journals");
  }
  for (const entry of sim.ledger.journals) {
    if (!isRecord(entry) || !Array.isArray(entry.lines)) {
      throw new Error("Save sim invalid ledger journal");
    }
    requireNumber(entry.day, "Save sim invalid ledger journal");
    if (typeof entry.id !== "string" || typeof entry.memo !== "string") {
      throw new Error("Save sim invalid ledger journal");
    }
  }
  if (typeof sim.ledger.nextJournal !== "number") {
    throw new Error("Save sim missing ledger nextJournal");
  }
  if (!isRecord(sim.actuals)) {
    throw new Error("Save sim missing actuals");
  }
  requireNumber(sim.actuals.shippedKits, "Save sim invalid actuals");
  requireNumber(sim.actuals.goodKits, "Save sim invalid actuals");
  requireNumber(sim.actuals.scrapKits, "Save sim invalid actuals");
  if (!Array.isArray(sim.log)) {
    throw new Error("Save sim missing log");
  }
  if (!Array.isArray(sim.actors)) {
    throw new Error("Save sim missing actors");
  }
}

type PersistedGameAnyVersion = PersistedGameV1 | (Omit<PersistedGameV1, "version"> & { version: 1 });

function migrateSaveV1ToV2(blob: PersistedGameAnyVersion): PersistedGameV1 {
  if (blob.version !== 1) {
    return blob;
  }
  const sim = blob.sim as Record<string, unknown>;
  return {
    version: SAVE_FORMAT_VERSION,
    savedAt: blob.savedAt,
    seed: blob.seed,
    phase: blob.phase,
    msPerDay: blob.msPerDay,
    sim: {
      ...(sim as PersistedSimV1),
      monthPnlHistory: Array.isArray(sim.monthPnlHistory) ? sim.monthPnlHistory : [],
      runEnd: null,
      finished: false,
    },
  };
}

export function validatePersistedGameV1(value: unknown): asserts value is PersistedGameAnyVersion {
  if (!isRecord(value)) {
    throw new Error("Save file is not an object");
  }
  if (value.version !== SAVE_FORMAT_VERSION && value.version !== 1) {
    throw new Error(`Unsupported save version ${String(value.version)}`);
  }
  if (typeof value.savedAt !== "number" || !Number.isFinite(value.savedAt)) {
    throw new Error("Save missing savedAt");
  }
  if (typeof value.seed !== "number" || !Number.isFinite(value.seed) || value.seed < 0) {
    throw new Error("Save missing seed");
  }
  if (typeof value.msPerDay !== "number" || !Number.isFinite(value.msPerDay) || value.msPerDay <= 0) {
    throw new Error("Save missing msPerDay");
  }
  if (!GAME_PHASES.includes(value.phase as GamePhase)) {
    throw new Error("Save missing phase");
  }
  if (!isRecord(value.sim)) {
    throw new Error("Save missing sim");
  }
  validatePersistedSimV1(value.sim);
}

export function parsePersistedGame(raw: string): PersistedGameV1 {
  const parsed: unknown = JSON.parse(raw);
  validatePersistedGameV1(parsed);
  return migrateSaveV1ToV2(parsed);
}

/** Round-trip through storage JSON for tests and integrity checks. */
export function persistGameThroughJson(
  seed: number,
  phase: GamePhase,
  msPerDay: number,
  state: SimState,
): SimState {
  const blob = serializeGame(seed, phase, msPerDay, state);
  const parsed = parsePersistedGame(JSON.stringify(blob));
  return deserializeGame(parsed).state;
}