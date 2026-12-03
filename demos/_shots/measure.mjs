import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
const candidates = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  process.env.LOCALAPPDATA + "/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
];
const executablePath = candidates.find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto("https://general-paving.pages.dev/", { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
const m = await page.evaluate(() => {
  const c = document.createElement("canvas").getContext("2d");
  const t = "The last thing we lay is the blacktop.";
  const out = {};
  for (const f of ["Fraunces", "Georgia"]) {
    c.font = `400 100px ${f}`;
    out[f] = +c.measureText(t).width.toFixed(1);
  }
  out.ratio = +(out.Fraunces / out.Georgia).toFixed(4);
  out.h1 = Math.round(document.querySelector("h1").getBoundingClientRect().height);
  out.h1lines = Math.round(out.h1 / (parseFloat(getComputedStyle(document.querySelector("h1")).fontSize) * 0.9));
  return out;
});
console.log(JSON.stringify(m));
await browser.close();
