/** Data-driven system / habit investments for weekly zoom progression (v0.5b). */
export type SystemHabitId =
  | "standard-work"
  | "visual-board"
  | "cross-training"
  | "preventive-maintenance";

export interface SystemHabitDef {
  readonly id: SystemHabitId;
  /** Plain label for placeholders; Kiln may replace. */
  readonly label: string;
  /** Crew time shown to the player (hours). */
  readonly crewHours: number;
  /** Posted to the ledger; not shown at floor/weekly zoom. */
  readonly cashCents: number;
  readonly moraleCost: number;
}

export const SYSTEM_HABITS: readonly SystemHabitDef[] = [
  {
    id: "standard-work",
    label: "Standard work cards",
    crewHours: 6,
    cashCents: 0,
    moraleCost: 2,
  },
  {
    id: "visual-board",
    label: "Visual schedule board",
    crewHours: 4,
    cashCents: 12_000,
    moraleCost: 1,
  },
  {
    id: "cross-training",
    label: "Cross-training plan",
    crewHours: 8,
    cashCents: 0,
    moraleCost: 3,
  },
  {
    id: "preventive-maintenance",
    label: "Preventive maintenance routine",
    crewHours: 5,
    cashCents: 8_000,
    moraleCost: 1,
  },
] as const;

export const SHIFT_LEAD_HIRE = {
  label: "Promote shift lead",
  crewHours: 10,
  cashCents: 45_000,
  moraleCost: 0,
} as const;

/** Minimum habits before the floor can run under a shift lead at week zoom. */
export const HABITS_REQUIRED_FOR_WEEKLY_ZOOM = 2;

export function habitDef(id: SystemHabitId): SystemHabitDef {
  const found = SYSTEM_HABITS.find((item) => item.id === id);
  if (!found) {
    throw new Error(`Unknown system habit ${id}`);
  }
  return found;
}