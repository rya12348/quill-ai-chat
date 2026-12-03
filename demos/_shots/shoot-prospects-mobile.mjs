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
  ["mts-old-m", "https://www.mtsllc.org/"],
  ["brtc-old-m", "https://www.bigredtruck.co/"]
];

const browser = await chromium.launch({ executablePath, args: ["--no-first-run"] });
for (const [name, url] of targets) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  console.log(name, "height", h);
  const stops = [0, Math.round(h * 0.45)];
  for (let i = 0; i < stops.length; i++) {
    await page.evaluate((y) => window.scrollTo(0, y), stops[i]);
    await page.waitForTimeout(600);
    await page.screenshot({ path: `demos/_shots/${name}${i + 1}.png` });
  }
  await page.close();
}
await browser.close();
