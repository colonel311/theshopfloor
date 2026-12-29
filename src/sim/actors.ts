import type { ActorId } from "../data/miniatures";
import { deriveStarvation } from "./starvation";
import type { DecisionEvent, SimState, StarvationConstraints } from "./types";

export interface ActorTurn {
  readonly state: SimState;
  readonly starvation: StarvationConstraints;
}

export function runWeeklyActors(state: SimState): ActorTurn {
  let next = state;
  next = decideBoard(next);
  next = decideSales(next);
  next = decideCustomers(next);
  const finance = decideFinance(next);
  next = finance.state;
  next = decidePurchasing(next, finance.starvation);
  next = decideSuppliers(next);
  next = decideMaintenance(next, finance.starvation);
  next = decideHr(next);
  return { state: next, starvation: finance.starvation };
}

function decideBoard(state: SimState): SimState {
  const target = state.schedule.reduce((sum, kits) => sum + kits, 0);
  return log(state, "board", "set-target", null, `Month ship target ${target} kits`);
}

function decideSales(state: SimState): SimState {
  const kits = state.schedule[state.clock.weekIndex] ?? 0;
  return log(state, "sales", "publish-schedule", lastId(state, "board"), `Week ${state.clock.weekIndex + 1} schedule ${kits} kits`);
}

function decideCustomers(state: SimState): SimState {
  const due = state.receivables.filter((invoice) => invoice.dueDay <= state.clock.dayNumber);
  const amount = due.reduce((sum, invoice) => sum + invoice.remainingCents, 0);
  return log(
    state,
    "customers",
    "pay-terms",
    lastId(state, "sales"),
    amount > 0 ? `Customers paying ${amount} cents due` : "No customer payments due",
  );
}

function decideFinance(state: SimState): { state: SimState; starvation: StarvationConstraints } {
  const starvation = deriveStarvation(state.industry, state.cashCents);
  const next = log(
    state,
    "finance",
    "cash-guardrail",
    lastId(state, "customers"),
    starvation.level === "healthy"
      ? "Cash covers near-term bills"
      : `Cash guardrail ${starvation.level}: fill ${starvation.deliveryFillRate}, overtime ${starvation.overtimeAllowed ? "allowed" : "denied"}, systems ${starvation.systemsBlocked ? "held" : "open"}`,
  );
  return { state: { ...next, starvation }, starvation };
}

function decidePurchasing(state: SimState, starvation: StarvationConstraints): SimState {
  return log(
    state,
    "purchasing",
    "resin-order",
    lastId(state, "finance"),
    `Reorder resin with fill rate ${starvation.deliveryFillRate}`,
  );
}

function decideSuppliers(state: SimState): SimState {
  return log(
    state,
    "suppliers",
    "lead-time",
    lastId(state, "purchasing"),
    `Supplier lead time ${state.industry.supplierLeadDays} days`,
  );
}

function decideMaintenance(state: SimState, starvation: StarvationConstraints): SimState {
  return log(
    state,
    "maintenance",
    starvation.maintenanceDeferred ? "defer-pm" : "run-pm",
    lastId(state, "finance"),
    starvation.maintenanceDeferred ? "Preventive work deferred" : "Preventive work scheduled",
  );
}

function decideHr(state: SimState): SimState {
  return log(
    state,
    "hr",
    "crew-availability",
    lastId(state, "maintenance"),
    `Crew availability ${state.crew.availability}`,
  );
}

export function log(
  state: SimState,
  actor: ActorId | "floor",
  kind: string,
  causeId: string | null,
  detail: string,
): SimState {
  const event: DecisionEvent = {
    id: `e${state.nextEvent}`,
    day: state.clock.dayNumber,
    actor,
    kind,
    causeId,
    detail,
  };
  const actors = state.actors.map((item) =>
    item.id === actor ? { ...item, lastDecisionId: event.id } : item,
  );
  return {
    ...state,
    actors,
    log: [...state.log, event],
    nextEvent: state.nextEvent + 1,
  };
}

function lastId(state: SimState, actor: ActorId): string | null {
  return state.actors.find((item) => item.id === actor)?.lastDecisionId ?? null;
}
