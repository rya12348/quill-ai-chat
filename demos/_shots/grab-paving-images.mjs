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
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
await page.goto("https://www.generalpavingct.net/", { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
await page.waitForTimeout(2500);

const urls = await page.evaluate(() => {
  const out = new Set();
  document.querySelectorAll("img").forEach((i) => {
    if (i.currentSrc) out.add(i.currentSrc);
    if (i.src) out.add(i.src);
  });
  document.querySelectorAll("*").forEach((el) => {
    const bg = getComputedStyle(el).backgroundImage;
    if (bg && bg.includes("url(")) {
      out.add(bg.slice(bg.indexOf("url(") + 4, bg.lastIndexOf(")")));
    }
  });
  return [...out];
});

console.log(urls.filter((u) => /\.(jpe?g|png|webp)/i.test(u.split("?")[0]) || u.includes("isteam")).join("\n"));
await browser.close();
