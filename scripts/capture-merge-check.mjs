import { chromium } from "playwright";
import fs from "node:fs";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:4173/";
const OUT = "/opt/cursor/artifacts";

async function pause(page, ms) {
  await page.waitForTimeout(ms);
}

async function startFresh(page) {
  await page.goto(BASE);
  await pause(page, 800);
  await page.getByRole("button", { name: "Start month", exact: true }).click();
  await pause(page, 600);
}

async function runMidPlayback(page, outfile) {
  if (await page.locator(".crew-readout.is-unassigned").isVisible()) {
    await page.locator('button[aria-label="Move one person to mold"]').click();
    await pause(page, 400);
  }
  await page.locator("button.btn-primary", { hasText: "Run week" }).click({ force: true });
  await page.waitForSelector(".plan-sheet.is-playback-locked", { timeout: 15_000 });
  await pause(page, 2500);
  await page.screenshot({ path: outfile });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await startFresh(mobile);
  await mobile.screenshot({ path: `${OUT}/merge-check-plan-sheet-390x844.png` });
  await runMidPlayback(mobile, `${OUT}/merge-check-mid-playback-390x844.png`);
  await mobile.close();

  const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await startFresh(desk);
  await runMidPlayback(desk, `${OUT}/merge-check-mid-playback-1440x900.png`);
  await desk.close();

  await browser.close();
  console.log(
    JSON.stringify({
      files: [
        `${OUT}/merge-check-plan-sheet-390x844.png`,
        `${OUT}/merge-check-mid-playback-390x844.png`,
        `${OUT}/merge-check-mid-playback-1440x900.png`,
      ],
    }),
  );
}

main();