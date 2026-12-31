# Design decisions (forge call log)

Short entries for builder-scope decisions not yet folded into ROADMAP.

## Overtime undo before Run week (2026-12-29)

While the week is still in planning (`dayIndex === 0`, before **Run week**), overtime block length is **draft only** (`PendingOvertimePlan`). The player may set, clear, or change weeks (including 2 → 1 or back to none) with no sim, ledger, cash, morale, or `consecutiveOvertimeCommits` effect until **Run week** calls `commitPendingOvertimeAtRunWeek`, which applies a single `commitOvertimeWeeks` for the staged weeks.

After **Run week**, existing rules hold: committed multi-week blocks are irreversible for each committed week; back-to-back morale ramp uses **committed** weeks only.

## Crew starts unassigned (2026-12-29)

**Data shape:** `CrewState.assigned` is `false` until the first Run-week commit. While unassigned, `atMold`/`atPack` are zero and `availability` is zero — not a “0 means default” sentinel. `PendingCrewPlan.atMold` is `number | null` (`null` = not staged this week).

Week 1: player stages mold/pack split on the week board; Run week is blocked until `crewAssignmentComplete`. Week 2+: committed split seeds `pendingCrew` as a draft; player may edit before Run week. Packaging event picks do **not** auto-stage crew (`packagingResponseCrewHintAtMold` is hint data only). Headless `simulateMonth` sets week-1 draft via `applyHeadlessStrategyCrew` (schedule-true **3/1**) so the golden month is unchanged.

## Pack labor day 1 and week-plan crew (2026-12-29)

Pack labor (routing minutes per kit) is enforced on every production day once the game starts; only **outsource-pack** zeroes floor pack minutes. Mold vs pack crew split is **drafted** on the week board (`PendingCrewPlan.atMold`, 0 = no change) and committed at **Run week**, mirroring overtime draft.

Curated event responses (`setPackagingResponse`, `setSecondKitResponse`, `setQualityReturnsResponse`) may change freely while `dayIndex === 0`; after the week runs, `assertWeekPlanEditable` blocks switches.

Customer demand stays `monthScheduleKits` `[400, 450, 500, 450]`. Packaging throughput is tuned in `src/data/events.ts` (outsource fee, dedicated bench minutes per kit, inline labor multiplier) so each choice meets the peak week with a reasonable plan and different longer-term costs.

## Week-plan forecast (playability step 3, 2026-12-29)

**Data shape:** `WeekForecast` — `dueKits`, `projectedMade`, `projectedShipped`, `projectedShortfall`, `bottleneck` (`mold` | `pack` | `resin` | `crew-unassigned` | `cash` | `none`), `perDay[]` with `limitedBy`, `projectedOtMinutes`, `projectedOutsourceFeeCents`, `projectedScrapKits`, `notes[]`.

**Pure fn:** `forecastWeek(state)` clones state, runs five **`advanceDay`** calls with `randomness: "expected"` on the copy only (staged crew/OT commit at day 0 inside `advanceDay`). Expected mode uses deterministic scrap rates and does not advance RNG. Input state is unchanged.

**UI:** bare placeholder format in `src/ui/weekPlanForecast.ts`; `#week-plan-forecast` on the week-plan sheet updates during `weekPlanSheet.sync` (week-plan phase).

## Hourly day timeline (playability step 4, 2026-12-31)

**Data shape:** `DayTimeline { dayIndex; hours: HourTick[] }`, `HourTick { hour; overtime; moldStarts; moldedGood; scrap; packed; resinGramsLeft; status; reason }` with statuses `running` | `changeover` | `maintenance` | `resin-out` | `pack-backlog` | `crew-unassigned` | `idle-target-met`.

**Rules:** Timeline is built **inside `produceDay`** from the same day quantities (changeover, maintenance, capacity, resin, pack pool, OT). Eight hour rows; minute phases laid in order (changeover → maintenance → production → idle). Kit counts split with largest-remainder. **No parallel sim**, no ledger postings from the timeline. Rolled mode scrap is the day's scrap split across hours (no extra RNG). `previewDayTimeline` mirrors morning steps before produce (deliveries, quality) so playback matches `advanceDay`.

**UI:** `formatDayTimelineLine` in `src/ui/dayTimelineLine.ts`; Kiln hook `#day-timeline-line` on the game header during playback. Playback advances eight ticks per day (`msPerDay / 8`); one `advanceDay` after the eighth tick.

## Inline-pack slow-burn cost (2026-12-29)

**Why molding, not a new fee:** The response copy is “pack on the molding line.” Inline pays with **throughput and scrap on the shared line**, visible in month metrics (scrap kits, labor/OT, morale), not a hidden subsidy matching the no-packaging-response baseline.

**Mechanics:** While `inline-pack` is active, `inlinePackMoldCapacityMultiplier` caps mold starts/day, `inlinePackMoldLaborMultiplier` inflates mold labor minutes per kit, and `inlinePackScrapRateAdder` adds floor scrap. Good-policy harness OT in weeks 3–4 recovers schedule on tight seeds without making inline the dominant OP/cash choice.