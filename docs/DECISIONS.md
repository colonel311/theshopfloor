# Design decisions (forge call log)

Short entries for builder-scope decisions not yet folded into ROADMAP. Ledger posting detail lives in [ACCOUNTING_RULES.md](./ACCOUNTING_RULES.md).

## Endless calendar months (2027-01-01, Patrick)

**Decided:** The sim calendar rolls month to month without a fixed stop. A run ends **only** on (a) **insolvency** — v0.9d dignified unsavable-plant flow, not a hard game-over slap — or (b) **leadership exit/prestige** — v0.9c after a good fiscal year close when the player holds Year/Company zoom (sell / continue / prestige; multi-industry prestige lands v2.0). Data shape: `SimState.runEnd` is `'insolvent' | 'sold' | 'prestige' | null`; hooks documented in [CALENDAR.md](./CALENDAR.md). Month rollover (demand ramp, carryforward, bounded P&L history) ships ahead of months 2–12 on the old v0.5 scope so the **six-week zoom-out progression window** has room to play out. This slice leaves `runEnd` always `null`.

## v0.6 rolling scorecard unlock + kaizen targets (2027-01-01, Patrick)

**Decided:** Week board access uses **`boardEarned`**: rolling gate on week close only (`applyWeekCloseZoomProgress`). Store bounded `recentWeekMetrics` (`scheduleRatio`, `scrapRate`). Defaults: **N = 6** closed weeks, **4** of those weeks must each beat current-tier targets, plus full-window averages (`SCORECARD_PROGRESSION_TUNING`). **`weeklyZoomUnlocked`** = `boardEarned` && shift lead && 2 habits; burnout unchanged. Earn bumps **tier once**; stricter bar applies to next earn after zoom-in (`boardEarned` cleared, tier kept). Rolling schedule ratio uses **made/due** capped at **120%** overdrive unless forge ships cap is on. Saves missing `boardEarned` **grandfather**: lead + 2 habits → `boardEarned` true at tier 0 (no six-week history). Burnout scorecard stays main week-close rules. See `docs/ZOOM_PROGRESSION.md`.

## v0.6 zoom morale, idle labor, habit recovery (2027-01-01, Patrick)

**Decided:** Low crew morale applies a small deterministic throughput penalty (up to **5%** loss at morale 0; linear; see `MORALE_EFFECTS` / `moraleThroughputMultiplier`). Morale recovers toward baseline **2** points per day plus **0.5** per adopted system habit when below 100, **skipped on days in weeks with committed overtime**. System/habit/shift-lead/zoom-in crew idle minutes post as **abnormal idle** — Dr `laborEfficiencyVariance`, Cr `accruedPayroll` at standard rate (`postAbnormalIdleLaborMinutes`).

