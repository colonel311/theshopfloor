import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173/";
const OUT = "/opt/cursor/artifacts";
const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

function toMp4(webmPath, mp4Path) {
  execSync(
    `ffmpeg -y -i "${webmPath}" -c:v libx264 -r 30 -pix_fmt yuv420p -movflags +faststart "${mp4Path}"`,
    { stdio: "ignore" },
  );
  fs.unlinkSync(webmPath);
}

async function pause(page, ms) {
  await page.waitForTimeout(ms);
}

async function startFresh(page) {
  await page.goto(BASE);
  await pause(page, 700);
  const cont = page.locator(".start-panel .btn-secondary", { hasText: "Continue save" });
  if (await cont.isVisible().catch(() => false)) {
    await cont.click({ force: true });
    await pause(page, 500);
    return;
  }
  const start = page.locator(".start-panel .btn-primary", { hasText: "Start month" });
  if (await start.isVisible().catch(() => false)) {
    await start.click({ force: true });
    await pause(page, 500);
  }
}

async function placeCrew(page, towardPack = 0) {
  if (await page.locator(".crew-readout.is-unassigned").isVisible()) {
    await page.locator('button[aria-label="Move one person to mold"]').click();
    await pause(page, 350);
  }
  for (let i = 0; i < towardPack; i += 1) {
    await page.locator('button[aria-label="Move one person to pack"]').click();
    await pause(page, 250);
  }
}

async function dismissEventModals(page) {
  for (let i = 0; i < 6; i += 1) {
    const layer = page.locator(".event-modal-layer");
    if (!(await layer.isVisible().catch(() => false))) {
      return;
    }
    const choice = layer.locator("button.event-choice").first();
    if (await choice.isVisible().catch(() => false)) {
      await choice.click({ force: true });
      await pause(page, 500);
      continue;
    }
    break;
  }
}

async function runWeek(page) {
  await dismissEventModals(page);
  const run = page.locator("button.btn-primary", { hasText: "Run week" });
  const gate = await page.locator(".run-gate-reason").textContent().catch(() => "");
  if (gate) {
    console.log("run week gate:", gate);
  }
  await run.click({ force: true });
  await pause(page, 900);
  await dismissEventModals(page);
}

async function loadWeekBoardFixture(page) {
  const saveRaw = fs.readFileSync(path.join(OUT, "capture-week-board-save.json"), "utf8");
  await page.addInitScript((raw) => {
    localStorage.removeItem("theshopfloor.save.v1");
    localStorage.setItem("theshopfloor.save.v1", raw);
  }, saveRaw);
  await page.goto(BASE);
  await pause(page, 700);
  await startFresh(page);
}

async function loadPackFixture(page) {
  const saveRaw = fs.readFileSync(path.join(OUT, "capture-pack-save.json"), "utf8");
  const meta = JSON.parse(fs.readFileSync(path.join(OUT, "capture-pack-meta.json"), "utf8"));
  await page.addInitScript((raw) => {
    localStorage.removeItem("theshopfloor.save.v1");
    localStorage.setItem("theshopfloor.save.v1", raw);
  }, saveRaw);
  await page.goto(BASE);
  await pause(page, 700);
  await startFresh(page);
  return meta;
}

async function screenshotAt(browser, file, w, h, fn) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await fn(page);
  await pause(page, 350);
  await page.screenshot({ path: path.join(OUT, file) });
  await page.close();
}

