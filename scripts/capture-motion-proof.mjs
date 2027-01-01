import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173/";
const OUT = "/opt/cursor/artifacts";

function toMp4(webmPath, mp4Path, startSec = 0) {
  const ss = startSec > 0.15 ? `-ss ${startSec.toFixed(2)}` : "";
  execSync(
    `ffmpeg -y ${ss} -i "${webmPath}" -c:v libx264 -r 30 -pix_fmt yuv420p -movflags +faststart "${mp4Path}"`,
    { stdio: "ignore" },
  );
  fs.unlinkSync(webmPath);
}

async function pause(page, ms) {
  await page.waitForTimeout(ms);
}

async function click(page, selector) {
  await page.locator(selector).click({ force: true });
  await pause(page, 420);
}

async function placeCrewIfNeeded(page) {
  if (await page.locator(".crew-readout.is-unassigned").isVisible()) {
    await click(page, 'button[aria-label="Move one person to mold"]');
  }
}

async function placeCrewPackHeavy(page) {
  await placeCrewIfNeeded(page);
  await click(page, 'button[aria-label="Move one person to pack"]');
  await click(page, 'button[aria-label="Move one person to pack"]');
}

async function runWeek(page) {
  const run = page.locator("button.btn-primary", { hasText: "Run week" });
  await run.waitFor({ state: "visible", timeout: 8000 });
  if (await run.isEnabled()) {
    await run.click({ force: true });
    await pause(page, 700);
  }
}

async function finishWeekIfNeeded(page) {
  const next = page.locator("button.btn-primary", { hasText: "Next week" });
  if (await next.isVisible().catch(() => false)) {
    await next.click({ force: true });
    await pause(page, 500);
    return;
  }
  const fast = page.locator("button", { hasText: "Fast" });
  if (await fast.isVisible().catch(() => false)) {
    await fast.click({ force: true });
  }
  await next.waitFor({ state: "visible", timeout: 12000 });
  await next.click({ force: true });
  await pause(page, 500);
}

async function newPage(w, h, record) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: w, height: h },
    reducedMotion: "no-preference",
    recordVideo: record ? { dir: OUT, size: { width: w, height: h } } : undefined,
  });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  return { browser, context, page };
}