**Superseded (2027-01-01):** Escalating zoom-in cash fees per week and `zoomInsThisWeek` — replaced by **shift-lead severance** ([v0.6 zoom-in severance and tenure](#v0-6-zoom-in-severance-and-tenure-2027-01-01-patrick)).

## v0.6 zoom-in severance and tenure (2027-01-01, Patrick)

**Decided:** Zoom-in = career step back — pays shift-lead **severance**, removes the lead, player must **rehire** at week start to unlock the board again. Severance cash = **shift-lead weekly pay × (2 + full game months of tenure)**, **capped at 26 weeks** total. One game month = one year of service. Weekly pay = regular week at industry labor rate (`shiftLeadWeeklyPayCents`). Integer cent math with existing ledger rounding; **no equity plug**. Post **Dr `severanceExpense`, Cr `cash`**. Track **`shiftLeadHiredMonthIndex`** and **`shiftLeadHiredDayNumber`** on hire/rehire; clear on zoom-in removal. Saves without tenure fields default hire month/day to the save clock when a lead exists.

## v0.6 floor burnout and absenteeism (2027-01-01, Patrick)

**Decided:** Weekly **performance** scorecard at zoom-in (schedule pace + scrap rate; red/green only). Zoom-in on a **mostly red** week sets **`floorBurnout`**, blocking **zoom out** until a **mostly green** week closes (`weekScorecardFromWeekClose` on `finishWeek`). Not read from morale directly. **Absenteeism:** deterministic seeded daily call-out chance rises as morale falls (zero at baseline morale); unpaid — fewer hands via `effectiveCrewAvailability`. `DayTimeline` exposes `crewAbsentMold`, `crewAbsentPack`, `crewPresentMold`, `crewPresentPack`. Tunables: `WEEK_SCORECARD_TUNING`, `ABSENTEEISM_TUNING`.

## GAAP gameplay exceptions EX-002–EX-005 (2027-01-01, Patrick)

Jan 1, 2027 ~10:27 AM ET: Patrick **aligned to recommendations** on `docs/ACCOUNTING_RULES.md` GAAP review. Promoted four items from “possible gaps” to **Exceptions to GAAP (for gameplay)**:

- **EX-002:** Pure standard inventory; all variances (incl. PPV) close to COGS — planned fix: ROADMAP later GAAP inventory valuation.
- **EX-003:** Floor scrap through material usage variance — same later pass.
- **EX-004:** Rework labor expensed, not re-absorbed — accepted for now.
- **EX-005:** Returns on arrival, no ASC 606 expected-returns at sale — revisit with management zoom.

**Outsource pack fee** (OpEx vs conversion cost): still **not** a GAAP exception; **Decided 2027-01-01** — posts to `outsourcePackVariance` and closes to COGS (**PR #33**).

**EX-001** (Dec 31 rounding residuals) unchanged.

## v0.5b closed; zoom-out moves to v0.6 (2026-12-31)

Dec 31, 2026: Patrick closed #12; zoom-out rebuilt fresh as a v0.6 slice.

## Alive pass (2026-12-31)

Dec 31, 2026: Alive pass added; A/B/C were candidates until Patrick picked **floor option 1 — bigger live floor**. Bottleneck zoom (camera + minimap) queued next. Foreman dialog and week report card dropped (too generated).

## LOCKED: Rounding residuals post only to the incurred account of the cost driver; absorption stays standard × qty. (2026-12-31, Patrick)

Rounding residuals post only to the incurred (actual) account of the cost driver that caused them, and reach P&L in the period. Absorption stays exactly at standard × quantity. Never equity, retained earnings, inventory, or applied/absorbed overhead.

**Apply conversion:** WIP debit and applied/absorbed credits at exactly standard × quantity per driver (labor applied, variable overhead applied, fixed overhead absorbed). Unit totals stay card × cumulative good kits. Never cent-true-up WIP or inventory; when a journal would not cent-balance from per-line rounding alone, batch split first, then post the residual only to the incurred account for that driver. Applied/absorbed unit lines stay unchanged.

**Cross-foot on applied at month-end:** When journal cents on applied drivers differ from `unitsToCents(card × qty)` because of per-line cent sums, month-end close posts the difference to the incurred account for that driver (labor efficiency, variable overhead spending) before applied is cleared. Applied units are unchanged.

**Payroll and VOH cash:** Cent drift on Pay payroll and Variable overhead incurred posts to labor efficiency and variable overhead spending variance respectively.

Allowed incurred targets are listed in `ROUNDING_RESIDUAL_ACCOUNTS` in `src/sim/ledger.ts`. Replaces the Dec 27 variance-on-conversion rule.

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

**Data shape:** `DayTimeline { dayIndex; crewAtMold; crewAtPack; hours: HourTick[] }`, `HourTick { hour; overtime; moldStarts; moldedGood; scrap; packed; packPileKits; resinGramsLeft; status; reason; bottleneck }` with statuses `running` | `changeover` | `maintenance` | `resin-out` | `pack-backlog` | `crew-unassigned` | `idle-target-met`. `packPileKits` is running WIP at pack (opening day WIP plus cumulative molded good minus packed, clamped ≥0). `bottleneck` is `pack` on `pack-backlog`, `mold` on `changeover` | `maintenance` | `resin-out`, else `null`. Crew on the timeline is the split at **produceDay** (after Run-week commit on day 0).

**Rules:** Timeline is built **inside `produceDay`** from the same day quantities (changeover, maintenance, capacity, resin, pack pool, OT). Regular rows **hours 0–7**; separate **OT rows** (`overtime: true`) at hour 8+ (60 min each, partial last). Minute phases laid in order; kit counts split with largest-remainder. **No parallel sim**, no ledger postings. Rolled scrap splits the day's total (no extra RNG).

**UI:** `formatDayTimelineLine`; Kiln hook `#day-timeline-line`. Playback calls **one real `advanceDay` at day start**, reveals `lastDayTimeline` tick-by-tick against before-state counters, commits after-state on the last tick (`msPerHour` (Normal 1000 ms/hour); OT days run longer in proportion to hour count).

## Outsourced pack fee is conversion variance, not OpEx (2027-01-01)

**Rule:** Per-kit outsource retail packaging fees post to `outsourcePackVariance` (conversion variance → COGS in period), not `otherOperatingExpense`. Inventory carrying value stays standard-only (EX-002); fees are never capitalized into FG/WIP.

**Journal:** Dr `outsourcePackVariance`, Cr `payables` on each `postOutsourcePackFee` accrual.

**P&L:** Fee appears in month variances as `outsourcePack`; gross margin absorbs it; operating expense excludes it. Operating profit for the same physical month matches treating the fee as operating expense, but gross margin is lower by the fee.

Full posting rules: [docs/ACCOUNTING_RULES.md](./ACCOUNTING_RULES.md) (outsourced retail packaging fee section).

## Inline-pack slow-burn cost (2026-12-29)

**Why molding, not a new fee:** The response copy is “pack on the molding line.” Inline pays with **throughput and scrap on the shared line**, visible in month metrics (scrap kits, labor/OT, morale), not a hidden subsidy matching the no-packaging-response baseline.

**Mechanics:** While `inline-pack` is active, `inlinePackMoldCapacityMultiplier` caps mold starts/day, `inlinePackMoldLaborMultiplier` inflates mold labor minutes per kit, and `inlinePackScrapRateAdder` adds floor scrap. Good-policy harness OT in weeks 3–4 recovers schedule on tight seeds without making inline the dominant OP/cash choice.