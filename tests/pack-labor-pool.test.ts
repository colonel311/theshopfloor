import { describe, expect, it } from "vitest";
import { commitPendingCrewAtRunWeek, createSim, setPendingCrewAtMold } from "../src/sim";
import { packLaborMinutesPool } from "../src/sim/events";

function poolAtMold(mold: number, absent: { readonly mold: number; readonly pack: number }) {
  const state = commitPendingCrewAtRunWeek(setPendingCrewAtMold(createSim(1, "schedule-true"), mold));
  return packLaborMinutesPool({ ...state, crewAbsentToday: absent });
}

describe("packLaborMinutesPool", () => {
  it("matches main capacity at zero absences for several crew splits", () => {
    expect(poolAtMold(2, { mold: 0, pack: 0 })).toBe(640);
    expect(poolAtMold(3, { mold: 0, pack: 0 })).toBe(480);
  });

  it("halves dedicated pack capacity when one of two packers is absent", () => {
    expect(poolAtMold(2, { mold: 0, pack: 1 })).toBe(320);
  });

  it("is zero when every assigned packer is absent", () => {
    expect(poolAtMold(2, { mold: 0, pack: 2 })).toBe(0);
    expect(poolAtMold(3, { mold: 0, pack: 1 })).toBe(0);
  });
});