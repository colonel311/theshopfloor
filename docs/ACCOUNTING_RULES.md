# Accounting posting rules

Single source of truth for how events post to the general ledger. **US GAAP is the baseline** for what “correct” means; gameplay may deliberately depart only under [Exceptions to GAAP (for gameplay)](#exceptions-to-gaap-for-gameplay).

Sourced from [DECISIONS.md](./DECISIONS.md) (LOCKED entries), [ROADMAP.md](../ROADMAP.md) hidden-engine requirements, and the implementation under `src/sim/`. If code and this doc disagree, fix the code or update this doc in the **same PR** as any posting change.

**PR rule:** Any PR that changes a posting rule must update this file in the same PR. If the change **departs from GAAP** (see [GAAP check](#gaap-check)), add or amend an entry under **Exceptions to GAAP (for gameplay)** with Patrick’s decision. Unresolved misalignments stay under **Possible GAAP gaps for Patrick to decide** until promoted to an exception or fixed.

Related: [DECISIONS.md](./DECISIONS.md) · [ROADMAP.md](../ROADMAP.md) (hidden engine)

---

## Definitions

| Term | Meaning in this game |
|------|----------------------|
| **Debit / credit** | Double-entry sides. Every journal balances in **ledger units** and in **whole cents**. Asset and expense accounts increase with debits; liability, equity, revenue, and applied/absorbed overhead pool accounts are credit-normal (`src/sim/ledger.ts` `CREDIT_NORMAL`). |
| **Absorption / applied** | Moving standard labor, variable overhead, and fixed overhead from clearing accounts (`laborApplied`, `variableOhApplied`, `fixedOhAbsorbed`) into inventory at **exact standard × quantity**. |
| **Incurred (actual)** | What really happened this period: payroll accrual, cash paid for VOH/FOH, material at purchase price, etc. Differences from standard sit in **variance** accounts until month-end close. |
| **Variance** | P&L line for unfavorable/favorable difference between actual and standard for a cost element. Month-end: variances close to COGS (`src/sim/engine.ts` `closeVariancesToCogs`). |
| **COGS at standard** | Cost of kits **sold** at the standard cost card only. Shipments debit COGS and credit finished inventory at standard; variance lines explain the rest (`src/sim/engine.ts` `shipDay`, `tests/accounting.test.ts`). |

---

## Money and ledger units

Implementation: `src/sim/money.ts`, `src/sim/ledger.ts`.

- **Cents:** integer USD cents (display money).
- **Units:** `1 unit = 1/100 cent` (`UNITS_PER_CENT = 100`). Four decimal places in dollars are carried in units; UI and P&L use `unitsToCents()` which **rounds to the nearest whole cent** (two decimal dollars).
- **Conversion:** `centsToUnits(cents) = cents × 100`; `unitsToCents(units) = round(units / 100)`.
- **Standard formulas:**
  - Material units: `round(grams × priceCentsPerKg × 100 / 1000)` (`materialUnits`).
  - Labor units: `round(minutes × rateCentsPerHour × 100 / 60)` (`laborUnits`).
  - Fixed OH per kit: `round(monthlyFixedOhCents / monthlyNormalCapacityKits)` then `roundUnitsFromCents` (`standardCostCard` in `src/sim/costing.ts`).

Every journal is checked for unit balance and **cent balance** before posting (`post` → `assertBalanced`, `assertCentBalanced` in `src/sim/ledger.ts`).

---

## Chart of accounts

Authoritative list: `ACCOUNT_IDS` in `src/sim/ledger.ts`.

| Category | Accounts |
|----------|----------|
| Assets | `cash`, `receivables`, `rawInventory`, `wipInventory`, `finishedInventory`, `returnedGoodsInventory` |
| Liabilities | `payables`, `accruedPayroll` |
| Equity | `equity`, `retainedEarnings` |
| Revenue & COGS | `revenue`, `salesReturns`, `cogs` |
| Variances | `materialPriceVariance`, `materialUsageVariance`, `laborRateVariance`, `laborEfficiencyVariance`, `variableOhSpendingVariance`, `variableOhEfficiencyVariance`, `fixedOhSpendingVariance`, `fixedOhVolumeVariance`, `outsourcePackVariance` |
| Overhead pools | `fixedOhControl`, `fixedOhAbsorbed`, `laborApplied`, `variableOhApplied` |
| Operating expense | `rentExpense`, `otherOperatingExpense`, `severanceExpense`, `qualityScrapLoss` |

Opening WIP is not modeled (`createSim` throws if `starting.wipKits !== 0`).

---

## Standard cost card

`standardCostCard(industry, kitId)` in `src/sim/costing.ts`.

Per kit, from BOM and routing data:

| Element | Source |
|---------|--------|
| Material | `materialUnits(resinGrams, standardPriceCentsPerKg)` |
| Labor | Sum of routing labor minutes × `laborRateCentsPerHour` |
| Variable OH | Same minutes × `variableOhCentsPerLaborHour` |
| Fixed OH absorbed | Monthly budget ÷ `monthlyNormalCapacityKits` |
| Total | Sum of the four unit amounts |

Inventory (raw, WIP material layer, finished, returned goods) is carried at **standard** totals unless a specific event posts a variance.

**Later: GAAP inventory valuation** ([ROADMAP.md](../ROADMAP.md) — prorate variances to ending inventory when Patrick prioritizes GAAP-close books): inventory is carried at **standard**; purchase price differences hit `materialPriceVariance`. **Patrick LOCKED 2026-12-31:** conversion **cent plugs** never touch inventory or applied/absorbed lines (`docs/DECISIONS.md`). Separately, `causeId` **`round`** journals **do** true-up `rawInventory` (`engine.ts` `trueUpRawInventory`, ~1397–1414) and WIP material (`produceDay` ~633–636, ~689–692) to standard grams/kits, offsetting material price or usage variance — not conversion plugs.

---

## Opening balances

`createSim` → day 0 journal `"Opening balances"` (`src/sim/engine.ts`):

- Debit `cash`, `rawInventory` (grams at standard), `finishedInventory` (kits × card total).
- Credit `equity` for the sum of opening debits.

**Rule:** `equity` appears only in this journal for the life of the month (`tests/rounding-residual.test.ts`).

---

## Material

### Purchase / receipt

On delivery (`receiveDeliveries`, `src/sim/engine.ts`):

1. **Resin receipt:** Debit `rawInventory` at **standard** for grams received; debit/credit `materialPriceVariance` for `(actualPayableUnits − standardTxnUnits)`; credit `payables` at **actual** purchase amount.
2. **Raw inventory receipt rounding:** `trueUpRawInventory` adjusts `rawInventory` vs physical grams; offset `materialPriceVariance` (`memo` `"Raw inventory receipt rounding"`, `causeId` `round`).

Purchase price: `purchasePriceCentsPerKg` if set, else standard (`purchasePriceCentsPerKg` in `src/sim/costing.ts`).

### Issue to WIP

**Issue resin:** Debit `wipInventory`, credit `rawInventory` at **standard** price for issued grams (`produceDay`).

**Raw inventory issue rounding:** True-up `rawInventory` after issue; offset `materialUsageVariance`.

### Scrap (floor)

**Scrap resin:** Debit `materialUsageVariance`, credit `wipInventory` at standard material for scrapped kits' grams.

### WIP material alignment

After mold and after pack, WIP material units must equal `Σ (wip kits × card.materialUnits)` (`wipInventoryUnitsForKits`). Shortfalls post **WIP material rounding** / **WIP material after pack**: debit/credit `wipInventory` vs `materialUsageVariance`.

---

## Labor

### Incurred (daily)

**Labor incurred:** Debit `laborEfficiencyVariance`, credit `accruedPayroll` for payroll units (regular, OT, idle, changeover rates from `produceDay` and `laborUnits`).

Rework labor uses the same pattern in `qualityReturns.ts` (**Rework labor incurred**).

### Applied (at pack / conversion)

See **Apply conversion** below; labor clears through `laborApplied`.

### Payroll payment (weekly)

**Pay payroll:** Debit `accruedPayroll` for accrued units; credit `cash` at `unitsToCents(accrued)`; any cent drift debits/credits `laborEfficiencyVariance` (`payPayroll`).

### Month-end labor variances

After **Clear labor applied** (see Close):

**Recognize labor rate variance:** Moves overtime premium (etc.) from efficiency to rate:

- `laborRate = laborEfficiencyVariance balance − laborAtStandardRateUnits` (actuals tracked in `accumulateStandardLabor`, excluding rework minutes).

Debit `laborRateVariance`, credit `laborEfficiencyVariance` for that amount (`postCloseAdjustments`).

**Labor efficiency (displayed)** = actual labor at standard rates implied by minutes worked minus labor absorbed at standard on good kits, plus rounding plugs (see tests).

---

## Variable overhead (VOH)

### Incurred (daily)

**Variable overhead incurred:** Debit `variableOhSpendingVariance` for full VOH units; credit `cash` at rounded cents; second leg on `variableOhSpendingVariance` for `(cashUnits − vohUnits)` cent preservation (`produceDay`).

### Applied

Credited in **Apply conversion** to `variableOhApplied`.

### Month-end

1. **Clear variable overhead applied** — mirror of labor clear.
2. **Split variable overhead variances:** Debit `variableOhEfficiencyVariance`, credit `variableOhSpendingVariance` for `(vohSpendingVariance balance − vohStandardOnActualUnits)`.

Displayed **VOH spending** = cash spent vs standard on actual hours; **VOH efficiency** = standard on actual hours minus VOH absorbed at standard on good kits (`postCloseAdjustments`).

---

## Fixed overhead (FOH)

### Incurred (weekly)

**Pay fixed overhead:** Debit `fixedOhControl`, credit `cash` for weekly slice of `(monthlyFixedOh − monthlyPreventiveOh)` plus preventive maintenance when not deferred (`payFixedOverhead`).

### Absorbed

Credited in **Apply conversion** to `fixedOhAbsorbed` at standard FOH per kit.

### Month-end — Close fixed overhead

Clears control and absorbed pools; recognizes:

- **Spending variance:** `actualFohControl − budgetUnits`
- **Volume variance:** `budgetUnits − fixedOhAbsorbed` (at standard absorbed)

Uses `centPreservingLegs`; rounding plug may post only to `fixedOhControl` (`buildClearAppliedLines` / `appendIncurredCentPlug`).

---

## Apply conversion

When kits are packed (`postApplyConversion` + `buildConversionJournalLines`):

**Identity (Patrick LOCKED 2026-12-31):** For each pack quantity, **applied/absorbed credits = card × qty** in units. WIP conversion debit = sum of labor + VOH + FOH applied. Material was already in WIP via issue/rounding.

Base lines (`conversionPosting.ts` `simpleConversionLines`):

| Dr | Cr |
|----|-----|
| `wipInventory` | `laborApplied` (packed labor units) |
| | `variableOhApplied` (packed VOH units) |
| | `fixedOhAbsorbed` (packed FOH units) |

If `journalCentDrift ≠ 0`:

1. Prefer **batch split** into smaller quantities that cent-balance without a plug (`postApplyConversion` chunking).
2. Else post a **rounding plug** only to the **incurred** account for the selected driver (`pickIncurredDriver`), never changing applied line units (`buildConversionJournalLines`).

Driver map (`CONVERSION_DRIVERS`):

| Applied account | Incurred (plug) account |
|-----------------|-------------------------|
| `laborApplied` | `laborEfficiencyVariance` |
| `variableOhApplied` | `variableOhSpendingVariance` |
| `fixedOhAbsorbed` | `fixedOhControl` |

**Complete FG:** Debit `finishedInventory`, credit `wipInventory` at `card.totalUnits × qty` (`produceDay`).

---

## Scrap and rework (floor)

| Event | Posting | Source |
|-------|---------|--------|
| Floor scrap (resin) | `materialUsageVariance` / `wipInventory` | `produceDay` |
| Customer return received | `salesReturns`, `receivables`, `returnedGoodsInventory`, `cogs` at sell price and standard | `qualityReturns.ts` |
| Scrap returned kits | `qualityScrapLoss` / `returnedGoodsInventory` at standard | `qualityReturns.ts` |
| Rework labor | `laborEfficiencyVariance` / `accruedPayroll` | `qualityReturns.ts` |
| Rework to FG | `finishedInventory` / `returnedGoodsInventory` at standard | `qualityReturns.ts` |

Rework kits re-enter finished goods **without** a second Apply conversion (`expect(month.actuals.reworkKits).toBe(10)` in `tests/accounting.test.ts` ~297; captain “six rework” — test comment only at ~244, not asserted).

---

## Sales and COGS at standard

**Ship and sell** (`shipDay`):

- Debit `receivables`, credit `revenue` at sell price.
- Debit `cogs`, credit `finishedInventory` at **standard** total for shipped kits using `centPreservingLegs` so ledger cents match sum of standard.

**Rule:** `pnl.cogsStandardCents === unitsToCents(card.totalUnits × shippedKits)` after close (`tests/accounting.test.ts`).

**Collect receivables:** Debit `cash`, credit `receivables`.

### Outsourced retail packaging fee (EX-002)

When the player chooses **outsource-pack**, each good kit packed triggers `postOutsourcePackFee` (`src/sim/events.ts`). LOCKED: `docs/DECISIONS.md` (2027-01-01).

| Debit | Credit |
| --- | --- |
| `outsourcePackVariance` | `payables` |

- Amount: `kits × outsourcePackFeeCentsPerKit` (see `src/data/events.ts`), whole cents; payable due date follows supplier terms like material AP.
- **Inventory:** fees are **not** capitalized into WIP or finished goods (pure standard carrying value — **EX-002**).
- **P&L (pre close-to-COGS snapshot):** `outsourcePackVariance` is a conversion variance (`VarianceId: outsourcePack` in `src/sim/statements.ts`); gross margin absorbs the fee; **not** `otherOperatingExpense`.
- **Month-end:** `closeVariancesToCogs` nets `outsourcePackVariance` with the other variance accounts into `cogs`.
- **Presentation:** operating profit for the same physical month is unchanged versus old OpEx treatment; gross margin is lower by the fee instead of operating expense higher.

---

## System habits, shift lead, zoom-in (v0.6)

Week-start investments and mid-week zoom-in price cash on the ledger; floor/weekly UI never shows dollar amounts.

| Event | Debit | Credit | Sim side effects |
| --- | --- | --- | --- |
| System habit (`investSystemHabit`) | `otherOperatingExpense` + abnormal idle (below) | `cash` / `accruedPayroll` | `crew.morale` down |
| Shift lead hire | Same | Same | Abnormal idle for crew-hours |
| Zoom in to floor (`zoomInToFloor`) | `severanceExpense` via `zoomInSeveranceCents`; abnormal idle | `cash` / `accruedPayroll` | Removes shift lead; morale −6; idle +45 min |

**Abnormal idle (habit, hire, zoom-in):** `postAbnormalIdleLaborMinutes` — Dr `laborEfficiencyVariance`, Cr `accruedPayroll` at standard labor rate for minutes with no output. Counts in `actuals.laborMinutesIdle`. Sweeps to COGS at month-end with other LE variance; never equity or inventory.

Cash OpEx is `0` when habit `cashCents` is `0`. Zoom-in severance uses `zoomInSeveranceCents(state)` (weeks = min(26, 2 + tenure months) × `shiftLeadWeeklyPayCents`). Never debit equity or inventory for these charges.

---

## Month-end close

Calendar and carryover between months: [docs/CALENDAR.md](CALENDAR.md). Each close locks a P&L snapshot; the balance sheet and ledger journals carry forward. Runs continue past month 1.

Order in `closeMonth` (`src/sim/engine.ts`):

1. **Pay rent** — `rentExpense` / `cash`.
2. **`postCloseAdjustments`**
   - Clear labor applied → `laborEfficiencyVariance`
   - Clear variable overhead applied → `variableOhSpendingVariance`
   - Recognize labor rate variance
   - Split VOH spending vs efficiency
   - Close fixed overhead (spending, volume, clear control)
3. **`pnlFromLedger`** — manufacturing P&L while variances are still open (`src/sim/statements.ts`).
4. **`closeVariancesToCogs`** — net all nine variance accounts into `cogs` (includes `outsourcePackVariance`).
5. **`closeNominalToRetained`** — single journal closing revenue, sales returns, COGS, quality scrap loss, rent, other opex into `retainedEarnings`.

**Rule:** Each month-end posts **one** journal to `retainedEarnings`: `"Close profit to retained earnings"`. The **period** increase in signed retained earnings cents must equal that month's `operatingProfitCents` (delta vs. RE immediately before the close journal — not cumulative RE on multi-month runs). See `closeMonth` in `src/sim/engine.ts`.

**Save compaction (EX-006):** After each month close, full journal lines are kept for the **current calendar month** (the month just closed) and the **twelve prior closed months** (thirteen months of detail total). Detail older than that retention window is replaced by one balanced **Opening balances (summarized ledger)** entry per compaction pass; trial balance and every account balance are unchanged. The **current fiscal year** always remains fully represented in that rolling window (thirteen months span is wider than one fiscal year). Trimmed decision-log months roll into `decisionLogSummaries` (cap **24** months). Settled AR/AP invoices drop from saves. No amounts are altered and equity is not plugged.

---

## Rounding residuals (Patrick, 2026-12-31)

LOCKED text: `docs/DECISIONS.md` (replaces Dec 27 variance-on-conversion rule).

Summary:

- **Absorption stays** `standard × qty` on applied/absorbed lines.
- **Leftover whole cent(s)** from unit/cent rounding post only to the **incurred** account of the causing driver (see `ROUNDING_RESIDUAL_ACCOUNTS` in `src/sim/ledger.ts`).
- **Never** post **any rounding residual** (Apply conversion plugs, month-end **Clear** applied cross-foot plugs, **Pay payroll** cent drift, **Variable overhead incurred** cent drift) to **equity**, **retained earnings**, **inventory**, or **applied/absorbed overhead** (`docs/DECISIONS.md` lines 13–23). Distinct from `causeId` **`round`** material true-ups on raw/WIP.
- Rounding residuals reach **P&L in the period** via incurred variance accounts only — not absorption or inventory valuation adjustments.

Allowed plug accounts:

```152:158:src/sim/ledger.ts
export const ROUNDING_RESIDUAL_ACCOUNTS: readonly AccountId[] = [
  "materialPriceVariance",
  "materialUsageVariance",
  "laborEfficiencyVariance",
  "variableOhSpendingVariance",
  "fixedOhControl",
];
```

**Month-end cross-foot:** When summed journal cents on applied drivers differ from `unitsToCents(card × qty)`, **Clear labor applied** / **Clear variable overhead applied** post the difference to the matching incurred account (`buildClearAppliedLines` in `src/sim/engine.ts`).

**Payroll and VOH cash:** cent drift on **Pay payroll** → `laborEfficiencyVariance`; on **Variable overhead incurred** → `variableOhSpendingVariance`.

**Tests enforcing this:**

| Check | File |
|-------|------|
| Fuzz + golden residual routing | `tests/rounding-residual.test.ts` (`assertEveryJournalResidualRules`, `assertClearAndFohCloseLines`, `assertPayrollAndVohRounding`, `assertRetainedEarningsCloseOnly`) |
| 1667 conversion plug sign/magnitude | `tests/conversion-residual-sign.test.ts` |
| Apply conversion structure | `tests/accounting.test.ts` |

---

## GAAP check

**Baseline:** Posting rules are judged against **US GAAP** unless listed under [Exceptions to GAAP (for gameplay)](#exceptions-to-gaap-for-gameplay). This section maps game rules to common manufacturing-inventory guidance, mainly **ASC 330** (*Inventory*) and related topics. It does **not** change engine behavior.

**How to read alignment labels**

| Label | Meaning |
|-------|---------|
| **Aligned** | Game treatment is consistent with typical GAAP application of the cited guidance, given simplifying assumptions. |
| **Partial** | Directionally similar but simplified, incomplete, or presentation-only. |
| **Gap** | Documented under [Possible GAAP gaps](#possible-gaap-gaps-for-patrick-to-decide) until Patrick promotes a **permanent** exception or approves a fix. |
| **ACCEPTED DEVIATION** | Patrick-approved exception; see exceptions table. |

### Double-entry and measurement precision

| Game rule | GAAP alignment | Citation / note |
|-----------|----------------|-----------------|
| Debits = credits; statements derived from ledger | **Aligned** | Conceptual framework — complete, unbiased, timely financial statements from underlying records (FASB Concepts Statement 8, Ch. 3). |
| Internal units with cent rounding at display | **Partial** | GAAP uses functional currency at appropriate precision; sub-cent carry is an implementation detail if period totals are materially consistent (ASC 830 not engaged — single currency). |

### Standard cost and inventory valuation (ASC 330)

| Game rule | GAAP alignment | Citation / note |
|-----------|----------------|-----------------|
| Standard cost card per kit (material, labor, VOH, FOH rate) | **Aligned** | **ASC 330-10-30-12** (~327–394): inventory may be stated at **standard cost** if it **reasonably approximates actual cost**; variances analyzed and **allocated so ending inventory and cost of sales approximate actual** under the entity’s policy. |
| Raw / WIP / FG carried at standard; price paid ≠ standard hits `materialPriceVariance` | **ACCEPTED DEVIATION** | **ASC 330-10-30-12**: purchase and usage variances capitalized to inventory when significant — game holds **pure standard** plus `round` true-ups, then **closes all variances (incl. PPV) to COGS** — **EX-002**. |
| Variances (material, labor, OH) computed; month-end **all** closed to COGS | **ACCEPTED DEVIATION** | **ASC 330-10-30-12**: normal variances on ending inventory should be capitalized when significant. Game always closes to COGS — **EX-002**. |
| Fixed OH absorbed at predetermined rate on **normal capacity** (`monthlyNormalCapacityKits`) | **Aligned** | **ASC 330-10-30-3** to **330-10-30-4**: fixed production overhead allocated using **normal capacity** of production facilities. |
| FOH volume variance at close (`budget − absorbed`) | **Aligned** | **ASC 330-10-30-3** to **330-10-30-7**: capacity-related under/over absorption flows through spending and **volume** variances; amounts not allocated at normal capacity are recognized in period. |
| Single standard cost layer (no LIFO/FIFO layers) | **Partial** | **ASC 330-10-30-1**: inventory at cost; cost-flow assumptions (FIFO, etc.) begin at **ASC 330-10-30-9** — game uses one standard layer for teaching. |

### Material purchase, usage, and scrap

| Game rule | GAAP alignment | Citation / note |
|-----------|----------------|-----------------|
| Receipt: inventory at standard; payable at actual; price variance for difference | **Partial** | **ASC 330-10-30-12**: purchase price variances analyzed under standard cost; capitalization to remaining inventory when significant — game uses variance accounts and month-end close to COGS. |
| Floor scrap: `materialUsageVariance` / WIP at standard material | **ACCEPTED DEVIATION** | **ASC 330-10-30-7**: **abnormal** spoilage expensed in period; normal spoilage may remain in inventory cost. Game routes floor scrap through usage variance — **EX-003** (`engine.ts` ~606–610). |

### Labor and overhead

| Game rule | GAAP alignment | Citation / note |
|-----------|----------------|-----------------|
| Labor at actual to accrued payroll; standard applied at conversion | **Aligned** | Standard costing template: actual payroll vs standard hours × rate → rate and efficiency variances (**ASC 330-10-30-12**). |
| Overtime premium → labor rate variance at month-end | **Aligned** | Rate variance captures pay above standard rate. |
| Idle / changeover labor in payroll → labor efficiency variance → close to COGS | **Partial** | **ASC 330-10-30-7**: unallocated fixed OH and **abnormal** idle capacity expensed in period; idle labor in LE still reaches period COGS via variance close — **presentation** differs from labeling idle as period OH only. |
| VOH on actual labor hours; spending vs efficiency split at close | **Aligned** | Variable overhead variances analogous to labor efficiency/spending in standard systems (**ASC 330-10-30-12**). |

### Apply conversion and absorption

| Game rule | GAAP alignment | Citation / note |
|-----------|----------------|-----------------|
| At pack: debit WIP (conversion), credit labor applied, VOH applied, FOH absorbed at **standard × qty** | **Aligned** | Standard absorption of conversion costs into inventory (**ASC 330-10-30-12**); fixed OH at normal capacity rate (**330-10-30-3** to **330-10-30-4**). |
| Complete FG: move standard total to finished goods | **Aligned** | Transfers at standard in a standard-cost system. |

### Sales, COGS, and returns (ASC 606)

| Game rule | GAAP alignment | Citation / note |
|-----------|----------------|-----------------|
| Ship: revenue at sell price; COGS and FG at standard; variances already in P&L/close | **Aligned** | Revenue on transfer of control (**ASC 606-10-25-30** et seq.); COGS at standard with variances closed — common manufacturing presentation. |
| COGS at standard **pure** on shipment (`centPreservingLegs`) | **Aligned** | Separates standard COGS from variance lines — consistent with standard-cost income statement presentation. |
| Outsource retail pack fee → `outsourcePackVariance`, close to COGS | **Partial** | Third-party conversion may be inventory cost or period expense under **ASC 330-10-30-1** depending on facts; game treats fee as **period conversion variance** not inventorialized — consistent with **EX-002** (pure standard inventory). LOCKED 2027-01-01. |
| Customer return: `salesReturns`, AR reduction, `returnedGoodsInventory` at standard, COGS credit | **ACCEPTED DEVIATION** | Right of return: **ASC 606-10-55-22** to **55-29**; refund liability **606-10-32-10**; returns asset **606-10-55-27**. Game posts on arrival, not at sale — **EX-005**. |
| Scrap returned kits: `qualityScrapLoss` vs returned goods inventory | **Partial** | Distinction between **revenue deduction** vs **inventory impairment** / scrap expense; game uses `qualityScrapLoss` — reasonable teaching simplification. |

### Month-end close

| Game rule | GAAP alignment | Citation / note |
|-----------|----------------|-----------------|
| Close variances to COGS | **ACCEPTED DEVIATION** | **ASC 330-10-30-12** — capitalization to ending inventory when significant; game closes all variances to COGS — **EX-002**. |
| Single close to retained earnings | **Aligned** | Nominal accounts closed to equity in period-end close (conceptual framework / standard bookkeeping). |

### Rounding residuals (Patrick Dec 31, 2026)

| Game rule | GAAP alignment | Citation / note |
|-----------|----------------|-----------------|
| Conversion **cent plugs** to variance / period expense; not to inventory or applied lines | **ACCEPTED DEVIATION** | **ASC 330-10-30-12**: at full precision, sub-cent drift might be allocated to inventory; at whole-cent materiality, expensing is a **deliberate simplification** — see **EX-001** (not a material GAAP breach). |

### Exceptions to GAAP (for gameplay)

Patrick-approved departures from GAAP. Gaps in analysis are **not** exceptions until listed here.

| ID | Date decided | Decided by | What GAAP expects | What the game does instead | Why (gameplay) | Planned fix |
|----|--------------|------------|-------------------|----------------------------|----------------|-------------|
| **EX-001** | 2026-12-31 | Patrick | **ASC 330-10-30-12**: variances allocated so inventory and COGS approximate actual; **immaterial** differences may be expensed rather than inventorialized. Applied overhead at standard reconciles to units capitalized. | **Rounding residuals** (conversion/clear/payroll cent plugs) post only to `ROUNDING_RESIDUAL_ACCOUNTS`; absorption stays **standard × qty**; leftover **whole cents** hit period variance, not equity, RE, inventory, or applied/absorbed lines. (Separate `round` true-ups adjust raw/WIP **material** to standard — see standard cost section.) | Keep absorption identity **card × qty** for teaching and test determinism; whole-cent plugs are **immaterial** vs inventory balances. | **Planned fix:** [ROADMAP.md](../ROADMAP.md) **Later: GAAP inventory valuation** — optional proration of rounding to inventory if Patrick wants stricter GAAP presentation. |
| **EX-002** | 2027-01-01 | Patrick | **ASC 330-10-30-12**: **significant** variances on ending inventory and purchase price variances should be **capitalized** so inventory and COGS approximate actual. | Inventory at **pure standard** (plus `round` material true-ups); **all** variances including **PPV** close to **COGS** at month-end (`closeVariancesToCogs`). | Teaching simplification; clean rollforward and one variance close line on month review. | **Planned fix:** [ROADMAP.md](../ROADMAP.md) **Later: GAAP inventory valuation** (same pass as EX-001). |
| **EX-003** | 2027-01-01 | Patrick | **ASC 330-10-30-7**: distinguish **normal** vs **abnormal** spoilage; abnormal charged to period expense. | Floor scrap debits `materialUsageVariance`, credits WIP at standard material (`engine.ts` ~606–610). | Single **material usage** variance on month review, not separate spoilage buckets. | **Planned fix:** same **Later: GAAP inventory valuation** pass as EX-002. |
| **EX-004** | 2027-01-01 | Patrick | **ASC 330-10-30-12**: rework costs often **capitalized** to inventory at actual or standard rework rates. | Rework labor debits `laborEfficiencyVariance`; finished goods at **full standard card** without second Apply conversion (`qualityReturns.ts` ~257–265). | Gameplay speed; tests lock behavior. | **Accepted for now** (`permanent` until a rework costing milestone). |
| **EX-005** | 2027-01-01 | Patrick | **ASC 606-10-55-22** to **55-29** (right of return); refund liability **606-10-32-10**; returns asset **606-10-55-27** — constrain revenue and accrue return asset **at sale** when return is expected. | Full revenue at ship; **Customer sales return** when goods arrive (`qualityReturns.ts`). | Hidden ledger until management zoom; plain entries first. | **Revisit with management zoom** (expected-returns mechanics). |
| **EX-006** | 2027-01-01 | Patrick | Auditors expect a complete journal history. | After each month close, keep journal **detail** for the current month plus twelve prior closed months; detail older than that retention window compresses to one balanced **Opening balances (summarized ledger)** entry. Current fiscal year stays fully covered by the thirteen-month window. Event log trims to current + prior month (min 200 recent events); trimmed months append to `decisionLogSummaries` (max **24** months). Settled AR/AP drop from saves. **No** amount or balance changes; **no** extra equity posting. | Long runs must fit browser storage. | **Permanent** game-storage simplification; audit trail beyond retention is summarized, not line-level. |

### Possible GAAP gaps for Patrick to decide

Each row is **not** an approved exception. Promote to **Exceptions** after Patrick records a decision, or close the gap with a code fix.

*(None pending.)*

---

## Worked examples (from passing tests on `main`)

Amounts are **whole cents** unless noted. Each figure lists a **`expect(...)`** line or is marked **(test comment, not asserted)**. Journal shapes follow engine memos.

### A. Golden month seed 21, schedule-true

Source: `tests/accounting.test.ts` lines 76–103.

| Metric | Value | Assertion |
|--------|------:|-----------|
| Kits shipped | 1,800 | `expect(month.actuals.shippedKits).toBe(1800)` ~83 |
| Good kits (packed) | 1,801 | `expect(month.actuals.goodKits).toBe(1801)` ~84 |
| Scrap kits | 59 | `expect(month.actuals.scrapKits).toBe(59)` ~85 |
| Cash ending | $23,760.00 | `expect(month.cashCents).toBe(2_376_000)` ~86 |
| Operating profit | $32,682.40 | `expect(close.pnl.operatingProfitCents).toBe(3_268_240)` ~87 |
| Material usage variance | $47.20 | `expect(close.pnl.variances … materialUsage).toBe(4720)` ~90 |
| Labor efficiency variance | $2,396.00 | variance array ~93 |
| VOH efficiency variance | $958.40 | variance array ~94 |
| FOH volume variance | $796.00 | variance array ~96 |

COGS at standard: `expect(month.monthClose?.pnl.cogsStandardCents).toBe(unitsToCents(scaleUnits(card.totalUnits, shippedKits)))` ~111–113.

### B. 1,667¢/hr, 7 labor min, seed 21 — card × qty vs line cents

Source: `tests/accounting.test.ts` 122–158, `tests/conversion-residual-sign.test.ts` 25–56.

| Item | Value | Assertion |
|------|------:|-----------|
| Labor units per kit (card) | 19,448 | `expectAbsorbedEqualsCardQty` `laborUnits: 19_448` ~164 |
| Sum of labor applied line cents | 350,260¢ | `expect(appliedLaborLineCents).toBe(350_260)` ~133 |
| Cross-foot vs `unitsToCents(card×qty)` | +2¢ | `expect(appliedLaborLineCents - laborCardCents).toBe(2)` (`laborCardCents = 350_258`) ~135–136 |
| **LE before plug total** | **116,502¢** | `expect(variance(…, "laborEfficiency")).toBe(116_502 + laborPlugCents)` ~146 (`laborPlugCents = −4`) |
| **Displayed LE** | **116,498¢** | `expect(variance(…, "laborEfficiency")).toBe(116_498)` ~147 |
| VOH applied line sum | 168,089¢ | `expect(appliedVohLineCents).toBe(168_089)` ~134 |
| **VOH spending** | **−2¢** | `expect(variance(…, "variableOhSpending")).toBe(-2)` ~156 |
| **VOH efficiency** | **55,913¢** | `expect(variance(…, "variableOhEfficiency")).toBe(55_913)` ~158 |
| Labor applied units (1,801 kits) | 35,025,848 | `expectAbsorbedEqualsCardQty` `laborUnitsTotal` ~168 |
| Conversion plug total (month) | −2¢ | `expect(conversionPlugCents).toBe(-2)` `conversion-residual-sign.test.ts` ~56 |
| Two 1-kit packs | 2 | `expect(oneKitPacks).toBe(2)` ~53 |
| Clear + conversion plug −2¢ / −2¢ split | (test comment, not asserted) | Literals ~141–142; total plug −4¢ via ~146 |

**Apply conversion (one kit, 1667/7)** — `buildConversionJournalLines` (`conversionPosting.ts` ~41–53); one-kit units from card (19,448 + 9,333 + 40,000 = 68,781 WIP debit). **688¢**, **194¢**, **93¢**, **400¢** are **comment-derived** (`conversion-residual-sign.test.ts` ~37), not separate `expect` calls on line cents.

| Dr (units) | Cr (units) |
|------------|-------------|
| `wipInventory` **68,781** | `laborApplied` **19,448** (comment-derived **194¢**) |
| `laborEfficiencyVariance` plug leg 2: **100** units (**0¢**) — `centPreservingLegs(LE, +100, 0)` → **debit** (`ledger.ts` ~168–173) | `variableOhApplied` **9,333** (comment-derived **93¢**) |
| | `fixedOhAbsorbed` **40,000** (comment-derived **400¢**) |
| | `laborEfficiencyVariance` plug leg 1: **100** units (**−1¢**) — `centPreservingLegs(LE, −100, −1)` → **credit** |

Journal **cent-balances** after both plug legs. Signed P&L on labor efficiency **−1¢** per pack (`conversionPlugCents` **−2¢** for two packs, `expect` ~56).

### C. Overtime month — labor plug +4¢, LE 35,962¢

Source: `tests/accounting.test.ts` 181–206, strategy `scrap-overtime`, OT rate 3,002¢/hr.

| Plug component | ¢ | Assertion |
|----------------|---:|-----------|
| Payroll rounding component | +6 | `expect(payrollLaborRoundingCents).toBe(6)` ~200 |
| **Total labor plug** | **+4** | `expect(laborPlugCents).toBe(4)` ~202 |
| **Displayed LE** | **35,962** | `expect(variance(…, "laborEfficiency")).toBe(35_962)` ~206 |
| Conversion −5 / clear +3 split | (test comment, not asserted) | Literals ~197–198; only total plug ~202 asserted |
| Five 1-kit packs × −1¢ | (test comment, not asserted) | ~192 |
| Daily labor incurred line sum 448,049¢ | (test comment, not asserted) | ~194 |
| Pure LE 35,958¢ | (test comment, not asserted) | ~196 |

### D. Captain production + rework

Source: `tests/accounting.test.ts` 235–287.

| Item | Assertion |
|------|-----------|
| Apply conversion captain exists | `expect(…memo === "Apply conversion captain")` ~241 |
| **Labor efficiency** 200,400¢ | `expect(variance(…, "laborEfficiency")).toBe(200_400)` ~250 |
| **Labor rate** 2,800¢ | `expect(variance(…, "laborRate")).toBe(2_800)` ~252 |
| **VOH efficiency** 80,160¢ | `expect(variance(…, "variableOhEfficiency")).toBe(80_160)` ~257 |
| Trooper/captain absorbed totals | `expectAbsorbedEqualsCardQty` ~258–287 |
| Six rework kits without second conversion | (test comment, not asserted) ~244 |

### E. Rework loop (quality returns)

Source: `tests/accounting.test.ts` 290–327.

| Item | Assertion |
|------|-----------|
| Rework completions | `expect(month.actuals.reworkKits).toBe(10)` ~297 |
| **Good kits** | `expect(month.actuals.goodKits).toBe(1744)` ~302 |
| **Labor efficiency** 186,400¢ | `expect(variance(…, "laborEfficiency")).toBe(186_400)` ~305 |
| **Labor rate** 4,667¢ | `expect(variance(…, "laborRate")).toBe(4_667)` ~307 |
| **VOH efficiency** 74,560¢ | `expect(variance(…, "variableOhEfficiency")).toBe(74_560)` ~311 |
| 1,734 packs | (test comment, not asserted) ~298 |

---

## Engine behavior not yet decided by Patrick

These follow from code and tests but are **not** LOCKED in `docs/DECISIONS.md`. Treat as implementation until Patrick records a decision.

| Behavior | Where |
|----------|--------|
| Which conversion driver receives a plug when several have remainder units (`pickIncurredDriver` sort by `remainder % 100`) | `src/sim/conversionPosting.ts` |
| Pack batch-splitting algorithm when conversion drift is non-zero | `src/sim/engine.ts` `postApplyConversion` |
| VOH incurred: three-line pattern (variance / cash / variance cent bridge) | `src/sim/engine.ts` `produceDay` |
| Daily labor posts entirely to **labor efficiency**; rate split only at month-end | `src/sim/engine.ts` |
| Rework labor at incurral to efficiency; rate variance at close captures minutes outside `laborAtStandardRateUnits` | `src/sim/qualityReturns.ts`, `postCloseAdjustments` |
| Ship COGS / FG relief via `centPreservingLegs` when unit sum cents ≠ sum of rounded lines | `src/sim/engine.ts` `shipDay` |
| Inventory true-ups (`causeId` `round`) pair raw/WIP **material** with price or usage variance — not conversion cent plugs | `engine.ts` `trueUpRawInventory` ~1397–1414; WIP material ~633–636, ~689–692 |
| P&L snapshot taken **before** variances close to COGS (`pnlFromLedger` then `closeVariancesToCogs`) | `src/sim/engine.ts` `closeMonth` |

---

## Changing posting rules

1. Read this file and `docs/DECISIONS.md`.
2. If Patrick must decide, add a Decision Log entry first.
3. Change `src/sim/` and **this file** in one PR.
4. Run `npm test`; accounting tests include golden month, 1667 scenarios, rounding-residual fuzz (`tests/rounding-residual.test.ts`), and tie-out harness.
