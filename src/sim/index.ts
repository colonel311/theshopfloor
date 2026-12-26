export interface SimState {
  readonly elapsedMs: number;
}

export function createSim(): SimState {
  return { elapsedMs: 0 };
}

export function advance(state: SimState, dtMs: number): SimState {
  return { elapsedMs: state.elapsedMs + dtMs };
}
