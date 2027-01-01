/**
 * Record playback demo videos at default speed only (no Fast / Slow).
 * ffmpeg re-encodes to 30fps without changing duration (-r 30 is output frame rate only).
 */
import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173/";
const OUT = "/opt/cursor/artifacts";

async function pause(page, ms) {
  await page.waitForTimeout(ms);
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

/** Measures wall-clock ms between consecutive clock text changes during playback. */
async function measureNormalHourMs(page, sampleHours = 6) {
  await page.goto(BASE);
  await pause(page, 700);
  await placeCrew(page);
  await runWeek(page);
  await page.waitForSelector(".plan-sheet.is-playback-locked", { timeout: 15_000 });

  const samples = [];
  let last = await page.locator(".day-clock-time").textContent();
  let lastAt = Date.now();

  await page.waitForFunction(
    (prev) => document.querySelector(".day-clock-time")?.textContent !== prev,
    last,
    { timeout: 15_000 },
  );

  for (let i = 0; i < sampleHours; i += 1) {
    const cur = await page.locator(".day-clock-time").textContent();
    const now = Date.now();
    if (last && cur !== last && samples.length < sampleHours) {
      samples.push(now - lastAt);
    }
    last = cur;
    lastAt = now;
    await page
      .waitForFunction(
        (prev) => document.querySelector(".day-clock-time")?.textContent !== prev,
        last,
        { timeout: 15_000 },
      )
      .catch(() => null);
  }

  const avg = samples.length
    ? samples.reduce((a, b) => a + b, 0) / samples.length
    : null;
  return { samples, avgMsPerGameHour: avg };
}

async function recordPlayback(page, w, h, seconds, outfile, withOvertime = false) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(BASE);
  await pause(page, 700);
  await placeCrew(page);
  if (withOvertime) {
    const otBtn = page.locator('button[aria-label="More overtime"]');
    if (await otBtn.isVisible()) {
      await otBtn.click();
      await pause(page, 350);
    }
  }
  await runWeek(page);
  await page.waitForSelector(".plan-sheet.is-playback-locked", { timeout: 15_000 });
  await pause(page, seconds * 1000);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const measureBrowser = await chromium.launch();
  const measurePage = await measureBrowser.newPage({ viewport: { width: 390, height: 844 } });
  await measurePage.emulateMedia({ reducedMotion: "no-preference" });
  const timing = await measureNormalHourMs(measurePage, 8);
  await measureBrowser.close();

  const specs = [
    { w: 390, h: 844, sec: 12, file: "playback-normal-day-390x844.mp4", ot: false },
    { w: 1440, h: 900, sec: 12, file: "playback-normal-day-1440x900.mp4", ot: false },
    { w: 390, h: 844, sec: 14, file: "playback-overtime-day-390x844.mp4", ot: true },
    { w: 1440, h: 900, sec: 14, file: "motion-week-playback-1440x900.mp4", ot: false },
  ];

  for (const spec of specs) {
    const browser = await chromium.launch();
    const context = await browser.newContext({
      viewport: { width: spec.w, height: spec.h },
      reducedMotion: "no-preference",
      recordVideo: { dir: OUT, size: { width: spec.w, height: spec.h } },
    });
    const page = await context.newPage();
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await recordPlayback(page, spec.w, spec.h, spec.sec, spec.file, spec.ot);
    const webm = await page.video().path();
    await context.close();
    await browser.close();
    toMp4(webm, path.join(OUT, spec.file));
  }

  console.log(
    JSON.stringify({
      playbackSpeed: "Normal (default; Fast and Slow not pressed)",
      codeDefaultMsPerDay: 650,
      measuredMsPerGameHourSamples: timing.samples,
      measuredAvgMsPerGameHour: timing.avgMsPerGameHour,
      ffmpegNote: "libx264 -r 30 output fps; no setpts or atempo — duration matches recording",
      files: specs.map((s) => path.join(OUT, s.file)),
    }),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});