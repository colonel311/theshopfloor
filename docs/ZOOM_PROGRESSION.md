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
  scheduleRatio: number; // made/due at week close when overdrive on (see below)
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

Defaults via `defaultZoomProgress()` (`recentWeekMetrics: []`, `scorecardTier: 0`, `boardEarned: false`). Persisted in save v1/v2 on `sim.zoomProgress`.

### Grandfathering older saves

If `boardEarned` is missing: **`boardEarned = shiftLeadHired && habitCount >= 2`**, **`scorecardTier = 0`**. No rolling history required. **`floorBurnout`** still blocks the board via `boardSceneAllowed`. Explicit `boardEarned: false` stays false.

## Earned board gate

- **Per-week samples:** on each week close (`finishWeek`), append `weekCloseMetrics(recorded)` to `recentWeekMetrics`, drop oldest past **N** (forge default **6**, `SCORECARD_PROGRESSION_TUNING.rollingWindowWeeks`).
- **Promotion (sole path, week close only):** if `!boardEarned` and rolling gate passes for **`scorecardTargetsForTier(scorecardTier)`**:
  - set `boardEarned = true`
  - `scorecardTier = min(tier + 1, max tier)`
- Stricter targets apply to the **next** earn only. Averages dipping later **does not** revoke `boardEarned`.
- **`weeklyZoomUnlocked`** = `boardEarned && shiftLeadHired && habitCount >= 2`.
- **`boardSceneAllowed`** = `weeklyZoomUnlocked && !floorBurnout` (#34). All routes (new week, hire, habit, week-plan, manual zoom) use this guard; **none** change `scorecardTier` except week-close earn.
- **`zoomOutToBoard`** only flips `playbackScene` to `week` when already unlocked; it does **not** promote tier.
- **`zoomInToFloor`** sets `boardEarned = false`, clears `recentWeekMetrics` (tier kept). Re-earn needs **six fresh closed weeks** in the new window at the **current** (stricter) tier bar before `boardEarned` flips again.

### Rolling gate (earn only)

Requires **N = 6** stored weeks, **`minWeeksAboveTarget` = 4**:

- `avg(scheduleRatio) >= tier.schedulePaceFactor`
- `avg(scrapRate) <= tier.maxScrapRate`
- at least **4** of those **6** closed weeks must each beat the same tier row

Rolling schedule ratio defaults to **made/due** capped at **120%** (`overdriveCapPct`). Optional forge toggle uses **shipped/due** instead (overdrive cap off).

Burnout / mid-week reds use `WEEK_SCORECARD_TUNING` only; **tier rows apply only to rolling earn**, not burnout.

## Scorecard targets by tier (kaizen ratchet)

All numeric thresholds live in **one table** — `SCORECARD_TARGET_ROWS` in `src/data/scorecardTargets.ts`. Tier rows gate **unlock/earn averages only**, not burnout scorecard lines.

```ts
interface ScorecardTargetRow {
  readonly schedulePaceFactor: number;
  readonly maxScrapRate: number;
}
```

Forge toggles in `SCORECARD_PROGRESSION_TUNING`: `rollingWindowWeeks`, `minWeeksAboveTarget`, shipped-vs-made schedule mode, `overdriveCapPct` (default **120**).

## Crew / system progression (not RPG XP)

| Cause | Effect |
|------|--------|
| `investSystemHabit` / `hireShiftLead` | Cash, idle, morale; may widen playback scene when board already earned |
| Week close | Append rolling metrics; optional earn + tier bump |
| `zoomInToFloor` | Severance, remove lead, `boardEarned = false`, clears `recentWeekMetrics`; re-earn needs six fresh weeks at current tier; possible `floorBurnout` |

## Sim location

- `src/data/scorecardTargets.ts` — rolling window N, per-tier rows, overdrive cap
- `src/sim/weekScorecardMetrics.ts` — samples, averages, unlock check
- `src/sim/weekScorecard.ts` — red/green burnout lines from `WEEK_SCORECARD_TUNING` (not tier rows)
- `src/sim/zoomProgress.ts` — invest, hire, zoom, `applyWeekCloseZoomProgress`, `grandfatherBoardEarned`
- `src/sim/engine.ts` — `finishWeek` calls `applyWeekCloseZoomProgress`
- `src/sim/scene.ts` — `zoomSceneForPhase` respects `weeklyZoomUnlocked` / burnout

`zoomSceneForPhase(phase)` without `progress` treats weekly zoom as unlocked (headless golden month).

## Save / seed impact

Headless `simulateMonth` never touches zoom APIs → **golden seed 21 unchanged**.

## Kiln hooks

`projectZoomProgress(state)` fields:

- `shiftLeadHired`, `habitCount`, `habitsRequired`, `habitIds`
- `boardEarned`, `weeklyZoomUnlocked`, `playbackScene`
- `floorBurnout`, `systemsBlocked`
- `rollingWeeksCounted`, `rollingWeeksRequired`
- `rollingAverages` (`scheduleRatio`, `scrapRate`, `weeksCounted`) or null
- `rollingWeeksAboveTarget`, `rollingWeeksAboveTargetRequired`
- `rollingAverageUnlockSatisfied`
- `scorecardTier`, `scorecardTargets` (`schedulePaceFactor`, `maxScrapRate`)
- `nextZoomInSeveranceCents`
- `weekPerformanceScorecard` (mid-week burnout lines)
- `rollingWindow.entries[]` — `{ weekNumber: number | null, label: string | null, onTarget, savedByOverdrive }` oldest→newest, max 6
- `rollingWindow.justClosedIndex` — `number | null` (last index after a week closes: week-start `dayIndex === 0`, or month-end review while `monthClose` is set)
- `lastClosedWeek` — `{ weekNumber: number | null, shippedKits: number | null, dueKits: number | null, onTarget } | null`  
  `onTarget` uses the **rolling tier made-vs-plan rule** (`weekBeatsTierTargets`), not the burnout scorecard (full ship).
- `actions.hireShiftLead` / `actions.buyHabit` / `actions.zoomIn` — `{ inputType, allowed, blockedReason }` via `src/sim/zoomActionGuards.ts` (same guards as `isPlayerInputAllowed` and reducers)
- `availableHabits[]` — `{ id, displayName, owned, canBuy, blockedReason }`

`savedByOverdrive`: on target with made-vs-plan credit in the rolling sample, off target when scored on kits shipped vs kits the plan called for (`weekMetricSampleWithoutOverdriveCredit` always uses shipped/due).

`blockedReason`: `run_inactive` | `month_review_pending` | `week_plan_locked` | `wrong_scene` | `systems_blocked` | `already_hired` | `habit_already_owned` | `weekly_zoom_locked` | `already_on_floor` | `floor_burnout`.

`WeekMetricSample` in `recentWeekMetrics` stores `weekIndex`, `dueKits`, `madeKits`, `shippedKits` (legacy saves omit → load as `null`; rolling `weekNumber` / `label` may be null).

`#zoom-progress-debug` — bare readout with earned flag, rolling avgs vs targets, weeks-above count.