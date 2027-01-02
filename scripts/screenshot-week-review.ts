/**
 * Capture week-review and month-end screenshots for PR evidence.
 * Run: npm run build && npx tsx scripts/screenshot-week-review.ts
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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
const DEBUG_LOG_PATH = join(OUT, "week-review-habit-list-geometry.json");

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

type GeometryRow = Record<string, string | number | boolean>;

async function logHabitListGeometry(page: Page, tag: string): Promise<GeometryRow[]> {
  const rows = await page.evaluate(() => {
    const list = document.querySelector(".week-review-habit-list");
    if (!list) {
      return [];
    }
    const chain: Element[] = [];
    let el: Element | null = list;
    while (el) {
      chain.push(el);
      if (el.classList.contains("week-review-panel")) {
        break;
      }
      el = el.parentElement;
    }
    return chain.map((node) => {
      const html = node as HTMLElement;
      const rect = html.getBoundingClientRect();
      const cs = getComputedStyle(html);
      return {
        class: html.className,
        clientHeight: html.clientHeight,
        scrollHeight: html.scrollHeight,
        rectHeight: Math.round(rect.height * 100) / 100,
        rectWidth: Math.round(rect.width * 100) / 100,
        computedHeight: cs.height,
        computedMaxHeight: cs.maxHeight,
        computedWidth: cs.width,
        computedMaxWidth: cs.maxWidth,
        overflow: cs.overflow,
        overflowY: cs.overflowY,
        position: cs.position,
        display: cs.display,
        inlineMaxHeight: html.style.maxHeight,
        clipped:
          html.scrollHeight > html.clientHeight + 1 &&
          (cs.overflowY === "hidden" || cs.overflow === "hidden"),
      };
    });
  });
  for (const row of rows) {
    row.viewport = tag;
  }
  return rows;
}

async function expandHabitList(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Buy habit" }).click();
  await page.waitForSelector(".week-review-habit-list.habit-list-open", { timeout: 5000 });
  await page.waitForSelector(".week-review-habit-row:nth-child(4)", { timeout: 5000 });
  await page.evaluate(() => {
    const list = document.querySelector(".week-review-habit-list");
    const inner = document.querySelector(".week-review-habit-list-inner");
    if (!list || !list.classList.contains("habit-list-open")) {
      throw new Error("habit list not open");
    }
    const rowCount = inner?.querySelectorAll(".week-review-habit-row").length ?? 0;
    if (rowCount < 4) {
      throw new Error(`expected 4 habit rows, got ${rowCount}`);
    }
  });
  await page.waitForTimeout(600);
}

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
  logGeometry?: boolean,
): Promise<string[]> {
  const paths: string[] = [];
  const geometryLog: GeometryRow[] = [];
  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await loadSave(page, blob);
    await page.waitForSelector(".week-review-panel:not([hidden]), .month-end-panel:not([hidden])", {
      timeout: 10_000,
    });
    if (setup) {
      await setup(page);
    }
    if (logGeometry) {
      geometryLog.push(...(await logHabitListGeometry(page, vp.tag)));
    }
    const path = join(OUT, `${slug}-${vp.tag}.png`);
    await page.screenshot({ path, fullPage: false });
    paths.push(path);
  }
  if (geometryLog.length > 0) {
    writeFileSync(DEBUG_LOG_PATH, JSON.stringify(geometryLog, null, 2));
    console.log("habit-list-geometry", DEBUG_LOG_PATH);
    console.log(JSON.stringify(geometryLog, null, 2));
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
    ...(await capture(
      page,
      "week-review-week2",
      fixtures.week2,
      expandHabitList,
      true,
    )),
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