import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
const candidates = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  process.env.LOCALAPPDATA + "/Google/Chrome/Application/chrome.exe"
];
const executablePath = candidates.find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto("https://general-paving.pages.dev/", { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
const r = await page.evaluate(() => {
  const pick = (sel) => {
    const el = document.querySelector(sel);
    return el ? getComputedStyle(el).textWrap : "missing";
  };
  return {
    body: getComputedStyle(document.body).textWrap,
    introP: pick(".intro__cols p"),
    specP: pick(".spec p"),
    timelineP: pick(".timeline p"),
    standfirst: pick(".standfirst"),
    scaleNote: pick(".scale__note")
  };
});
console.log(JSON.stringify(r));
await browser.close();
