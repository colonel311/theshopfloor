# Zoom-out and crew progression (v0.6 systems)

Data shape for the day→week zoom rebuild (#12 reference only). Kiln owns visuals; this doc is the sim contract.

## Zoom levels (this slice)

| Level | `ZoomScene` | Unlocked when | Player sees (sim projection) |
|-------|-------------|---------------|------------------------------|
| Day | `day` | Always | Floor playback, week-plan while board locked |
| Week | `week` | `weeklyZoomUnlocked` | Scheduling board at week-plan/review; optional playback scene |

Monthly+ zoom is out of scope. Progression here is **day ↔ week** only.

## `ZoomProgressState` (`SimState.zoomProgress`)

```ts
type PlaybackZoomScene = "day" | "week";
type SystemHabitId =
  | "standard-work"
  | "visual-board"
  | "cross-training"
  | "preventive-maintenance";

interface ZoomProgressState {
  shiftLeadHired: boolean;
  habits: Partial<Record<SystemHabitId, true>>;
  playbackScene: PlaybackZoomScene;
  zoomInsThisWeek: number;
}
```

Defaults via `defaultZoomProgress()`. Persisted in save v1 on `sim.zoomProgress`. Loads without `zoomProgress` get defaults (pre-v0.6 saves).

## Crew / system progression (not RPG XP)

Progression is **investments + hire**, not per-operator skill XP:

| Cause (player action) | Posted / tracked effect | Floor-visible symptom |
|----------------------|-------------------------|------------------------|
| `investSystemHabit(id)` | Cash → `otherOperatingExpense` when `cashCents` > 0; `crew.morale` −`moraleCost`; `actuals.laborMinutesIdle` + crew-hours×60 | None at weekly zoom (no dollars on screen) |
| `hireShiftLead()` | Same posting pattern | None |
| `zoomInToFloor()` (mid-week, board scene) | Cash $60/layer; morale −6; idle +45 min | Morale/pace only |

**Unlock rule:** `weeklyZoomUnlocked` = `shiftLeadHired` && `habitCount >= HABITS_REQUIRED_FOR_WEEKLY_ZOOM` (2). Data in `src/data/systemHabits.ts`.

Habits do **not** buff throughput in this slice; they only gate zoom and spend resources (slow-burn metrics via morale and idle time).

## Sim location

- `src/data/systemHabits.ts` — habit and shift-lead costs
- `src/sim/zoomProgress.ts` — invest, hire, zoom in/out, projections, week reset
- `src/sim/scene.ts` — scene + `PlayerInputId` gating with `zoomSceneForPhase(phase, progress?)`
- `src/sim/engine.ts` — `createSim` init; `resetPlaybackZoomForWeek` in `startWeek`

`zoomSceneForPhase(phase)` without `progress` treats weekly zoom as unlocked (headless golden month and legacy tests).

## Save / seed impact

- New field on every new game; headless `simulateMonth` never touches zoom APIs → **golden seed 21 unchanged**.
- Player-driven invests/zoom-in change cash, morale, idle actuals, and ledger journals deterministically from seed + action order.

## Ledger (same PR as postings)

Dr `otherOperatingExpense`, Cr `cash` for habit, shift-lead, and zoom-in cash charges. Idle labor increases efficiency variance path via `laborMinutesIdle` only (no new accounts). See `docs/ACCOUNTING_RULES.md` system investment section.

## Kiln hooks (DOM ids only)

- `#zoom-progress-debug` — bare debug readout (systems PR)
- `#zoom-progress-panel` — reserved for Kiln
- `projectZoomProgress(state)`, `weeklyZoomUnlocked`, scene model `allowedInputs` for `zoom.*`