async function screenshot(file, w, h, setup) {
  const { browser, context, page } = await newPage(w, h, false);
  await page.goto(BASE);
  await pause(page, 700);
  if (setup) await setup(page);
  await pause(page, 350);
  await page.screenshot({ path: path.join(OUT, file) });
  await context.close();
  await browser.close();
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const probe = await newPage(390, 844, false);
  await probe.page.goto(BASE);
  await pause(probe.page, 700);
  const reduced = await probe.page.evaluate(() =>
    matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  console.log("reducedMotion", reduced);
  await placeCrewIfNeeded(probe.page);
  await probe.page.locator('button[aria-label="Make more kits"]').click();
  await pause(probe.page, 90);
  const makeMid = await probe.page
    .locator('button[aria-label="Make more kits"]')
    .evaluate((btn) => btn.parentElement?.querySelector(".plan-stepper-value")?.textContent ?? "");
  console.log("live Make + at 90ms:", makeMid);

  await runWeek(probe.page);
  await probe.page.waitForSelector(".header-kits:not(.header-kits-dormant)", { timeout: 8000 });
  await probe.page.waitForFunction(() => {
    const text = document.querySelector(".header-kits")?.textContent ?? "";
    const n = Number.parseInt(text, 10);
    return Number.isFinite(n) && n > 0;
  }, { timeout: 8000 });
  await pause(probe.page, 90);
  const headerMid = await probe.page.locator(".header-kits").innerText();
  console.log("live header at ~90ms after first kits:", headerMid);
  await probe.context.close();
  await probe.browser.close();

  await screenshot("plan-sheet-390x844.png", 390, 844, placeCrewIfNeeded);
  await screenshot("plan-sheet-390x758.png", 390, 758, placeCrewIfNeeded);
  await screenshot("plan-sheet-1440x900.png", 1440, 900, placeCrewIfNeeded);
  await screenshot("forecast-crew-unassigned-390x844.png", 390, 844, null);
  await screenshot("forecast-crew-unassigned-1440x900.png", 1440, 900, null);
  await screenshot("forecast-on-time-390x844.png", 390, 844, placeCrewIfNeeded);
  await screenshot("forecast-on-time-1440x900.png", 1440, 900, placeCrewIfNeeded);
  await screenshot("forecast-short-390x844.png", 390, 844, placeCrewPackHeavy);
  await screenshot("forecast-short-1440x900.png", 1440, 900, placeCrewPackHeavy);
  await screenshot("midweek-390x844.png", 390, 844, async (page) => {
    await placeCrewIfNeeded(page);
    await runWeek(page);
    await page.waitForSelector(".schedule-pace.schedule-pace-visible", { timeout: 8000 });
    await page.waitForFunction(() => {
      const text = document.querySelector(".pace-made")?.textContent ?? "";
      return /Tuesday|Wednesday/.test(text);
    }, { timeout: 8000 });
  });

  {
    const rec = await newPage(390, 844, true);
    await rec.page.goto(BASE);
    await pause(rec.page, 700);
    await click(rec.page, 'button[aria-label="Make more kits"]');
    await click(rec.page, 'button[aria-label="Make more kits"]');
    await click(rec.page, 'button[aria-label="Order more resin"]');
    await click(rec.page, 'button[aria-label="More overtime"]');
    await click(rec.page, 'button[aria-label="Move one person to mold"]');
    await click(rec.page, 'button[aria-label="Move one person to pack"]');
    const webm = await rec.page.video().path();
    await rec.context.close();
    await rec.browser.close();
    toMp4(webm, path.join(OUT, "motion-plan-controls-390x844.mp4"));
  }

  {
    const rec = await newPage(390, 844, true);
    const t0 = Date.now();
    await rec.page.goto(BASE);
    await pause(rec.page, 600);
    await placeCrewIfNeeded(rec.page);
    await runWeek(rec.page);
    await finishWeekIfNeeded(rec.page);
    await placeCrewIfNeeded(rec.page);
    await runWeek(rec.page);
    await finishWeekIfNeeded(rec.page);
    await rec.page.waitForSelector(".event-modal-layer:not([hidden])", { timeout: 8000 });
    const modalAt = (Date.now() - t0) / 1000;
    await pause(rec.page, 700);
    await rec.page.locator(".event-choice").first().click({ force: true });
    await pause(rec.page, 500);
    await placeCrewIfNeeded(rec.page);
    await runWeek(rec.page);
    await rec.page.waitForSelector(".schedule-pace.schedule-pace-visible", { timeout: 8000 });
    await pause(rec.page, 1400);
    const webm = await rec.page.video().path();
    await rec.context.close();
    await rec.browser.close();
    toMp4(webm, path.join(OUT, "motion-event-runweek-390x844.mp4"), Math.max(0, modalAt - 0.25));
  }

  {
    const rec = await newPage(1440, 900, true);
    await rec.page.goto(BASE);
    await pause(rec.page, 700);
    await placeCrewIfNeeded(rec.page);
    await runWeek(rec.page);
    await rec.page.waitForSelector(".schedule-pace.schedule-pace-visible", { timeout: 8000 });
    await rec.page.locator("button", { hasText: "Fast" }).click({ force: true });
    await pause(rec.page, 4500);
    const webm = await rec.page.video().path();
    await rec.context.close();
    await rec.browser.close();
    toMp4(webm, path.join(OUT, "motion-week-playback-1440x900.mp4"));
  }

  {
    const rec = await newPage(390, 844, true);
    await rec.page.goto(BASE);
    await pause(rec.page, 700);
    await placeCrewIfNeeded(rec.page);
    await click(rec.page, 'button[aria-label="Make more kits"]');
    await click(rec.page, 'button[aria-label="Make more kits"]');
    await click(rec.page, 'button[aria-label="Move one person to pack"]');
    await click(rec.page, 'button[aria-label="Move one person to mold"]');
    const webm = await rec.page.video().path();
    await rec.context.close();
    await rec.browser.close();
    toMp4(webm, path.join(OUT, "forecast-outcome-taps-390x844.mp4"));
  }

  console.log("capture complete");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});