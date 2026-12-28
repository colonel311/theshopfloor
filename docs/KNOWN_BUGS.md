# Known bugs and deferred fixes

Playtest and review items not yet fixed. Each entry names what you see, where it was found, and which **roadmap slice** owns the fix. When a slice ships, remove its entries here.

See [ROADMAP.md](../ROADMAP.md) for slice order and gates.

## v0.3 — floor (playtest, head `838cb45`, 390×844 / 390×758)

| # | What you see | Where found | Fix in |
|---|---|---|---|
| 1 | Overtime tonight does not add that day’s overtime when the weekly overtime plan is off | Playtest | **v0.3b** |
| 2 | Last week’s make target sticks when you only change resin refill or weekly OT | Playtest | **v0.3b** |
| 3 | Make target only increases; current-week schedule stack does not look tappable | Playtest | **v0.3b** |
| 4 | Floor choice menu stays open after week ends or after tapping empty floor | Playtest | **v0.3b** |
| 5 | After week 3 review, continue button label is wrong (should say Next week until month end) | Playtest | **v0.3b** |
| 6 | Build-ahead banking is hard to read on the next week’s ghost stack | Playtest | **v0.3c** |
| 7 | Worker dots overlap Mold / Pack station labels | Playtest | **v0.3c** |
| 8 | Abbreviated labels (OT, WH, Make capacity) instead of plain English | Playtest | **v0.3c** |
| 9 | Nested borders on floor choice menus | Playtest | **v0.3c** |
| 10 | Rework vs scrap is a bias control, not visible routing to rework loop and scrap bin | Playtest | **v0.4c** (full visible routing; day choice may remain until then) |

## Parked ledger follow-ups → v0.6a

| What | Detail | Fix in |
|---|---|---|
| Per-kit fixed overhead rounding | `src/sim/costing.ts` rounds per-kit fixed overhead to a whole cent before costing. When fixed overhead per kit is fractional, profit can shift by up to about 2 cents. | **v0.6a** |
| Payroll and variable overhead rounding tests | Payroll and variable overhead rounding routing tests do not yet assert amounts (only presence/sign in some paths). Tighten when revisiting rounding. | **v0.6a** |