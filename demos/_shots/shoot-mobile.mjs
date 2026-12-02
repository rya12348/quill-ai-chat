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

const stamp = Date.now();
const targets = [
  ["maximum-tree", `https://9b740e17.maximum-tree-service.pages.dev/?v=${stamp}`],
  ["big-red-truck", `https://0def1849.big-red-truck-company.pages.dev/?v=${stamp}`]
];

const browser = await chromium.launch({ executablePath, args: ["--no-first-run"] });
for (const [name, url] of targets) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: ".reveal{opacity:1!important;transform:none!important}" });
  await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((i) => { i.loading = "eager"; }));
  await page.waitForTimeout(900);
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const stops = [0, Math.round(total * 0.42), Math.round(total * 0.78)];
  stops.forEach((y, i) => {});
  for (let i = 0; i < stops.length; i++) {
    await page.evaluate((y) => window.scrollTo(0, y), stops[i]);
    await page.waitForTimeout(700);
    await page.screenshot({ path: `demos/_shots/${name}-m${i + 1}.png` });
  }
  console.log(name, "mobile height", total);
  await page.close();
}
await browser.close();
