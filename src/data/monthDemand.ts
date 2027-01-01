import type { IndustryDef } from "./miniatures";
import { createRng, nextFloat } from "../sim/rng";

/** Months over which weekly demand ramps from 1.0 to the plateau multiplier. */
export const DEMAND_RAMP_MONTHS = 6;

/** Target demand multiplier after the ramp (gentle). */
export const DEMAND_PLATEAU_MULTIPLIER = 1.15;

/** Max per-week jitter magnitude as a fraction (deterministic per seed + month). */
const DEMAND_WEEK_JITTER = 0.1;

/**
 * Weekly kit demand for a calendar month. Month 0 matches industry data exactly.
 */
export function monthScheduleKits(
  seed: number,
  industry: IndustryDef,
  monthIndex: number,
): readonly number[] {
  const template = industry.monthScheduleKits;
  if (monthIndex <= 0) {
    return [...template];
  }
  const rampT = Math.min(monthIndex, DEMAND_RAMP_MONTHS) / DEMAND_RAMP_MONTHS;
  const multiplier = 1 + rampT * (DEMAND_PLATEAU_MULTIPLIER - 1);
  let rng = createRng(seed ^ (monthIndex * 0x9e3779b9));
  return template.map((baseWeek) => {
    let roll = nextFloat(rng);
    rng = roll.rng;
    const jitterRaw = (roll.value * 2 - 1) * DEMAND_WEEK_JITTER;
    return Math.max(1, Math.round(baseWeek * multiplier * (1 + jitterRaw)));
  });
}