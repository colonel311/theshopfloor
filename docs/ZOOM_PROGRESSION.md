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
  boardEarned: boolean;
}
```

Defaults via `defaultZoomProgress()` (`recentWeekMetrics: []`, `scorecardTier: 0`, `boardEarned: false`). Persisted in save v1 on `sim.zoomProgress`. Older saves omitting fields → empty metrics, tier **0**, and **`boardEarned` derived** from tier-0 rolling unlock when metrics exist (`deriveBoardEarnedAtTierZero`); otherwise **false** (no lockout on load).

## Earned board gate

- **Per-week samples:** on each week close (`finishWeek`), append `weekCloseMetrics(recorded)` to `recentWeekMetrics`, drop oldest past **N** (forge default **4**, `SCORECARD_ROLLING_WINDOW_WEEKS`).
- **Promotion (sole path, week close only):** if `!boardEarned` and rolling averages beat **`scorecardTargetsForTier(scorecardTier)`**:
  - set `boardEarned = true`
  - `scorecardTier = min(tier + 1, max tier)`
- Stricter targets apply to the **next** earn only. Once earned for the week cycle, averages dipping below the current tier bar **does not** revoke `boardEarned`.
- **`weeklyZoomUnlocked`** = `boardEarned && shiftLeadHired && habitCount >= 2`.
- **`boardSceneAllowed`** = `weeklyZoomUnlocked && !floorBurnout` (#34). All routes (new week, hire, habit, week-plan, manual zoom) use this guard; **none** change `scorecardTier`.
- **`zoomOutToBoard`** only flips `playbackScene` to `week` when already unlocked; it does **not** promote tier.
- **`zoomInToFloor`** sets `boardEarned = false` (tier kept). Player must re-earn at the current tier bar.

Rolling averages require **N** stored weeks (default **6**, spans month boundaries via `continueToNextMonth`). Unlock check (earn only):

- `avg(scheduleRatio) >= tier.schedulePaceFactor`
- `avg(scrapRate) <= tier.maxScrapRate`
- at least **4** of those **6** closed weeks must each beat the same tier row (`minWeeksAboveTarget`)

Schedule ratio in rolling uses **made/due capped at 120%** by default (`overdriveCapPct`); shipped/due cap is optional in forge toggles.

Burnout / mid-week reds use `WEEK_SCORECARD_TUNING` only; tier rows apply **only** to rolling earn averages.

## Scorecard targets by tier (kaizen ratchet)

All numeric thresholds live in **one table** — `SCORECARD_TARGET_ROWS` in `src/data/scorecardTargets.ts`:

```ts
interface ScorecardTargetRow {
  readonly schedulePaceFactor: number;
  readonly maxScrapRate: number;
}
```

Forge toggles in `SCORECARD_PROGRESSION_TUNING`: window length, shipped-vs-made ratio for rolling schedule, `overdriveCapPct` (default **120**) when made/due cap mode is on.

## Crew / system progression (not RPG XP)

| Cause | Effect |
|------|--------|
| `investSystemHabit` / `hireShiftLead` | Cash, idle, morale; may widen playback scene when board already earned |
| Week close | Append rolling metrics; optional earn + tier bump |
| `zoomInToFloor` | Severance, remove lead, `boardEarned = false`, possible `floorBurnout` |

## Sim location

- `src/data/scorecardTargets.ts` — rolling window N, per-tier rows, overdrive cap
- `src/sim/weekScorecardMetrics.ts` — samples, averages, unlock check, legacy derive
- `src/sim/weekScorecard.ts` — red/green lines from tier
- `src/sim/zoomProgress.ts` — invest, hire, zoom, `applyWeekCloseZoomProgress`
- `src/sim/engine.ts` — `finishWeek` calls `applyWeekCloseZoomProgress`
- `src/sim/scene.ts` — `zoomSceneForPhase` respects `weeklyZoomUnlocked` / burnout

`zoomSceneForPhase(phase)` without `progress` treats weekly zoom as unlocked (headless golden month).

## Save / seed impact

Headless `simulateMonth` never touches zoom APIs → **golden seed 21 unchanged**.

## Kiln hooks

- `projectZoomProgress`: `boardEarned`, `rollingWeeksCounted`, `rollingWeeksRequired`, `rollingAverages`, `scorecardTargets`, `scorecardTier`, `rollingAverageUnlockSatisfied`, `weeklyZoomUnlocked`
- `#zoom-progress-debug` — bare readout with rolling avgs vs targets and earned flag