async function waitForClock(page, label, timeoutMs = 120_000) {
  await page.waitForFunction(
    (expected) => document.querySelector(".day-clock-time")?.textContent === expected,
    label,
    { timeout: timeoutMs },
  );
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  execSync("npx tsx scripts/emit-week-board-capture-save.ts", {
    cwd: REPO,
    stdio: "inherit",
    env: { ...process.env, CAPTURE_OUT: OUT },
  });
  execSync("npm test -- tests/emit-capture-save.test.ts", {
    cwd: REPO,
    env: { ...process.env, CAPTURE_EMIT: "1" },
    stdio: "inherit",
  });
  const packMeta = JSON.parse(fs.readFileSync(path.join(OUT, "capture-pack-meta.json"), "utf8"));
  console.log("pack bottleneck fixture:", packMeta);

  const browser = await chromium.launch();

  await screenshotAt(browser, "live-floor-plan-390x844.png", 390, 844, async (page) => {
    await startFresh(page);
    await placeCrew(page, 0);
  });

  await screenshotAt(browser, "live-floor-plan-1440x900.png", 1440, 900, async (page) => {
    await startFresh(page);
    await placeCrew(page, 0);
  });

  const mon390 = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mon390.emulateMedia({ reducedMotion: "no-preference" });
  await startFresh(mon390);
  await placeCrew(mon390, 0);
  await runWeek(mon390);
  await mon390.waitForSelector(".stage-playback", { timeout: 15_000 });
  await waitForClock(mon390, "Mon 10:00 AM");
  await mon390.screenshot({ path: path.join(OUT, "live-floor-monday-10am-390x844.png") });
  await mon390.close();

  const monWide = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await monWide.emulateMedia({ reducedMotion: "no-preference" });
  await startFresh(monWide);
  await placeCrew(monWide, 0);
  await runWeek(monWide);
  await monWide.waitForSelector(".stage-playback", { timeout: 15_000 });
  await waitForClock(monWide, "Mon 10:00 AM");
  await monWide.screenshot({ path: path.join(OUT, "live-floor-monday-10am-1440x900.png") });
  await monWide.close();

  const logShot = async (page, file, meta) => {
    const readout = await page.evaluate(() => ({
      clock: document.querySelector(".day-clock-time")?.textContent ?? "",
      pace: document.querySelector(".schedule-pace-visible, .schedule-pace-under-clock")?.textContent ?? "",
    }));
    console.log(file, { ...meta, readout });
    await page.screenshot({ path: path.join(OUT, file) });
  };

  const bn = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await bn.emulateMedia({ reducedMotion: "no-preference" });
  const meta390 = await loadPackFixture(bn);
  await runWeek(bn);
  await bn.waitForSelector(".stage-playback", { timeout: 15_000 });
  await waitForClock(bn, meta390.clockLabel);
  await logShot(bn, "live-floor-pack-bottleneck-390x844.png", meta390);
  await bn.close();

  const bnWide = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await bnWide.emulateMedia({ reducedMotion: "no-preference" });
  const metaWide = await loadPackFixture(bnWide);
  await runWeek(bnWide);
  await bnWide.waitForSelector(".stage-playback", { timeout: 15_000 });
  await waitForClock(bnWide, metaWide.clockLabel);
  await logShot(bnWide, "live-floor-pack-bottleneck-1440x900.png", metaWide);
  await bnWide.close();

  async function weekBoardPlaybackSetup(page) {
    await loadWeekBoardFixture(page);
    await placeCrew(page, 0);
    await runWeek(page);
    await page.waitForSelector('.stage[data-zoom-scene="week"].stage-playback', {
      timeout: 15_000,
    });
  }

  async function logWeekBoardPlan(page, label) {
    const meta = await page.evaluate(() => {
      const compact = document.querySelector(".plan-committed-compact");
      const values = [...document.querySelectorAll(".plan-committed-value")].map(
        (el) => el.textContent ?? "",
      );
      return {
        scene: document.querySelector(".stage")?.dataset.zoomScene,
        compactHidden: compact?.hidden ?? true,
        values,
        clock: document.querySelector(".day-clock-time")?.textContent ?? "",
      };
    });
    console.log(label, meta);
    return meta;
  }

  await screenshotAt(browser, "live-floor-week-board-playback-mon-10am-390x844.png", 390, 844, async (page) => {
    await weekBoardPlaybackSetup(page);
    await waitForClock(page, "Mon 10:00 AM");
    await logWeekBoardPlan(page, "week-board Mon 390");
  });

  await screenshotAt(browser, "live-floor-week-board-playback-mon-10am-1440x900.png", 1440, 900, async (page) => {
    await weekBoardPlaybackSetup(page);
    await waitForClock(page, "Mon 10:00 AM");
    await logWeekBoardPlan(page, "week-board Mon wide");
  });

  await screenshotAt(browser, "live-floor-week-board-playback-tue-10am-390x844.png", 390, 844, async (page) => {
    await weekBoardPlaybackSetup(page);
    await waitForClock(page, "Mon 10:00 AM");
    const fast = page.locator(".playback button", { hasText: "Fast" });
    if (await fast.isVisible().catch(() => false)) {
      await fast.click({ force: true });
    }
    await waitForClock(page, "Tue 10:00 AM", 180_000);
    await logWeekBoardPlan(page, "week-board Tue 390");
  });

  const videoCtx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "no-preference",
    recordVideo: { dir: OUT, size: { width: 390, height: 844 } },
  });
  const vid = await videoCtx.newPage();
  await vid.emulateMedia({ reducedMotion: "no-preference" });
  await startFresh(vid);
  await placeCrew(vid, 0);
  await runWeek(vid);
  await vid.waitForSelector(".stage-playback", { timeout: 15_000 });
  await pause(vid, 5500);
  const webm = await vid.video().path();
  await videoCtx.close();
  await browser.close();
  toMp4(webm, path.join(OUT, "live-floor-playback-390x844.mp4"));

  fs.writeFileSync(
    path.join(OUT, "live-floor-capture-log.json"),
    JSON.stringify({ packBottleneck: packMeta }, null, 2),
  );
  console.log(JSON.stringify({ out: OUT, ok: true, packMeta }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});