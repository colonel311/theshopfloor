# Design decisions (forge call log)

Short entries for builder-scope decisions not yet folded into ROADMAP.

## v0.5b closed; zoom-out moves to v0.6 (2026-12-31)

Dec 31, 2026: Patrick closed #12; zoom-out rebuilt fresh as a v0.6 slice.

## Alive pass (2026-12-31)

Dec 31, 2026: Alive pass added; A/B/C are candidates until Patrick picks.

## LOCKED: Rounding residuals post only to variance accounts; never equity. (2026-12-31)

A rounding residual is the leftover from making a journal balance to the cent. It may post only to a named variance account: material price, material usage, labor rate, labor efficiency, variable overhead spending, variable overhead efficiency, fixed overhead spending, or fixed overhead volume. It must never post to equity, retained earnings, cash, inventory, payables, receivables, payroll, applied overhead, or absorbed overhead.

Apply conversion keeps one line each for labor applied, variable overhead applied, and fixed overhead absorbed. If those rounded cents do not balance, the residual units move onto a variance line in that same journal. Labor rounding goes to labor efficiency, because conversion posts standard labor and the labor-rate variance is recognized later from actual pay. Variable overhead rounding goes to variable overhead spending. Fixed overhead rounding goes to fixed overhead volume. If more than one component rounded, the residual goes to the component whose remainder matches the journal drift and sits farthest from a whole cent.

Month-end statements read journal cents on each variance account after applied overhead is cleared and rate/spending splits run. Standard labor applied for the labor-efficiency comparison is the net `laborApplied` credited on every `Apply conversion` journal (including units moved off applied into variance on those journals), not a single-kit cost card scaled by total good kits. Any cent drift from clearing applied overhead posts only to the matching variance account and must be at most ninety-nine cents or the sim throws.

Rework completions post an `Apply conversion` journal that credits applied overhead and debits variance so good kits from rework carry the same applied base as floor completions before month-end clear.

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

**Rules:** Timeline is built **inside `produceDay`** from the same day quantities (changeover, maintenance, capacity, resin, pack pool, OT). Regular rows **hours 0–7**; separate **OT rows** (`overtime: true`) at hour 8+ (60 min each, partial last). Minute phases laid in order; kit counts split with largest-remainder. **No parallel sim**, no ledger postings. Rolled scrap splits the day's total (no extra RNG).

**UI:** `formatDayTimelineLine`; Kiln hook `#day-timeline-line`. Playback calls **one real `advanceDay` at day start**, reveals `lastDayTimeline` tick-by-tick against before-state counters, commits after-state on the last tick (`msPerHour` (Normal 1000 ms/hour); OT days run longer in proportion to hour count).

## Inline-pack slow-burn cost (2026-12-29)

**Why molding, not a new fee:** The response copy is “pack on the molding line.” Inline pays with **throughput and scrap on the shared line**, visible in month metrics (scrap kits, labor/OT, morale), not a hidden subsidy matching the no-packaging-response baseline.

**Mechanics:** While `inline-pack` is active, `inlinePackMoldCapacityMultiplier` caps mold starts/day, `inlinePackMoldLaborMultiplier` inflates mold labor minutes per kit, and `inlinePackScrapRateAdder` adds floor scrap. Good-policy harness OT in weeks 3–4 recovers schedule on tight seeds without making inline the dominant OP/cash choice.