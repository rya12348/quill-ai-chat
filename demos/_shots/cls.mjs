import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const candidates = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  process.env.LOCALAPPDATA + "/Google/Chrome/Application/chrome.exe"
];
const executablePath = candidates.find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.addInitScript(() => {
  window.__shifts = [];
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) {
      if (e.hadRecentInput) continue;
      window.__shifts.push({
        v: +e.value.toFixed(4),
        t: Math.round(e.startTime),
        src: (e.sources || []).map((s) => (s.node ? (s.node.className || s.node.tagName) : "?"))
      });
    }
  }).observe({ type: "layout-shift", buffered: true });
});
await page.goto("https://general-paving.pages.dev/", { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(1500);
const r = await page.evaluate(() => {
  const h1 = document.querySelector("h1");
  const cs = getComputedStyle(h1);
  const range = document.createRange();
  range.selectNodeContents(h1);
  const rects = [...range.getClientRects()].map((x) => Math.round(x.width));
  return {
    shifts: window.__shifts,
    fontSize: cs.fontSize,
    h1w: Math.round(h1.getBoundingClientRect().width),
    h1h: Math.round(h1.getBoundingClientRect().height),
    lineCount: Math.round(h1.getBoundingClientRect().height / (parseFloat(cs.fontSize) * 0.9)),
    lineWidths: rects,
    coverH: Math.round(document.querySelector(".cover").getBoundingClientRect().height)
  };
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
