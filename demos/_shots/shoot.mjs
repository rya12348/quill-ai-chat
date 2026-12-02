import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const candidates = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  process.env.LOCALAPPDATA + "/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe"
];

const executablePath = candidates.find((path) => path && existsSync(path));
if (!executablePath) {
  console.error("no chrome found");
  process.exit(2);
}

const url = process.argv[2] || "http://127.0.0.1:5199/";
const browser = await chromium.launch({ executablePath, args: ["--no-first-run"] });
const errors = [];

for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(`${name}: ${msg.text()}`); });
  page.on("pageerror", (err) => errors.push(`${name}: ${err.message}`));
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `demos/_shots/final-${name}.png`, fullPage: true });
  const height2 = await page.evaluate(() => document.documentElement.scrollHeight);
  console.log(name, "height", height2);
  if (name === "desktop") {
    for (const sel of ["hero", "band", "story", "visit"]) {
      const el = page.locator(`.${sel}`).first();
      if (await el.count()) {
        await el.scrollIntoViewIfNeeded();
        await page.waitForTimeout(1500);
        await el.screenshot({ path: `demos/_shots/el-${sel}.png` });
      }
    }
    await page.evaluate(() => document.querySelector("#visit").scrollIntoView({ block: "start" }));
    await page.waitForTimeout(3500);
    await page.screenshot({ path: "demos/_shots/final-visit.png" });
  }
  await page.close();
}

await browser.close();
console.log(errors.length ? "console errors:\n" + errors.join("\n") : "no console errors");
