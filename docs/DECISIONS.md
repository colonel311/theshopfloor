# Design decisions (forge call log)

Short entries for builder-scope decisions not yet folded into ROADMAP.

## Overtime undo before Run week (2026-12-29)

While the week is still in planning (`dayIndex === 0`, before **Run week**), overtime block length is **draft only** (`PendingOvertimePlan`). The player may set, clear, or change weeks (including 2 → 1 or back to none) with no sim, ledger, cash, morale, or `consecutiveOvertimeCommits` effect until **Run week** calls `commitPendingOvertimeAtRunWeek`, which applies a single `commitOvertimeWeeks` for the staged weeks.

After **Run week**, existing rules hold: committed multi-week blocks are irreversible for each committed week; back-to-back morale ramp uses **committed** weeks only.

## Pack labor day 1 and week-plan crew (2026-12-29)

Pack labor (routing minutes per kit) is enforced on every production day once the game starts; only **outsource-pack** zeroes floor pack minutes. Mold vs pack crew split is **drafted** on the week board (`PendingCrewPlan.atMold`, 0 = no change) and committed at **Run week**, mirroring overtime draft.

Curated event responses (`setPackagingResponse`, `setSecondKitResponse`, `setQualityReturnsResponse`) may change freely while `dayIndex === 0`; after the week runs, `assertWeekPlanEditable` blocks switches.

Customer demand stays `monthScheduleKits` `[400, 450, 500, 450]`. Packaging throughput is tuned in `src/data/events.ts` (outsource fee, dedicated bench minutes per kit, inline labor multiplier) so each choice meets the peak week with a reasonable plan and different longer-term costs.

## Inline-pack slow-burn cost (2026-12-29)

**Why molding, not a new fee:** The response copy is “pack on the molding line.” Inline pays with **throughput and scrap on the shared line**, visible in month metrics (scrap kits, labor/OT, morale), not a hidden subsidy matching the no-packaging-response baseline.

**Mechanics:** While `inline-pack` is active, `inlinePackMoldCapacityMultiplier` caps mold starts/day, `inlinePackMoldLaborMultiplier` inflates mold labor minutes per kit, and `inlinePackScrapRateAdder` adds floor scrap. Good-policy harness OT in weeks 3–4 recovers schedule on tight seeds without making inline the dominant OP/cash choice.