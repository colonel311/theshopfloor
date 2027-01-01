import { chromium } from "playwright";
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

async function pickEventButton(page, nameRe) {
  const layer = page.locator(".event-modal-layer");
  if (!(await layer.isVisible({ timeout: 2000 }).catch(() => false))) {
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

async function dismissEventModals(page) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const layer = page.locator(".event-modal-layer");
    if (!(await layer.isVisible().catch(() => false))) {
      return;
    }
    const choice = layer.locator("button.event-choice").first();
    if (await choice.isVisible().catch(() => false)) {
      await choice.click();
      await pause(page, 700);
      continue;
    }
    const close = layer.locator(".event-modal-close");
    if (await close.isVisible().catch(() => false)) {
      await close.click({ force: true });
      await pause(page, 400);
    }
  }
}

async function finishWeekFast(page) {
  await placeCrew(page);
  await runWeek(page);
  await pause(page, 500);
  const cont = page.locator(".review-panel button.btn-primary");
  for (let day = 0; day < 10; day += 1) {
    if (await cont.isVisible()) {
      break;
    }
    await page.locator("button", { hasText: "Fast" }).click({ force: true });
    await pause(page, 500);
    const playLabel = await page.locator(".playback-play").textContent();
    if (playLabel === "Play") {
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

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(BASE);
  await pause(page, 700);

  await finishWeekFast(page);
  await finishWeekFast(page);
  await pickEventButton(page, /Outsource retail kitting/i);
  await finishWeekFast(page);
  await pickEventButton(page, /Short alternating batches/i);
  await pickEventButton(page, /Scrap defects fast/i);
  await dismissEventModals(page);

  await placeCrew(page);
  await runWeek(page);
  await pause(page, 400);
  await dismissEventModals(page);
  await page.getByRole("button", { name: "Slow", exact: true }).click({ force: true });

  const ok = await page
    .waitForFunction(
      () => /Kit changeover/i.test(document.querySelector(".day-clock-reason")?.textContent ?? ""),
      { timeout: 120_000 },
    )
    .then(() => true)
    .catch(() => false);
  await page.evaluate(() => {
    const btn = document.querySelector(".playback-play");
    if (btn?.textContent === "Pause") {
      btn.click();
    }
  });
  await pause(page, 250);
  await page.screenshot({ path: path.join(OUT, "clock-changeover-reason-390x844.png") });
  await browser.close();
  console.log(JSON.stringify({ changeoverShot: ok }));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});