/**
 * Record playback demo videos at default Normal speed only (no Fast / Slow).
 * Waits for one full simulated day to finish; ffmpeg does not change duration.
 */
import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173/";
const OUT = "/opt/cursor/artifacts";
const NORMAL_MS_PER_HOUR = 1000;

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

/** One simulated day at Normal (not the full week). */
async function waitForOneDay(page, regularHours, overtimeHours) {
  await page.waitForSelector(".plan-sheet.is-playback-locked", { timeout: 15_000 });
  const ticks = regularHours + overtimeHours;
  await pause(page, ticks * NORMAL_MS_PER_HOUR + 600);
}

/** Measures wall-clock ms between consecutive clock text changes during Normal playback. */
async function measureNormalHourMs(page, sampleHours = 8) {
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
    { timeout: 20_000 },
  );

  for (let i = 0; i < sampleHours + 2; i += 1) {
    const cur = await page.locator(".day-clock-time").textContent();
    const now = Date.now();
    if (last && cur !== last && samples.length < sampleHours) {
      samples.push(now - lastAt);
    }
    last = cur;
    lastAt = now;
    if (samples.length >= sampleHours) {
      break;
    }
    await page
      .waitForFunction(
        (prev) => document.querySelector(".day-clock-time")?.textContent !== prev,
        last,
        { timeout: 20_000 },
      )
      .catch(() => null);
  }

  const trimmed = samples.length > 1 ? samples.slice(1) : samples;
  const avg = trimmed.length
    ? trimmed.reduce((a, b) => a + b, 0) / trimmed.length
    : null;
  return { samples: trimmed, avgMsPerGameHour: avg };
}

async function recordOneDay(page, withOvertime, outfile) {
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
  const otHours = withOvertime ? 2 : 0;
  await runWeek(page);
  await waitForOneDay(page, 8, otHours);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const measureBrowser = await chromium.launch();
  const measurePage = await measureBrowser.newPage({ viewport: { width: 390, height: 844 } });
  await measurePage.emulateMedia({ reducedMotion: "no-preference" });
  const timing = await measureNormalHourMs(measurePage, 8);
  await measureBrowser.close();

  const specs = [
    { w: 390, h: 844, file: "playback-normal-day-390x844.mp4", ot: false },
    { w: 390, h: 844, file: "playback-overtime-day-390x844.mp4", ot: true },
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
    await recordOneDay(page, spec.ot, spec.file);
    const webm = await page.video().path();
    await context.close();
    await browser.close();
    toMp4(webm, path.join(OUT, spec.file));
  }

  console.log(
    JSON.stringify({
      playbackSpeed: "Normal (default msPerHour 1000; Fast and Slow not pressed)",
      codeMsPerGameHour: NORMAL_MS_PER_HOUR,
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