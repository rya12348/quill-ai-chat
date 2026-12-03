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
await page.goto("https://general-paving.pages.dev/", { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
const r = await page.evaluate(() => {
  const c = document.createElement("canvas").getContext("2d");
  const t = "The last thing we lay is the blacktop.";
  const w = {};
  for (const f of ["Fraunces", "Georgia", "Times New Roman", "Cambria", "Constantia", "Palatino Linotype", "Book Antiqua", "Sitka Text", "Sitka Display", "Baskerville"]) {
    c.font = `400 100px "${f}"`;
    w[f] = +c.measureText(t).width.toFixed(1);
  }
  const base = w["Fraunces"];
  const ratios = {};
  for (const k of Object.keys(w)) ratios[k] = +(base / w[k]).toFixed(3);
  return { w, ratios, fallbackLoaded: document.fonts.check('100px "Fraunces Fallback"') };
});
console.log(JSON.stringify(r, null, 1));
await browser.close();
