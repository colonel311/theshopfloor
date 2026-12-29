# Known bugs and deferred fixes

Playtest and review items not yet fixed. Each entry names what you see, where it was found, and which **roadmap slice** owns the fix. When a slice ships, remove its entries here.

See [ROADMAP.md](../ROADMAP.md) for slice order and gates.

## Parked ledger follow-ups → v0.6a

| What | Detail | Fix in |
|---|---|---|
| Per-kit fixed overhead rounding | `src/sim/costing.ts` rounds per-kit fixed overhead to a whole cent before costing. When fixed overhead per kit is fractional, profit can shift by up to about 2 cents. | **v0.6a** |
| Payroll and variable overhead rounding tests | Payroll and variable overhead rounding routing tests do not yet assert amounts (only presence/sign in some paths). Tighten when revisiting rounding. | **v0.6a** |