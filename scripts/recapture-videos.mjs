import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173/";
const OUT = "/opt/cursor/artifacts";

function toMp4(webmPath, mp4Path, startSec = 0) {
  const ss = startSec > 0.1 ? `-ss ${startSec.toFixed(2)}` : "";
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
  await pause(page, 550);
}

async function placeCrewIfNeeded(page) {
  if (await page.locator(".crew-readout.is-unassigned").isVisible()) {
    await click(page, 'button[aria-label="Move one person to mold"]');
  }
}

async function runWeek(page) {
  const run = page.locator("button.btn-primary", { hasText: "Run week" });
  await run.waitFor({ state: "visible", timeout: 8000 });
  if (await run.isEnabled()) {
    await run.click({ force: true });
    await pause(page, 800);
  }
}

async function finishWeekIfNeeded(page) {
  const next = page.locator("button.btn-primary", { hasText: "Next week" });
  if (await next.isVisible().catch(() => false)) {
    await next.click({ force: true });
    await pause(page, 600);
    return;
  }
  const fast = page.locator("button", { hasText: "Fast" });
  if (await fast.isVisible().catch(() => false)) {
    await fast.click({ force: true });
  }
  await next.waitFor({ state: "visible", timeout: 12000 });
  await next.click({ force: true });
  await pause(page, 600);
}

async function newPage(w, h) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: w, height: h },
    reducedMotion: "no-preference",
    recordVideo: { dir: OUT, size: { width: w, height: h } },
  });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  return { browser, context, page };
}

async function main() {
  {
    const rec = await newPage(390, 844);
    await rec.page.goto(BASE);
    await pause(rec.page, 800);
    await click(rec.page, 'button[aria-label="Make more kits"]');
    await click(rec.page, 'button[aria-label="Make more kits"]');
    await click(rec.page, 'button[aria-label="Order more resin"]');
    await click(rec.page, 'button[aria-label="More overtime"]');
    await click(rec.page, 'button[aria-label="Move one person to mold"]');
    await click(rec.page, 'button[aria-label="Move one person to pack"]');
    await click(rec.page, 'button[aria-label="Move one person to mold"]');
    await pause(rec.page, 700);
    const webm = await rec.page.video().path();
    await rec.context.close();
    await rec.browser.close();
    toMp4(webm, path.join(OUT, "motion-plan-controls-390x844.mp4"));
  }

  {
    const rec = await newPage(390, 844);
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
    console.log("modalAt", modalAt);
    await pause(rec.page, 900);
    await rec.page.locator(".event-choice").first().click({ force: true });
    await pause(rec.page, 700);
    await placeCrewIfNeeded(rec.page);
    await runWeek(rec.page);
    await rec.page.waitForSelector(".schedule-pace.schedule-pace-visible", { timeout: 8000 });
    await pause(rec.page, 1800);
    const webm = await rec.page.video().path();
    await rec.context.close();
    await rec.browser.close();
    toMp4(webm, path.join(OUT, "motion-event-runweek-390x844.mp4"), Math.max(0, modalAt - 0.05));
  }

  {
    const rec = await newPage(390, 844);
    await rec.page.goto(BASE);
    await pause(rec.page, 800);
    await placeCrewIfNeeded(rec.page);
    await pause(rec.page, 400);
    await click(rec.page, 'button[aria-label="Make more kits"]');
    await click(rec.page, 'button[aria-label="Make more kits"]');
    await click(rec.page, 'button[aria-label="Move one person to pack"]');
    await click(rec.page, 'button[aria-label="Move one person to pack"]');
    await click(rec.page, 'button[aria-label="Move one person to mold"]');
    await pause(rec.page, 800);
    const webm = await rec.page.video().path();
    await rec.context.close();
    await rec.browser.close();
    toMp4(webm, path.join(OUT, "forecast-outcome-taps-390x844.mp4"));
  }

  console.log("recapture complete");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});