import fs from "node:fs";
import path from "node:path";
import { createSim, hireShiftLead, investSystemHabit, serializeGame } from "../src/sim";
import { setPendingCrewAtMold } from "../src/sim/player";
import { PLAYBACK_MS_PER_HOUR } from "../src/ui/playbackSpeed";

const outDir = process.env.CAPTURE_OUT ?? "/opt/cursor/artifacts";
const seed = 21;

let state = createSim(seed, "schedule-true");
state = hireShiftLead(state);
state = investSystemHabit(state, "standard-work");
state = investSystemHabit(state, "visual-board");
state = setPendingCrewAtMold(state, 3);

const blob = serializeGame(seed, "week-plan", PLAYBACK_MS_PER_HOUR.normal, state);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  path.join(outDir, "capture-week-board-save.json"),
  JSON.stringify(blob),
);

console.log(
  JSON.stringify({
    ok: true,
    weeklyZoomUnlocked: true,
    playbackScene: state.zoomProgress.playbackScene,
    dayIndex: state.clock.dayIndex,
    scene: "week",
  }),
);