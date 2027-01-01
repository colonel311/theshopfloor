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

async function finishWeekFast(page) {
  await placeCrew(page);
  await runWeek(page);
  await pause(page, 500);
  const cont = page.locator(".review-panel button.btn-primary");
  const playBtn = page.locator(".playback-play");
  for (let day = 0; day < 10; day += 1) {
    if (await cont.isVisible()) {
      break;
    }
    await page.locator("button", { hasText: "Fast" }).click({ force: true });
    await pause(page, 500);
    if ((await playBtn.textContent()) === "Play") {
      await page.evaluate(() => {
        document.querySelector(".playback-play")?.click();
      });
      await pause(page, 250);
    }
  }
  await cont.waitFor({ state: "visible", timeout: 25_000 });
  await cont.click({ force: true });
  await pause(page, 700);
}

async function pickEventButton(page, nameRe) {
  const layer = page.locator(".event-modal-layer");
  if (!(await layer.isVisible({ timeout: 1500 }).catch(() => false))) {
    return false;
  }
  const btn = layer.getByRole("button", { name: nameRe });
  if (await btn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await btn.click();
    await pause(page, 700);
    return true;
  }
  return false;
}

/** Week 3 packaging, then week 4 short alternating batches (seed 7 default). */
async function advanceToShortBatchWeek(page) {
  await finishWeekFast(page);
  await finishWeekFast(page);
  await pickEventButton(
    page,
    /Outsource retail kitting|Dedicated pack bench|Pack inline/i,
  );
  await finishWeekFast(page);
  await pickEventButton(page, /Short alternating batches/i);
  await pickEventButton(page, /Scrap defects fast|Rework loop first|Slow inspection/i);
}

async function waitForChangeoverReason(page, timeoutMs = 120_000) {
  return page
    .waitForFunction(
      () => {
        const reason = document.querySelector(".day-clock-reason")?.textContent ?? "";
        if (/Kit changeover/i.test(reason)) {
          return true;
        }
        const current = document.querySelector(".day-clock-cell.is-current");
        if (!current) {
          return false;
        }
        return current.classList.contains("is-slow-amber");
      },
      { timeout: timeoutMs },
    )
    .then(() => true)
    .catch(() => false);
}

async function browserPage(w, h, record = false) {
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: w, height: h },
    reducedMotion: "no-preference",
    ...(record ? { recordVideo: { dir: OUT, size: { width: w, height: h } } } : {}),
  });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  return { browser, context, page };
}

async function screenshot(page, file, w, h, setup) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(BASE);
  await pause(page, 700);
  if (setup) {
    await setup(page);
  }
  await pause(page, 400);
  await page.screenshot({ path: path.join(OUT, file) });
}

async function extractFrames(mp4, prefix, seconds) {
  const out = [];
  for (const sec of seconds) {
    const file = path.join(OUT, `${prefix}-frame-${sec}s.png`);
    execSync(
      `ffmpeg -y -ss ${sec} -i "${mp4}" -frames:v 1 "${file}"`,
      { stdio: "ignore" },
    );
    out.push(file);
  }
  return out;
}

async function readMake(page) {
  return readLeadingInt(
    await page.locator(".plan-stepper-value").first().innerText(),
  );
}

async function readForecastShip(page) {
  return readLeadingInt(await page.locator(".plan-outcome-ships-num").innerText());
}

