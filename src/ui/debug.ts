import { simulateMonth, type StrategyId } from "../sim";

const STRATEGIES: readonly { id: StrategyId; label: string }[] = [
  { id: "schedule-true", label: "Run schedule-true month" },
  { id: "greedy-build-ahead", label: "Run greedy month" },
  { id: "scrap-overtime", label: "Run scrap and overtime month" },
];

export function mountDebug(root: HTMLElement): void {
  root.replaceChildren();
  document.documentElement.classList.add("debug-page");

  const page = document.createElement("main");
  page.className = "debug";

  const title = document.createElement("h1");
  title.textContent = "Debug readout";

  const seedLabel = document.createElement("label");
  seedLabel.htmlFor = "seed";
  seedLabel.textContent = "Seed";
  const seedInput = document.createElement("input");
  seedInput.id = "seed";
  seedInput.type = "number";
  seedInput.value = "21";
  seedInput.min = "0";
  seedInput.step = "1";

  const actions = document.createElement("div");
  actions.className = "debug-actions";
  const output = document.createElement("pre");
  output.className = "debug-output";
  output.textContent = "Run a month.";

  STRATEGIES.forEach((strategy, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = strategy.label;
    if (index === 0) {
      button.className = "primary";
    }
    button.addEventListener("click", () => {
      const seed = Number.parseInt(seedInput.value, 10);
      const month = simulateMonth(Number.isFinite(seed) ? seed : 21, strategy.id);
      output.textContent = formatMonth(strategy.id, month);
    });
    actions.append(button);
  });

  page.append(title, seedLabel, seedInput, actions, output);
  root.append(page);
}

function formatMonth(strategy: StrategyId, month: ReturnType<typeof simulateMonth>): string {
  const close = month.monthClose;
  if (!close) {
    return "Month did not close.";
  }
  const lines = [
    `Strategy ${strategy}`,
    `Seed ${month.seed}`,
    "",
    "Floor",
    `Shipped ${month.actuals.shippedKits}`,
    `Made ${month.actuals.goodKits}`,
    `Scrap ${month.actuals.scrapKits}`,
    `Finished ${month.inventory.finishedKits}`,
    `Resin grams ${month.inventory.resinGrams}`,
    `Backlog ${month.backlog}`,
    `Starvation ${month.starvation.level}`,
    `Delivery fill ${month.starvation.deliveryFillRate}`,
    `Overtime allowed ${month.starvation.overtimeAllowed ? "yes" : "no"}`,
    "",
    "Weeks",
    ...month.weekResults.map(
      (week) =>
        `Week ${week.weekIndex + 1} schedule ${week.scheduleKits} due ${week.dueKits} made ${week.madeKits} shipped ${week.shippedKits} backlog ${week.backlogOut} banked ${week.bankedKits}`,
    ),
    "",
    "Cash",
    `Cash ${money(month.cashCents)}`,
    `Receivables ${money(month.receivables.reduce((sum, invoice) => sum + invoice.remainingCents, 0))}`,
    `Payables ${money(month.payables.reduce((sum, invoice) => sum + invoice.remainingCents, 0))}`,
    "",
    "Profit and loss",
    `Revenue ${money(close.pnl.revenueCents)}`,
    `COGS at standard ${money(close.pnl.cogsStandardCents)}`,
    ...close.pnl.variances
      .filter((line) => line.id !== "rounding")
      .map((line) => `${varianceLabel(line.id)} ${money(line.amountCents)}`),
    `Gross margin ${money(close.pnl.grossMarginCents)}`,
    `Operating expense ${money(close.pnl.operatingExpenseCents)}`,
    `Operating profit ${money(close.pnl.operatingProfitCents)}`,
    `Kits sold ${close.pnl.kitsSold}`,
    `Kits made ${close.pnl.kitsMade}`,
    "",
    "Cash flow",
    `Opening cash ${money(close.cashFlow.openingCashCents)}`,
    `Collections ${money(close.cashFlow.collectionsCents)}`,
    `Supplier payments ${money(close.cashFlow.supplierPaymentsCents)}`,
    `Payroll ${money(close.cashFlow.payrollCents)}`,
    `Overhead ${money(close.cashFlow.overheadCents)}`,
    `Closing cash ${money(close.cashFlow.closingCashCents)}`,
    "",
    "Profit to cash",
    `Operating profit ${money(close.bridge.operatingProfitCents)}`,
    `Receivables increase ${money(close.bridge.receivablesIncreaseCents)}`,
    `Inventory increase ${money(close.bridge.inventoryIncreaseCents)}`,
    `Payables increase ${money(close.bridge.payablesIncreaseCents)}`,
    ...(close.bridge.accruedPayrollIncreaseCents !== 0
      ? [`Accrued payroll increase ${money(close.bridge.accruedPayrollIncreaseCents)}`]
      : []),
    `Cash from operations ${money(close.bridge.cashFromOperationsCents)}`,
    "",
    "Recent decisions",
    ...month.log.slice(-12).map((event) => `${event.day} ${event.actor} ${event.kind} ${event.detail}`),
  ];
  return lines.join("\n");
}

function varianceLabel(id: string): string {
  switch (id) {
    case "materialPrice":
      return "Material price";
    case "materialUsage":
      return "Material usage";
    case "laborRate":
      return "Labor rate";
    case "laborEfficiency":
      return "Labor efficiency";
    case "variableOhSpending":
      return "Variable overhead spending";
    case "variableOhEfficiency":
      return "Variable overhead efficiency";
    case "fixedOhSpending":
      return "Fixed overhead spending";
    case "fixedOhVolume":
      return "Fixed overhead volume";
    case "rounding":
      return "Rounding";
    default:
      return id;
  }
}

function money(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const remainder = String(abs % 100).padStart(2, "0");
  return `${sign}${dollars}.${remainder}`;
}
