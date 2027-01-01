# Calendar and month rollover

Simulation time for The Shop Floor. Kiln reads display month from these fields; this doc is the data contract.

## Clock (`SimState.clock`)

| Field | Type | Meaning |
|-------|------|---------|
| `monthIndex` | `number` | 0-based calendar month in the current run. Month 1 play = `0`. |
| `weekIndex` | `number` | 0-based week inside the month (`0` … `weeksPerMonth - 1`). |
| `dayIndex` | `number` | 0-based day inside the week. |
| `dayNumber` | `number` | 1-based days since run start (never resets on rollover). |

Fiscal year is **derived**, not stored:

```text
fiscalYearIndex(monthIndex) = floor(monthIndex / 12)   // 0-based FY
fiscalYearNumber(monthIndex) = fiscalYearIndex + 1    // display
displayMonthNumber(monthIndex) = monthIndex + 1
```

## Endless months

Calendar months roll **forever**. There is **no** stop after month 4, month 12, or any fixed count. A run ends only through roadmap endings (not implemented in the month-rollover slice):

| Ending | Roadmap | When evaluated (future) |
|--------|---------|-------------------------|
| Insolvency | v0.9d unsavable plant | **`evaluateRunEndAtMonthClose`** after each month-end close |
| Sell / prestige | v0.9c exit gate | **`evaluateRunEndAtFiscalYearClose`** after FY close when player holds Year/Company zoom and the year qualifies |

## `runEnd` (`SimState.runEnd`)

```typescript
type RunEnd = 'insolvent' | 'sold' | 'prestige' | null;
```

- **`null`** — run continues (only value set in this slice).
- Non-null blocks `advanceDay` and `continueToNextMonth`; UI will show dignified endings later.
- Resolved in `resolveRunEndAfterClose` at the end of `closeMonth` (insolvency hook every month; exit hook on fiscal year-end months only).

## Month loop

1. Four weeks per month (`industry.calendar.weeksPerMonth`).
2. Last day of week 4: `closeMonth` runs (GAAP period close in `docs/ACCOUNTING_RULES.md`), then `runEnd` hooks (no-op until v0.9).
3. `monthClose` holds the locked P&L / cash-flow snapshot for review. The calendar does **not** end the run.
4. Player continues with `continueToNextMonth` (UI: **Next month**) when `runEnd === null`. That appends history, clears `monthClose`, bumps `monthIndex`, rebuilds demand schedule, resets period `actuals` and `weekResults`, updates `opening` from balance sheet, and calls `startWeek`.

`advanceDay` is a no-op while `monthClose !== null` (month summary showing) or `runEnd !== null`.

Legacy `finished` stays `false` for active runs.

## Demand schedule (`src/data/monthDemand.ts`)

| Input | Output |
|-------|--------|
| `seed`, `monthIndex`, `industry.monthScheduleKits` (week template) | `readonly number[4]` weekly kit demand for that month |

Rules:

- `monthIndex === 0` returns `industry.monthScheduleKits` unchanged (golden month 21).
- Later months: gentle ramp over `RAMP_MONTHS`, then plateau multiplier; per-week jitter is deterministic from `seed` and `monthIndex`.

## Carryover on `continueToNextMonth`

**Keeps:** cash, receivables, payables, accruals, inventory (physical + ledger), crew assignment and morale, `zoomProgress` (habits, shift lead, hire month/day for tenure), machine wear, backlog, packaging/second-kit/quality responses, pending `inbound` deliveries, overtime commits spanning weeks.

**Resets per period:** `actuals`, `weekResults`, `monthClose`, week counters; new `schedule` from demand table; `opening` snapshot from closing BS.

## Closed month history (`SimState.monthPnlHistory`)

```typescript
interface ClosedMonthRecord {
  readonly monthIndex: number;
  readonly fiscalYearIndex: number;
  readonly totalShippedKits: number;
  readonly totalDueKits: number;
  readonly close: MonthClose;
}
```

At most **13** records (rolling). Older entries drop off. Saves persist the list.

## Storage hygiene at month close

Aligned with **EX-006** in `docs/ACCOUNTING_RULES.md`:

| Artifact | Retention |
|----------|-----------|
| Ledger journal **detail** | Current closed month + **12** prior closed months (13 months rolling). Older detail compresses to one summarized opening journal; balances unchanged. Current **fiscal year** always fits inside this window. |
| `log` (decision events) | Current and prior calendar month, plus at least **200** most recent events. |
| `decisionLogSummaries` | Up to **24** months of rolled-up counts from trimmed log months. |
| AR/AP invoices | Open items only; `remainingCents === 0` rows prune after close. |

Month-close **cash flow** on `monthClose` uses only journals posted in the closed month (`day` from that month's first day through the close day). Snapshots are taken **before** compaction, so review UI stays consistent after later compactions.

## Saves

- Format version **2** adds `monthPnlHistory`.
- Version **1** saves load with `monthPnlHistory: []` and `finished: false` so a completed first month can roll into month 2 with no data loss.

## Kiln hooks (`MonthEndPhysicalView`)

| Field | Meaning |
|-------|---------|
| `monthNumber` | `monthIndex + 1` |
| `fiscalYearNumber` | derived FY label |
| `monthScheduleMet` | physical schedule gate |
| (existing fields) | weeks, shipped, backlog, scrap, crew, resin |

DOM: `month-end-panel` with `data-month-number` and `data-fiscal-year` on the root when rendered.

## Fiscal year-end (every 12 closed months)

Same posting path as month-end: variances to COGS, nominals to retained earnings. After close when `(monthIndex + 1) % 12 === 0`, income-statement accounts must net to zero (trial balance on nominals).