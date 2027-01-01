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

async function placeCrewIfNeeded(page) {
  if (await page.locator(".crew-readout.is-unassigned").isVisible()) {
    await page.locator('button[aria-label="Move one person to mold"]').click();
    await pause(page, 450);
  }
}

async function runWeek(page) {
  const run = page.locator("button.btn-primary", { hasText: "Run week" });
  if (await run.isVisible()) {
    await run.scrollIntoViewIfNeeded();
    await run.click({ force: true });
    await pause(page, 700);
  }
}

async function browserPage(w, h, record = false) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: w, height: h },
    reducedMotion: "no-preference",
    ...(record
      ? { recordVideo: { dir: OUT, size: { width: w, height: h } } }
      : {}),
  });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  return { browser, context, page };
}

async function skipWeeks(page, n) {
  for (let i = 0; i < n; i += 1) {
    await placeCrewIfNeeded(page);
    await runWeek(page);
    await pause(page, 500);
    const playBtn = page.locator(".playback-play");
    for (let day = 0; day < 5; day += 1) {
      await page.locator("button", { hasText: "Fast" }).click({ force: true });
      await pause(page, 450);
      if ((await playBtn.textContent()) === "Play") {
        await playBtn.dispatchEvent("click");
        await pause(page, 250);
      }
    }
    const cont = page.locator("button.btn-primary", { hasText: /^Next week$|^Finish month$/ });
    await cont.waitFor({ state: "visible", timeout: 20_000 });
    await cont.click();
    await pause(page, 600);
  }
}

async function addOvertime(page) {
  const more = page.locator('button[aria-label="More overtime"]');
  if (await more.isVisible()) {
    await more.click();
    await pause(page, 350);
  }
}

async function waitForDayClock(page, timeout = 8000) {
  await page.waitForSelector("#day-clock .day-clock-cell.is-current", {
    timeout,
    state: "attached",
  });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const snapBrowser = await chromium.launch();
  const snap = await snapBrowser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "no-preference",
  });
  const shot = await snap.newPage();
  await shot.emulateMedia({ reducedMotion: "no-preference" });
  await shot.goto(BASE);
  await pause(shot, 700);

  await placeCrewIfNeeded(shot);
  await runWeek(shot);
  await waitForDayClock(shot);
  await pause(shot, 350);
  await shot.screenshot({ path: path.join(OUT, "clock-midday-running-390x844.png") });

  await shot.goto(BASE);
  await pause(shot, 700);
  await skipWeeks(shot, 2);
  let changeoverShot = false;
  for (let attempt = 0; attempt < 6 && !changeoverShot; attempt += 1) {
    await placeCrewIfNeeded(shot);
    const runVisible = await shot.locator("button.btn-primary", { hasText: "Run week" }).isVisible();
    if (!runVisible) {
      break;
    }
    await runWeek(shot);
    const sawReason = await shot
      .waitForFunction(
        () => {
          const t = document.querySelector(".day-clock-reason")?.textContent ?? "";
          return /changeover|Kit changeover|maintenance/i.test(t);
        },
        { timeout: 10_000 },
      )
      .then(() => true)
      .catch(() => false);
    if (sawReason) {
      await shot.screenshot({ path: path.join(OUT, "clock-changeover-reason-390x844.png") });
      changeoverShot = true;
      break;
    }
    await shot.locator("button", { hasText: "Fast" }).click({ force: true });
    await pause(shot, 4500);
    const cont = shot.locator("button", { hasText: "Continue" });
    if (await cont.isVisible()) {
      await cont.click();
      await pause(shot, 600);
    }
  }
  if (!changeoverShot) {
    await shot.screenshot({ path: path.join(OUT, "clock-changeover-reason-390x844.png") });
  }

  await shot.goto(BASE);
  await pause(shot, 700);
  await placeCrewIfNeeded(shot);
  await addOvertime(shot);
  await runWeek(shot);
  await waitForDayClock(shot);
  await pause(shot, 250);
  await shot
    .waitForFunction(
      () => document.querySelector(".day-clock-time.is-overtime") !== null,
      { timeout: 12000 },
    )
    .catch(() => null);
  await shot.screenshot({ path: path.join(OUT, "clock-overtime-hour-390x844.png") });

  await shot.close();
  await snap.close();
  await snapBrowser.close();

  for (const [w, h, name] of [
    [390, 844, "playback-normal-day-390x844"],
    [1440, 900, "playback-normal-day-1440x900"],
  ]) {
    const rec = await browserPage(w, h, true);
    await rec.page.goto(BASE);
    await pause(rec.page, 700);
    await placeCrewIfNeeded(rec.page);
    await runWeek(rec.page);
    await waitForDayClock(rec.page);
    await pause(rec.page, 12_000);
    const webm = await rec.page.video().path();
    await rec.context.close();
    await rec.browser.close();
    toMp4(webm, path.join(OUT, `${name}.mp4`));
  }

  const otRec = await browserPage(390, 844, true);
  await otRec.page.goto(BASE);
  await pause(otRec.page, 700);
  await placeCrewIfNeeded(otRec.page);
  await addOvertime(otRec.page);
  await runWeek(otRec.page);
  await waitForDayClock(otRec.page);
  await pause(otRec.page, 12_000);
  const otWebm = await otRec.page.video().path();
  await otRec.context.close();
  await otRec.browser.close();
  toMp4(otWebm, path.join(OUT, "playback-overtime-day-390x844.mp4"));

  console.log("playback clock capture complete");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});