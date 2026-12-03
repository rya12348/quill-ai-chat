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

const browser = await chromium.launch({ executablePath, args: ["--no-first-run"] });
for (const url of ["https://www.mtsllc.org/", "https://www.bigredtruck.co/"]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const text = await page.evaluate(() => document.body.innerText.replace(/\n{2,}/g, "\n").slice(0, 1400));
  const imgs = await page.evaluate(() =>
    Array.from(document.images)
      .filter((i) => i.naturalWidth > 80)
      .map((i) => {
        const r = i.getBoundingClientRect();
        return `${Math.round(r.top + window.scrollY)}px ${i.naturalWidth}x${i.naturalHeight} ${i.currentSrc.split("/").pop().split("?")[0]}`;
      })
  );
  console.log(`\n================ ${url}`);
  console.log(text);
  console.log("--- images ---");
  console.log(imgs.join("\n"));
  await page.close();
}
await browser.close();
