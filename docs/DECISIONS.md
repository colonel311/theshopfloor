# Design decisions (forge call log)

Short entries for builder-scope decisions not yet folded into ROADMAP.

## Overtime undo before Run week (2026-12-29)

While the week is still in planning (`dayIndex === 0`, before **Run week**), overtime block length is **draft only** (`PendingOvertimePlan`). The player may set, clear, or change weeks (including 2 → 1 or back to none) with no sim, ledger, cash, morale, or `consecutiveOvertimeCommits` effect until **Run week** calls `commitPendingOvertimeAtRunWeek`, which applies a single `commitOvertimeWeeks` for the staged weeks.

After **Run week**, existing rules hold: committed multi-week blocks are irreversible for each committed week; back-to-back morale ramp uses **committed** weeks only.