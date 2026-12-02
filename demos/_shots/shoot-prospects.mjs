import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const candidates = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  process.env.LOCALAPPDATA + "/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe"
];
const executablePath = candidates.find((p) => p && existsSync(p));
if (!executablePath) process.exit(2);

const targets = [
  ["mts-old", "https://www.mtsllc.org/"],
  ["brtc-old", "https://www.bigredtruck.co/"]
];

const browser = await chromium.launch({ executablePath, args: ["--no-first-run"] });
for (const [name, url] of targets) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `demos/_shots/${name}-fold.png` });
  await page.screenshot({ path: `demos/_shots/${name}-full.png`, fullPage: true });
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  console.log(name, "height", h);
  await page.close();
}
await browser.close();
