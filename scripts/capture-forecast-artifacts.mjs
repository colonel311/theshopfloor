import { chromium } from "playwright";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.BASE_URL ?? "http://127.0.0.1:5173/";
const OUT = "/opt/cursor/artifacts";

function toMp4(webmPath, mp4Path) {
  execSync(
    `ffmpeg -y -i "${webmPath}" -c:v libx264 -pix_fmt yuv420p -movflags +faststart "${mp4Path}"`,
    { stdio: "ignore" },
  );
  fs.unlinkSync(webmPath);
}

async function pause(page, ms) {
  await page.waitForTimeout(ms);
}

async function tap(page, selector) {
  await page.locator(selector).click();
  await pause(page, 450);
}

async function shot(page, file, w, h, after) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto(BASE);
  await pause(page, 700);
  if (after) {
    await after(page);
  }
  await pause(page, 400);
  await page.screenshot({ path: path.join(OUT, file) });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();

  await shot(page, "forecast-crew-unassigned-390x844.png", 390, 844, null);
  await shot(page, "forecast-crew-unassigned-1440x900.png", 1440, 900, null);

  await shot(page, "forecast-short-390x844.png", 390, 844, async (p) => {
    await p.locator('button[aria-label="Move one person to mold"]').click();
    await pause(p, 300);
    for (let i = 0; i < 6; i += 1) {
      await p.locator('button[aria-label="Make more kits"]').click();
      await pause(p, 200);
    }
  });

  await shot(page, "forecast-short-1440x900.png", 1440, 900, async (p) => {
    await p.locator('button[aria-label="Move one person to mold"]').click();
    await pause(p, 300);
    for (let i = 0; i < 6; i += 1) {
      await p.locator('button[aria-label="Make more kits"]').click();
      await pause(p, 200);
    }
  });

  await shot(page, "forecast-on-time-390x844.png", 390, 844, async (p) => {
    await p.locator('button[aria-label="Move one person to mold"]').click();
    await pause(p, 300);
    await p.locator('button[aria-label="Move one person to mold"]').click();
    await pause(p, 300);
  });

  await shot(page, "forecast-on-time-1440x900.png", 1440, 900, async (p) => {
    await p.locator('button[aria-label="Move one person to mold"]').click();
    await pause(p, 300);
    await p.locator('button[aria-label="Move one person to mold"]').click();
    await pause(p, 300);
  });

  await page.close();

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    recordVideo: { dir: OUT, size: { width: 390, height: 844 } },
  });
  const vpage = await context.newPage();
  await vpage.goto(BASE);
  await pause(vpage, 700);
  await vpage.locator('button[aria-label="Move one person to mold"]').click();
  await pause(vpage, 400);
  await tap(vpage, 'button[aria-label="Make more kits"]');
  await tap(vpage, 'button[aria-label="Make more kits"]');
  await tap(vpage, 'button[aria-label="Move one person to pack"]');
  await tap(vpage, 'button[aria-label="Move one person to mold"]');
  await pause(vpage, 600);
  const webm = await vpage.video().path();
  await context.close();
  await browser.close();
  toMp4(webm, path.join(OUT, "forecast-outcome-taps-390x844.mp4"));
  console.log("forecast artifacts done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});