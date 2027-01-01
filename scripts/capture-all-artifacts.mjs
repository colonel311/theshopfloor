import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173/";
const OUT = "/opt/cursor/artifacts";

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

async function pressTap(page, selector) {
  await page.locator(selector).click();
  await pause(page, 400);
}

async function placeCrewIfNeeded(page) {
  if (await page.locator(".crew-readout.is-unassigned").isVisible()) {
    await page.locator('button[aria-label="Move one person to mold"]').click();
    await pause(page, 450);
  }
}

async function placeCrewPackHeavy(page) {
  await placeCrewIfNeeded(page);
  await pressTap(page, 'button[aria-label="Move one person to pack"]');
  await pressTap(page, 'button[aria-label="Move one person to pack"]');
}

async function runWeek(page) {
  const run = page.locator("button.btn-primary", { hasText: "Run week" });
  if (await run.isEnabled()) {
    await run.scrollIntoViewIfNeeded();
    await run.click({ force: true });
    await pause(page, 900);
  }
}

async function browserPage(w, h) {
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

async function screenshot(page, file, w, h, setup) {
  await page.setViewportSize({ width: w, height: h });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(BASE);
  await pause(page, 700);
  if (setup) {
    await setup(page);
  }
  await pause(page, 400);
  await page.screenshot({ path: path.join(OUT, file) });
}

async function readMakeKits(page) {
  return page.locator(".plan-stepper-value").first().innerText();
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "no-preference",
  });
  const page = await ctx.newPage();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(BASE);
  await pause(page, 700);
  await placeCrewIfNeeded(page);
  const beforeMake = await readMakeKits(page);
  await page.locator('button[aria-label="Make more kits"]').click();
  const midNum = await page.waitForFunction(
    () => {
      const btn = document.querySelector('button[aria-label="Make more kits"]');
      const text =
        btn?.parentElement?.querySelector(".plan-stepper-value")?.textContent ?? "";
      const n = Number.parseInt(text, 10);
      return Number.isFinite(n) && n > 400 && n < 425 ? n : null;
    },
    { timeout: 800 },
  );
  const midMake = String(await midNum.jsonValue());
  console.log("mid-tween make:", { beforeMake, midMake });
  await ctx.close();
  await browser.close();

  const snapBrowser = await chromium.launch();
  const snap = await snapBrowser.newContext({ reducedMotion: "no-preference" });
  const shot = await snap.newPage();
  await shot.emulateMedia({ reducedMotion: "no-preference" });

  await screenshot(shot, "plan-sheet-390x844.png", 390, 844, placeCrewIfNeeded);
  await screenshot(shot, "plan-sheet-390x758.png", 390, 758, placeCrewIfNeeded);
  await screenshot(shot, "plan-sheet-1440x900.png", 1440, 900, placeCrewIfNeeded);

  await screenshot(shot, "forecast-crew-unassigned-390x844.png", 390, 844, null);
  await screenshot(shot, "forecast-crew-unassigned-1440x900.png", 1440, 900, null);

  await screenshot(shot, "forecast-on-time-390x844.png", 390, 844, placeCrewIfNeeded);
  await screenshot(shot, "forecast-on-time-1440x900.png", 1440, 900, placeCrewIfNeeded);

  await screenshot(shot, "forecast-short-390x844.png", 390, 844, placeCrewPackHeavy);
  await screenshot(shot, "forecast-short-1440x900.png", 1440, 900, placeCrewPackHeavy);

  await screenshot(shot, "midweek-390x844.png", 390, 844, async (p) => {
    await placeCrewIfNeeded(p);
    await runWeek(p);
    await p.locator("button", { hasText: "Fast" }).click({ force: true });
    await pause(p, 1400);
  });

  await shot.close();
  await snap.close();
  await snapBrowser.close();

  const v1 = await browserPage(390, 844);
  await v1.page.goto(BASE);
  await pause(v1.page, 700);
  await pressTap(v1.page, 'button[aria-label="Make more kits"]');
  await pressTap(v1.page, 'button[aria-label="Make more kits"]');
  await pressTap(v1.page, 'button[aria-label="Order more resin"]');
  await pressTap(v1.page, 'button[aria-label="More overtime"]');
  await pressTap(v1.page, 'button[aria-label="Move one person to mold"]');
  await pressTap(v1.page, 'button[aria-label="Move one person to pack"]');
  const w1 = await v1.page.video().path();
  await v1.context.close();
  await v1.browser.close();
  toMp4(w1, path.join(OUT, "motion-plan-controls-390x844.mp4"));

  const v2 = await browserPage(390, 844);
  await v2.page.goto(BASE);
  await pause(v2.page, 700);
  for (let w = 0; w < 2; w += 1) {
    await placeCrewIfNeeded(v2.page);
    await runWeek(v2.page);
    await v2.page.locator("button", { hasText: "Fast" }).click({ force: true });
    await pause(v2.page, 3200);
    const cont = v2.page.locator("button", { hasText: "Continue" });
    if (await cont.isVisible()) {
      await cont.click();
      await pause(v2.page, 800);
    }
  }
  await placeCrewIfNeeded(v2.page);
  const modal = v2.page.locator(".event-choice").first();
  if (await modal.isVisible()) {
    await modal.click();
    await pause(v2.page, 600);
  }
  await placeCrewIfNeeded(v2.page);
  await runWeek(v2.page);
  await pause(v2.page, 1200);
  const w2 = await v2.page.video().path();
  await v2.context.close();
  await v2.browser.close();
  toMp4(w2, path.join(OUT, "motion-event-runweek-390x844.mp4"));

  const v3 = await browserPage(1440, 900);
  await v3.page.goto(BASE);
  await pause(v3.page, 700);
  await placeCrewIfNeeded(v3.page);
  await runWeek(v3.page);
  await v3.page.waitForSelector(".schedule-pace.schedule-pace-visible", { timeout: 8_000 });
  await v3.page.locator("button", { hasText: "Fast" }).click({ force: true });
  await pause(v3.page, 5000);
  const w3 = await v3.page.video().path();
  await v3.context.close();
  await v3.browser.close();
  toMp4(w3, path.join(OUT, "motion-week-playback-1440x900.mp4"));

  const v4 = await browserPage(390, 844);
  await v4.page.goto(BASE);
  await pause(v4.page, 700);
  await placeCrewIfNeeded(v4.page);
  await pressTap(v4.page, 'button[aria-label="Make more kits"]');
  await pressTap(v4.page, 'button[aria-label="Make more kits"]');
  await pressTap(v4.page, 'button[aria-label="Move one person to pack"]');
  await pressTap(v4.page, 'button[aria-label="Move one person to mold"]');
  const w4 = await v4.page.video().path();
  await v4.context.close();
  await v4.browser.close();
  toMp4(w4, path.join(OUT, "forecast-outcome-taps-390x844.mp4"));

  console.log("capture complete");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});