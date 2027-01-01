import {
  deserializeGame,
  parsePersistedGame,
  serializeGame,
  validatePersistedGameV1,
  type PersistedGameV1,
} from "../sim/persistence";
import type { GamePhase } from "../sim/scene";
import type { SimState } from "../sim/types";

export const LOCAL_SAVE_KEY = "theshopfloor.save.v1";

export function readShareSeedFromLocation(search = window.location.search): number | null {
  const param = new URLSearchParams(search).get("seed");
  if (param === null || param.trim() === "") {
    return null;
  }
  const seed = Number.parseInt(param, 10);
  if (!Number.isFinite(seed) || seed < 0) {
    return null;
  }
  return seed >>> 0;
}

export function writeShareSeedToLocation(seed: number): void {
  const url = new URL(window.location.href);
  url.searchParams.set("seed", String(seed >>> 0));
  window.history.replaceState(null, "", url);
}

export function readLocalSave(): PersistedGameV1 | null {
  try {
    const raw = localStorage.getItem(LOCAL_SAVE_KEY);
    if (!raw) {
      return null;
    }
    return parsePersistedGame(raw);
  } catch {
    return null;
  }
}

export function writeLocalSave(
  seed: number,
  phase: GamePhase,
  msPerDay: number,
  state: SimState,
): void {
  try {
    const blob = serializeGame(seed, phase, msPerDay, state);
    const raw = JSON.stringify(blob);
    validatePersistedGameV1(JSON.parse(raw));
    localStorage.setItem(LOCAL_SAVE_KEY, raw);
  } catch {
    // Quota, private mode, or validation failure — play continues without persisting.
  }
}

export function clearLocalSave(): void {
  try {
    localStorage.removeItem(LOCAL_SAVE_KEY);
  } catch {
    // ignore
  }
}

export function loadLocalSave(): {
  seed: number;
  phase: GamePhase;
  msPerDay: number;
  state: SimState;
} | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LOCAL_SAVE_KEY);
  } catch {
    return null;
  }
  if (!raw) {
    return null;
  }
  try {
    const blob = parsePersistedGame(raw);
    return deserializeGame(blob);
  } catch {
    clearLocalSave();
    return null;
  }
}