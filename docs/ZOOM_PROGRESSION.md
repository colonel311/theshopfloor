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

interface WeekMetricSample {
  scheduleRatio: number; // shippedKits / dueKits at week close (1 if due is 0)
  scrapRate: number;     // scrapKits / madeKits at week close (0 if made is 0)
}

interface ZoomProgressState {
  shiftLeadHired: boolean;
  shiftLeadHiredMonthIndex: number | null;
  shiftLeadHiredDayNumber: number | null;
  habits: Partial<Record<SystemHabitId, true>>;
  playbackScene: PlaybackZoomScene;
  floorBurnout: boolean;
  recentWeekMetrics: WeekMetricSample[]; // bounded to rolling window N
  scorecardTier: number;
}
```

Defaults via `defaultZoomProgress()` (`recentWeekMetrics: []`, `scorecardTier: 0`). Persisted in save v1 on `sim.zoomProgress`. Older saves → **empty** `recentWeekMetrics`, tier **0**.

## Rolling average unlock (week board gate)

- **Per-week samples:** on each week close (`finishWeek`), append `weekCloseMetrics(recorded)` to `recentWeekMetrics`, drop oldest past **N** (forge default **4**, `SCORECARD_ROLLING_WINDOW_WEEKS` in `src/data/scorecardTargets.ts`).
- **Unlock averages:** for each metric, mean over **all samples currently stored** (must be **N** weeks — if `recentWeekMetrics.length < N`, unlock **not available yet**):
  - `avg(scheduleRatio) >= scorecardTargetsForTier(tier).schedulePaceFactor`
  - `avg(scrapRate) <= scorecardTargetsForTier(tier).maxScrapRate`
- **Also required:** `shiftLeadHired` && `habitCount >= 2`. **`boardSceneAllowed`** still requires `!floorBurnout` (#34).
- One bad week drags both averages until it ages out of the window and/or strong weeks lift the mean (overdrive ships harder than steady marginal play).

## Scorecard targets by tier (kaizen ratchet)

All numeric thresholds live in **one table** — `SCORECARD_TARGET_ROWS` in `src/data/scorecardTargets.ts`:

```ts
interface ScorecardTargetRow {
  readonly schedulePaceFactor: number;
  readonly maxScrapRate: number;
}
```

- **`scorecardTargetsForTier(tier)`** — clamps to last row.
- **Ratchet:** `scorecardTier + 1` only on **promotion** — player calls `zoomOutToBoard` (day → week). Week closes and steady greens do **not** bump tier. Zoom-in keeps tier (demotion OPEN in PR).
- Burnout / mid-week reds use `WEEK_SCORECARD_TUNING` only (`weekPerformanceScorecard`, `weekScorecardFromWeekClose`); tier rows apply **only** to rolling unlock averages.
- Forge toggles in `SCORECARD_PROGRESSION_TUNING`: window length, game-week closes mode, shipped-vs-made ratio cap for rolling schedule.

## Crew / system progression (not RPG XP)

| Cause | Effect |
|------|--------|
| `investSystemHabit` / `hireShiftLead` | Cash, idle, morale; may satisfy habit/lead gates |
| Week close | Append rolling metrics; optional tier ratchet |
| `zoomInToFloor` | Severance, remove lead, possible `floorBurnout` |

## Sim location

- `src/data/scorecardTargets.ts` — rolling window N, per-tier rows
- `src/sim/weekScorecardMetrics.ts` — samples, averages, unlock check
- `src/sim/weekScorecard.ts` — red/green lines from tier
- `src/sim/zoomProgress.ts` — invest, hire, zoom, `applyWeekCloseZoomProgress`
- `src/sim/engine.ts` — `finishWeek` calls `applyWeekCloseZoomProgress`

`zoomSceneForPhase(phase)` without `progress` treats weekly zoom as unlocked (headless golden month).

## Save / seed impact

Headless `simulateMonth` never touches zoom APIs → **golden seed 21 unchanged**.

## Kiln hooks

- `projectZoomProgress`: `rollingWeeksCounted`, `rollingWeeksRequired`, `rollingAverages`, `scorecardTargets`, `scorecardTier`, `rollingAverageUnlockSatisfied`, `weeklyZoomUnlocked`
- `#zoom-progress-debug` — bare readout with rolling avgs vs targets