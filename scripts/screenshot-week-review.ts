/**
 * Capture week-review and month-end screenshots for PR evidence.
 * Requires: npm run build && npm run preview (port 4173) in another terminal, or auto-start.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import {
  advanceDay,
  applyWeekPlan,
  commitPendingCrewAtRunWeek,
  commitPendingOvertimeAtRunWeek,
  continueToNextMonth,
  createSim,
  hireShiftLead,
  investSystemHabit,
  serializeGame,
  setPendingCrewAtMold,
  setPendingOvertimeWeeks,
  simulateMonth,
  type SimState,
} from "../src/sim";
import type { WeekResult } from "../src/sim/types";
import {
  appendWeekMetricHistory,
  weekCloseMetrics,
  type WeekMetricSample,
} from "../src/sim/weekScorecardMetrics";

const OUT = "/opt/cursor/artifacts";
const SAVE_KEY = "theshopfloor.save.v1";
const PREVIEW_URL = "http://127.0.0.1:4173/";

mkdirSync(OUT, { recursive: true });

function afterMonthPause(state: SimState): SimState {
  return state.monthClose ? continueToNextMonth(state) : state;
}

function runCommittedWeek(
  state: SimState,
  makeTarget: SimState["weekPlan"]["makeTarget"],
): SimState {
  let next = afterMonthPause(state);
  next = applyWeekPlan(next, {
    makeTarget,
    overtimeMinutes: 0,
    pace: 1,
    scrapBias: 0,
    materialRefillGrams: next.weekPlan.materialRefillGrams,
    batchKits: next.weekPlan.batchKits,
    runOrder: next.weekPlan.runOrder,
  });
  next = setPendingOvertimeWeeks(next, 1, 0);
  next = commitPendingOvertimeAtRunWeek(next);
  next = commitPendingCrewAtRunWeek(setPendingCrewAtMold(next, 3));
  const days = next.industry.calendar.daysPerWeek;
  for (let d = 0; d < days; d += 1) {
    next = advanceDay(next);
  }
  return afterMonthPause(next);
}

function makeWeek(index: number, made: number, shipped: number, due = 500): WeekResult {
  return {
    weekIndex: index,
    scheduleKits: due,
    backlogIn: 0,
    dueKits: due,
    madeKits: made,
    shippedKits: shipped,
    scrapKits: 0,
    backlogOut: Math.max(0, due - shipped),
    bankedKits: 0,
  };
}

function buildMixedWeekReview(): SimState {
  const weeks = [
    makeWeek(0, 460, 460),
    makeWeek(1, 300, 280),
    makeWeek(2, 480, 400),
    makeWeek(3, 450, 450),
  ];
  let metrics: readonly WeekMetricSample[] = [];
  for (const week of weeks) {
    metrics = appendWeekMetricHistory(metrics, weekCloseMetrics(week));
  }
  let s = createSim(11, "schedule-true");
  s = {
    ...s,
    weekResults: weeks,
    clock: { ...s.clock, weekIndex: weeks.length, dayIndex: 0 },
    zoomProgress: {
      ...s.zoomProgress,
      recentWeekMetrics: metrics,
    },
  };
  s = hireShiftLead(s);
  s = investSystemHabit(s, "standard-work");
  return s;
}

function buildFixtures() {
  const week2 = serializeGame(11, "week-review", 650, buildMixedWeekReview());

  let s = createSim(11, "schedule-true");
  for (let w = 0; w < 6; w += 1) {
    s = runCommittedWeek(s, "capacity");
  }
  s = {
    ...s,
    zoomProgress: {
      ...s.zoomProgress,
      boardEarned: true,
      shiftLeadHired: true,
      habits: { "standard-work": true, "visual-board": true },
    },
  };
  const boardUnlock = serializeGame(11, "week-review", 650, s);

  s = createSim(11, "schedule-true");
  s = runCommittedWeek(s, "capacity");
  s = {
    ...s,
    zoomProgress: { ...s.zoomProgress, floorBurnout: true },
  };
  const burnout = serializeGame(11, "week-review", 650, s);

  const month = simulateMonth(21, "schedule-true");
  const monthEnd = serializeGame(21, "month-complete", 650, month);

  return { week2, boardUnlock, burnout, monthEnd } as const;
}

const viewports = [
  { tag: "390x844", width: 390, height: 844 },
  { tag: "1440x900", width: 1440, height: 900 },
] as const;

async function loadSave(page: Page, blob: ReturnType<typeof serializeGame>): Promise<void> {
  await page.goto(PREVIEW_URL);
  await page.evaluate(
    ({ key, save }) => {
      localStorage.setItem(key, JSON.stringify(save));
    },
    { key: SAVE_KEY, save: blob },
  );
  await page.reload({ waitUntil: "networkidle" });
  const cont = page.getByRole("button", { name: "Continue save" });
  if (await cont.isVisible().catch(() => false)) {
    await cont.click();
  }
}

async function capture(
  page: Page,
  slug: string,
  blob: ReturnType<typeof serializeGame>,
  setup?: (page: Page) => Promise<void>,
): Promise<string[]> {
  const paths: string[] = [];
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await loadSave(page, blob);
    if (setup) {
      await setup(page);
    }
    await page.waitForSelector(".week-review-panel:not([hidden]), .month-end-panel:not([hidden])", {
      timeout: 10_000,
    });
    const path = join(OUT, `${slug}-${vp.tag}.png`);
    await page.screenshot({ path, fullPage: false });
    paths.push(path);
  }
  return paths;
}

function startPreview(): Promise<{ kill: () => void }> {
  return new Promise((resolve, reject) => {
    const child = spawn("npm", ["run", "preview", "--", "--host", "127.0.0.1", "--port", "4173"], {
      cwd: join(fileURLToPath(new URL(".", import.meta.url)), ".."),
      stdio: "ignore",
    });
    const deadline = Date.now() + 15_000;
    const poll = async () => {
      try {
        const res = await fetch(PREVIEW_URL);
        if (res.ok) {
          resolve({
            kill: () => {
              child.kill("SIGTERM");
            },
          });
          return;
        }
      } catch {
        /* retry */
      }
      if (Date.now() > deadline) {
        child.kill("SIGTERM");
        reject(new Error("Preview server did not start"));
        return;
      }
      setTimeout(poll, 200);
    };
    void poll();
  });
}

async function main(): Promise<void> {
  const fixtures = buildFixtures();
  const preview = await startPreview();
  const browser = await chromium.launch();
  const page = await browser.newPage();

  const shots: string[] = [];
  shots.push(
    ...(await capture(page, "week-review-week2", fixtures.week2, async (p) => {
      await p.getByRole("button", { name: "Buy habit" }).click();
      await p.locator(".habit-buy-btn").first().waitFor({ state: "visible" });
    })),
  );
  shots.push(...(await capture(page, "week-review-board-unlock", fixtures.boardUnlock)));
  shots.push(...(await capture(page, "week-review-burnout", fixtures.burnout)));
  shots.push(...(await capture(page, "month-end-summary", fixtures.monthEnd)));

  await browser.close();
  preview.kill();
  for (const path of shots) {
    console.log(path);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});