import { miniaturesIndustry, type IndustryDef } from "../data/miniatures";
import { asCents, asUnits } from "./money";
import type { GamePhase } from "./scene";
import type { SimState } from "./types";

export const SAVE_FORMAT_VERSION = 1 as const;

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

export function deserializeSimState(snapshot: PersistedSimV1): SimState {
  const { industryId, ...rest } = snapshot;
  return {
    ...rest,
    industry: industryForId(industryId),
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

export function validatePersistedGameV1(value: unknown): asserts value is PersistedGameV1 {
  if (!isRecord(value)) {
    throw new Error("Save file is not an object");
  }
  if (value.version !== SAVE_FORMAT_VERSION) {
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
  const sim = value.sim;
  if (typeof sim.industryId !== "string" || sim.industryId.length === 0) {
    throw new Error("Save missing industryId");
  }
  if (typeof sim.seed !== "number" || !Number.isFinite(sim.seed)) {
    throw new Error("Save sim missing seed");
  }
  if (!isRecord(sim.rng) || typeof sim.rng.state !== "number") {
    throw new Error("Save sim missing rng");
  }
  if (!isRecord(sim.clock)) {
    throw new Error("Save sim missing clock");
  }
  if (!isRecord(sim.ledger) || !Array.isArray(sim.ledger.journals)) {
    throw new Error("Save sim missing ledger journals");
  }
  if (typeof sim.ledger.nextJournal !== "number") {
    throw new Error("Save sim missing ledger nextJournal");
  }
  if (!isRecord(sim.actuals)) {
    throw new Error("Save sim missing actuals");
  }
}

export function parsePersistedGame(raw: string): PersistedGameV1 {
  const parsed: unknown = JSON.parse(raw);
  validatePersistedGameV1(parsed);
  return parsed;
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