import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173/";
const OUT = "/opt/cursor/artifacts";

async function pause(page, ms) {
  await page.waitForTimeout(ms);
}

async function pausePlayback(page) {
  await page.evaluate(() => {
    const btn = document.querySelector(".playback-play");
    if (btn?.textContent === "Pause") {
      btn.click();
    }
  });
  await pause(page, 250);
}

async function placeCrew(page) {
  if (await page.locator(".crew-readout.is-unassigned").isVisible()) {
    await page.locator('button[aria-label="Move one person to mold"]').click();
    await pause(page, 400);
  }
}

async function runWeek(page) {
  await page.locator("button.btn-primary", { hasText: "Run week" }).click({ force: true });
  await pause(page, 700);
}

function toMp4(webmPath, mp4Path) {
  execSync(
    `ffmpeg -y -i "${webmPath}" -c:v libx264 -r 30 -pix_fmt yuv420p -movflags +faststart "${mp4Path}"`,
    { stdio: "ignore" },
  );
  fs.unlinkSync(webmPath);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await page.goto(BASE);
  await pause(page, 700);
  await placeCrew(page);
  await runWeek(page);
  await page.waitForFunction(
    () => document.querySelector(".day-clock-time")?.textContent === "Tue 2:00 PM",
    { timeout: 90_000 },
  );
  await pausePlayback(page);
  await page.screenshot({ path: path.join(OUT, "clock-midday-running-390x844.png") });

  execSync("node scripts/capture-changeover.mjs", { stdio: "inherit" });

  await page.goto(BASE);
  await pause(page, 700);
  await placeCrew(page);
  const otBtn = page.locator('button[aria-label="More overtime"]');
  if (await otBtn.isVisible()) {
    await otBtn.click();
    await pause(page, 350);
  }
  await runWeek(page);
  await page.waitForSelector(".plan-sheet.is-playback-locked", { timeout: 15_000 });
  await page.getByRole("button", { name: "Slow", exact: true }).click({ force: true });
  await page.waitForFunction(
    () =>
      Boolean(
        document.querySelector(".day-clock-time.is-overtime") &&
          document.querySelector(".day-clock-cell.is-overtime-hour.is-current"),
      ),
    { timeout: 120_000 },
  );
  await pausePlayback(page);
  await page.screenshot({ path: path.join(OUT, "clock-overtime-hour-390x844.png") });

  await browser.close();

  const rec = await chromium.launch();
  const ctx = await rec.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "no-preference",
    recordVideo: { dir: OUT, size: { width: 1440, height: 900 } },
  });
  const desk = await ctx.newPage();
  await desk.emulateMedia({ reducedMotion: "no-preference" });
  await desk.goto(BASE);
  await pause(desk, 700);
  await placeCrew(desk);
  await runWeek(desk);
  await pause(desk, 14_000);
  const webm = await desk.video().path();
  await ctx.close();
  await rec.close();
  toMp4(webm, path.join(OUT, "playback-normal-day-1440x900.mp4"));

  const mob = await chromium.launch();
  const mctx = await mob.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: "no-preference",
    recordVideo: { dir: OUT, size: { width: 390, height: 844 } },
  });
  const mpage = await mctx.newPage();
  await mpage.emulateMedia({ reducedMotion: "no-preference" });
  await mpage.goto(BASE);
  await pause(mpage, 700);
  await placeCrew(mpage);
  for (let c = 0; c < 3; c += 1) {
    await mpage.locator('button[aria-label="Make more kits"]').click();
    await pause(mpage, 320);
  }
  await mpage.locator('button[aria-label="Move one person to pack"]').click();
  await pause(mpage, 400);
  await mpage.locator('button[aria-label="Move one person to pack"]').click();
  await pause(mpage, 450);
  await mpage.locator('button[aria-label="Move one person to mold"]').click();
  await pause(mpage, 500);
  const mwebm = await mpage.video().path();
  await mctx.close();
  await mob.close();
  toMp4(mwebm, path.join(OUT, "motion-plan-controls-390x844.mp4"));

  console.log(JSON.stringify({ ok: true }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});