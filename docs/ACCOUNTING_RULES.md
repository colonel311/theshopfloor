# Accounting posting rules

Single source of truth for how events post to the general ledger. Sourced from [DECISIONS.md](./DECISIONS.md) (LOCKED entries), [ROADMAP.md](../ROADMAP.md) hidden-engine requirements, and the implementation under `src/sim/`. If code and this doc disagree, fix the code or update this doc in the **same PR** as any posting change.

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
| Variances | `materialPriceVariance`, `materialUsageVariance`, `laborRateVariance`, `laborEfficiencyVariance`, `variableOhSpendingVariance`, `variableOhEfficiencyVariance`, `fixedOhSpendingVariance`, `fixedOhVolumeVariance` |
| Overhead pools | `fixedOhControl`, `fixedOhAbsorbed`, `laborApplied`, `variableOhApplied` |
| Operating expense | `rentExpense`, `otherOperatingExpense`, `qualityScrapLoss` |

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

**Later: GAAP inventory valuation** — current engine is **non-GAAP**: inventory stays at standard; purchase price differences hit `materialPriceVariance`; rounding never true-ups inventory (Patrick LOCKED 2026-12-31, `docs/DECISIONS.md`).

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

Rework kits re-enter finished goods **without** a second Apply conversion (tests note six / ten rework completions).

---

## Sales and COGS at standard

**Ship and sell** (`shipDay`):

- Debit `receivables`, credit `revenue` at sell price.
- Debit `cogs`, credit `finishedInventory` at **standard** total for shipped kits using `centPreservingLegs` so ledger cents match sum of standard.

**Rule:** `pnl.cogsStandardCents === unitsToCents(card.totalUnits × shippedKits)` after close (`tests/accounting.test.ts`).

**Collect receivables:** Debit `cash`, credit `receivables`.

Outsource pack fee: debit `otherOperatingExpense`, credit `payables` (`src/sim/events.ts` `postOutsourcePackFee`).

---

## Month-end close

Order in `closeMonth` (`src/sim/engine.ts`):

1. **Pay rent** — `rentExpense` / `cash`.
2. **`postCloseAdjustments`**
   - Clear labor applied → `laborEfficiencyVariance`
   - Clear variable overhead applied → `variableOhSpendingVariance`
   - Recognize labor rate variance
   - Split VOH spending vs efficiency
   - Close fixed overhead (spending, volume, clear control)
3. **`pnlFromLedger`** — manufacturing P&L while variances are still open (`src/sim/statements.ts`).
4. **`closeVariancesToCogs`** — net all eight variance accounts into `cogs`.
5. **`closeNominalToRetained`** — single journal closing revenue, sales returns, COGS, quality scrap loss, rent, other opex into `retainedEarnings`.

**Rule:** Only one journal touches `retainedEarnings`: `"Close profit to retained earnings"`. Operating profit cents must equal signed retained earnings after close (`closeMonth` assert).

---

## Rounding residuals (Patrick, 2026-12-31)

LOCKED text: `docs/DECISIONS.md` (replaces Dec 27 variance-on-conversion rule).

Summary:

- **Absorption stays** `standard × qty` on applied/absorbed lines.
- **Leftover whole cent(s)** from unit/cent rounding post only to the **incurred** account of the causing driver (see `ROUNDING_RESIDUAL_ACCOUNTS` in `src/sim/ledger.ts`).
- **Never** post rounding to equity, retained earnings, inventory, or applied/absorbed pools.
- Plugs are **period expense** (variance → P&L), not inventory adjustment.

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

## Worked examples (from passing tests on `main`)

Amounts are **whole cents** unless noted. Journal shapes follow engine memos; unit amounts are omitted when tests assert cents only.

### A. Golden month seed 21, schedule-true

Source: `tests/accounting.test.ts` lines 76–103.

| Metric | Value |
|--------|------:|
| Kits shipped | 1,800 |
| Good kits (packed) | 1,801 |
| Scrap kits | 59 |
| Cash ending | $23,760.00 |
| Operating profit | $32,682.40 |
| Material usage variance | $47.20 |
| Labor efficiency variance | $2,396.00 |
| VOH efficiency variance | $958.40 |
| FOH volume variance | $796.00 |

COGS at standard ties to `1,800 ×` trooper card total (`tests/accounting.test.ts` 105–113).

### B. 1,667¢/hr, 7 labor min, seed 21 — card × qty vs line cents

Source: `tests/accounting.test.ts` 122–158, `tests/conversion-residual-sign.test.ts` 25–56.

| Item | Value |
|------|------:|
| Labor units per kit | 19,448 (194¢) |
| Good kits packed | 1,801 |
| Labor applied units total | 35,025,848 |
| `unitsToCents(card × qty)` labor | 350,258¢ |
| Sum of labor applied **line** cents | 350,260¢ (+2 cross-foot) |
| Clear labor plug on LE | −2¢ |
| Conversion plug on LE (two 1-kit packs) | −2¢ |
| **Labor plug total** | **−4¢** |
| Pure LE | 116,502¢ |
| **Displayed LE** | **116,498¢** |
| VOH applied line sum vs card × qty | 168,089 vs 168,087 (+2); spending plug −2¢ |
| **VOH efficiency** | **55,913¢** |

**Apply conversion (one kit, 1667/7)** — `tests/conversion-residual-sign.test.ts` 37–38:

| Dr | Cr |
|----|-----|
| `wipInventory` 688¢ | `laborApplied` 194¢ |
| | `variableOhApplied` 93¢ |
| | `fixedOhAbsorbed` 400¢ |
| | *(plug)* `laborEfficiencyVariance` 1¢ credit-side adjustment **−1¢** P&L |

Two such packs → −2¢ on labor efficiency from conversion journals.

### C. Overtime month — labor plug +4¢, LE 35,962¢

Source: `tests/accounting.test.ts` 181–206, strategy `scrap-overtime`, OT rate 3,002¢/hr.

| Plug component | ¢ |
|----------------|---:|
| Conversion labor (five 1-kit packs × −1) | −5 |
| Clear labor applied | +3 |
| Payroll cash vs incurred lines | +6 |
| **Total labor plug** | **+4** |
| Pure LE 35,958 + plug | **35,962** |

### D. Captain production + rework

Source: `tests/accounting.test.ts` 235–287.

- Trooper absorbed labor 63,040,000 units (630,400¢); captain 7,200,000 (72,000¢).
- **Labor efficiency** 200,400¢; **labor rate** 2,800¢ (rework minutes in rate bucket).
- **VOH efficiency** 80,160¢; spending plug 0.

### E. Rework loop (quality returns)

Source: `tests/accounting.test.ts` 290–327.

- 1,734 trooper packs; 10 rework completions; **good kits** 1,744.
- **Labor efficiency** 186,400¢; **labor rate** 4,667¢ (rework labor); **VOH efficiency** 74,560¢.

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
| Inventory true-ups (`causeId` `round`) pair inventory with price or usage variance only | `trueUpRawInventory`, WIP material rounding |
| P&L snapshot taken **before** variances close to COGS (`pnlFromLedger` then `closeVariancesToCogs`) | `src/sim/engine.ts` `closeMonth` |
| `otherOperatingExpense` used for outsource pack fees | `src/sim/events.ts` |

---

## Changing posting rules

1. Read this file and `docs/DECISIONS.md`.
2. If Patrick must decide, add a Decision Log entry first.
3. Change `src/sim/` and **this file** in one PR.
4. Run `npm test`; accounting tests include golden month, 1667 scenarios, rounding-residual fuzz (`tests/rounding-residual.test.ts`), and tie-out harness.