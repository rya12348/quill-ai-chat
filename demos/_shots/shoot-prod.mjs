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
  ["maximum-tree", `https://maximum-tree-service.pages.dev/?v=${stamp}`],
  ["big-red-truck", `https://big-red-truck-company.pages.dev/?v=${stamp}`]
];

const browser = await chromium.launch({ executablePath, args: ["--no-first-run"] });
for (const [name, url] of targets) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("requestfailed", (r) => errors.push("failed " + r.url()));
  await page.goto(url, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: ".reveal{opacity:1!important;transform:none!important}" });
  await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((i) => { i.loading = "eager"; }));
  await page.waitForTimeout(1200);
  const metrics = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    height: document.documentElement.scrollHeight
  }));
  await page.screenshot({ path: `demos/_shots/${name}-prod.png`, fullPage: true });
  console.log(name, JSON.stringify(metrics), errors.length ? errors.join(" | ") : "no console errors");
  await page.close();
}
await browser.close();
