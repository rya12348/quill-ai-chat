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

const base = process.argv[2] || "https://general-paving.pages.dev/";
const browser = await chromium.launch({ executablePath, args: ["--no-first-run"] });

for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("requestfailed", (r) => errors.push("failed " + r.url()));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.addStyleTag({ content: ".reveal{opacity:1!important;transform:none!important}" });
  await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((i) => { i.loading = "eager"; }));
  await page.waitForTimeout(1200);
  const m = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    height: document.documentElement.scrollHeight
  }));
  console.log(name, JSON.stringify(m), errors.length ? errors.join(" | ") : "no console errors");
  if (name === "desktop") {
    await page.screenshot({ path: "demos/_shots/gp-desktop.png", fullPage: true });
  } else {
    const h = m.height;
    for (const [i, y] of [0, Math.round(h * 0.36), Math.round(h * 0.7)].entries()) {
      await page.evaluate((yy) => window.scrollTo(0, yy), y);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `demos/_shots/gp-m${i + 1}.png` });
    }
  }
  await page.close();
}
await browser.close();
