import type { WeekForecast } from "../sim/weekForecast";

/** Kiln hook: `#week-plan-forecast` — planning-time shipped vs due forecast line. */
export function formatWeekForecastLine(forecast: WeekForecast): string {
  const ship = forecast.projectedShipped;
  const due = forecast.dueKits;
  if (forecast.bottleneck === "crew-unassigned") {
    return "Forecast: assign crew to see shipped kits";
  }
  const short = forecast.projectedShortfall;
  if (short > 0) {
    return `Forecast: ship ${ship} of ${due}, short ${short}`;
  }
  return `Forecast: ship ${ship} of ${due}`;
}