function readLeadingInt(text) {
  const m = text.match(/-?\d+/);
  return m ? Number.parseInt(m[0], 10) : null;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const skipSnap = process.env.SKIP_SNAP === "1";

  if (!skipSnap) {
  const snap = await browserPage(390, 844);
  await snap.page.goto(BASE);
  await pause(snap.page, 700);

  await screenshot(snap.page, "plan-sheet-390x844.png", 390, 844, placeCrew);
  await screenshot(snap.page, "plan-sheet-1440x900.png", 1440, 900, placeCrew);

  await snap.page.goto(BASE);
  await pause(snap.page, 700);
  await placeCrew(snap.page);
  for (let i = 0; i < 2; i += 1) {
    await snap.page.locator('button[aria-label="Make more kits"]').click();
    await pause(snap.page, 120);
  }
  await snap.page.locator('button[aria-label="Move one person to pack"]').click();
  await pause(snap.page, 120);
  await snap.page.locator('button[aria-label="Move one person to pack"]').click();
  await snap.page.screenshot({ path: path.join(OUT, "forecast-short-390x844.png") });

  await snap.page.goto(BASE);
  await pause(snap.page, 700);
  await placeCrew(snap.page);
  await runWeek(snap.page);
  await snap.page.waitForFunction(
    () => document.querySelector(".day-clock-time")?.textContent === "Tue 2:00 PM",
    { timeout: 55_000 },
  );
  await pause(snap.page, 350);
  await snap.page.screenshot({ path: path.join(OUT, "clock-midday-running-390x844.png") });

  await snap.page.setViewportSize({ width: 1440, height: 900 });
  await snap.page.goto(BASE);
  await pause(snap.page, 700);
  await placeCrew(snap.page);
  await runWeek(snap.page);
  await snap.page.waitForFunction(
    () => (document.querySelector(".day-clock-time")?.textContent ?? "").includes("12:00 PM"),
    { timeout: 25_000 },
  );
  await pause(snap.page, 350);
  await snap.page.screenshot({ path: path.join(OUT, "clock-midday-running-1440x900.png") });

  await snap.page.setViewportSize({ width: 390, height: 844 });
  await snap.page.goto(BASE);
  await pause(snap.page, 700);
  await placeCrew(snap.page);
  const otBtn = snap.page.locator('button[aria-label="More overtime"]');
  if (await otBtn.isVisible()) {
    await otBtn.click();
    await pause(snap.page, 350);
  }
  await runWeek(snap.page);
  await snap.page
    .waitForFunction(
      () => {
        const clock = document.querySelector(".day-clock-time");
        if (!clock?.classList.contains("is-overtime")) {
          return false;
        }
        return Boolean(document.querySelector(".day-clock-cell.is-overtime-hour.is-current"));
      },
      { timeout: 90_000 },
    )
    .catch(() => null);
  await pause(snap.page, 500);
  await snap.page.screenshot({ path: path.join(OUT, "clock-overtime-hour-390x844.png") });

  await snap.context.close();
  await snap.browser.close();
  }

  let changeoverShot = false;
  try {
    const out = execSync("node scripts/capture-changeover.mjs", { encoding: "utf8" }).trim();
    const parsed = JSON.parse(out.split("\n").pop());
    changeoverShot = Boolean(parsed.changeoverShot);
  } catch {
    changeoverShot = false;
  }

  const v1 = await browserPage(390, 844, true);
  await v1.page.goto(BASE);
  await pause(v1.page, 700);
  await placeCrew(v1.page);
  for (let c = 0; c < 5; c += 1) {
    await v1.page.locator('button[aria-label="Make more kits"]').click();
    await pause(v1.page, 350);
  }
  await v1.page.locator('button[aria-label="Order more resin"]').click();
  await pause(v1.page, 350);
  await v1.page.locator('button[aria-label="More overtime"]').click().catch(() => null);
  await v1.page.locator('button[aria-label="Move one person to pack"]').click();
  await pause(v1.page, 400);
  await v1.page.locator('button[aria-label="Move one person to pack"]').click();
  await pause(v1.page, 450);
  await v1.page.locator('button[aria-label="Move one person to mold"]').click();
  await pause(v1.page, 450);
  const w1 = await v1.page.video().path();
  await v1.context.close();
  await v1.browser.close();
  toMp4(w1, path.join(OUT, "motion-plan-controls-390x844.mp4"));

  const v2 = await browserPage(390, 844, true);
  await v2.page.goto(BASE);
  await pause(v2.page, 700);
  await placeCrew(v2.page);
  for (let i = 0; i < 2; i += 1) {
    await v2.page.locator('button[aria-label="Make more kits"]').click();
    await pause(v2.page, 450);
  }
  await v2.page.locator('button[aria-label="Move one person to pack"]').click();
  await pause(v2.page, 450);
  await v2.page.locator('button[aria-label="Move one person to mold"]').click();
  await pause(v2.page, 450);
  const w2 = await v2.page.video().path();
  await v2.context.close();
  await v2.browser.close();
  toMp4(w2, path.join(OUT, "forecast-outcome-taps-390x844.mp4"));

  const v3 = await browserPage(390, 844, true);
  await v3.page.goto(BASE);
  await pause(v3.page, 700);
  await placeCrew(v3.page);
  await runWeek(v3.page);
  await pause(v3.page, 800);
  const w3 = await v3.page.video().path();
  await v3.context.close();
  await v3.browser.close();
  toMp4(w3, path.join(OUT, "motion-event-runweek-390x844.mp4"));

  const v4 = await browserPage(1440, 900, true);
  await v4.page.goto(BASE);
  await pause(v4.page, 700);
  await placeCrew(v4.page);
  await runWeek(v4.page);
  await pause(v4.page, 14_000);
  const w4 = await v4.page.video().path();
  await v4.context.close();
  await v4.browser.close();
  toMp4(w4, path.join(OUT, "motion-week-playback-1440x900.mp4"));

  const v5 = await browserPage(390, 844, true);
  await v5.page.goto(BASE);
  await pause(v5.page, 700);
  await placeCrew(v5.page);
  await runWeek(v5.page);
  await pause(v5.page, 14_000);
  const w5 = await v5.page.video().path();
  await v5.context.close();
  await v5.browser.close();
  toMp4(w5, path.join(OUT, "playback-normal-day-390x844.mp4"));

  const v6 = await browserPage(1440, 900, true);
  await v6.page.goto(BASE);
  await pause(v6.page, 700);
  await placeCrew(v6.page);
  await runWeek(v6.page);
  await pause(v6.page, 14_000);
  const w6 = await v6.page.video().path();
  await v6.context.close();
  await v6.browser.close();
  toMp4(w6, path.join(OUT, "playback-normal-day-1440x900.mp4"));

  const v7 = await browserPage(390, 844, true);
  await v7.page.goto(BASE);
  await pause(v7.page, 700);
  await placeCrew(v7.page);
  await v7.page.locator('button[aria-label="More overtime"]').click().catch(() => null);
  await runWeek(v7.page);
  await pause(v7.page, 14_000);
  const w7 = await v7.page.video().path();
  await v7.context.close();
  await v7.browser.close();
  toMp4(w7, path.join(OUT, "playback-overtime-day-390x844.mp4"));

  const planFrames = await extractFrames(
    path.join(OUT, "motion-plan-controls-390x844.mp4"),
    "motion-plan-controls",
    [1.05, 1.15, 1.25, 1.35, 1.5],
  );
  const forecastFrames = await extractFrames(
    path.join(OUT, "forecast-outcome-taps-390x844.mp4"),
    "forecast-outcome-taps",
    [2.5, 3.0, 3.25, 3.5, 3.75, 4.0],
  );

  const probe = await browserPage(390, 844);
  await probe.page.goto(BASE);
  await pause(probe.page, 700);
  await placeCrew(probe.page);
  const makeProbe = [];
  for (let i = 0; i < 3; i += 1) {
    await probe.page.locator('button[aria-label="Make more kits"]').click();
    await pause(probe.page, 150);
    makeProbe.push(await readMake(probe.page));
  }
  const forecastProbe = [];
  await probe.page.goto(BASE);
  await pause(probe.page, 700);
  await placeCrew(probe.page);
  for (let i = 0; i < 2; i += 1) {
    await probe.page.locator('button[aria-label="Make more kits"]').click();
    await pause(probe.page, 200);
  }
  await probe.page.locator('button[aria-label="Move one person to pack"]').click();
  for (let t = 0; t < 10; t += 1) {
    await pause(probe.page, 100);
    forecastProbe.push(await readForecastShip(probe.page));
  }
  await probe.context.close();
  await probe.browser.close();

  console.log(
    JSON.stringify({
      makeMidTweenProbeMs150: makeProbe,
      forecastProbeMs100: forecastProbe,
      planControlFrames: planFrames,
      forecastFrames,
      changeoverShot,
    }),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});