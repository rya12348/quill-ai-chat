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
for (const url of ["https://www.generalpavingct.net/"]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(url, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(2000);
  const text = await page.evaluate(() => document.body.innerText.replace(/\n{2,}/g, "\n").slice(0, 1600));
  const imgs = await page.evaluate(() =>
    Array.from(document.images)
      .filter((i) => i.naturalWidth > 120)
      .map((i) => `${i.naturalWidth}x${i.naturalHeight} ${i.currentSrc.split("/").pop().split("?")[0]}`)
  );
  const mail = await page.evaluate(() => Array.from(document.querySelectorAll("a[href^=mailto]")).map((a) => a.href));
  console.log("====", url);
  console.log(text);
  console.log("--- images ---");
  console.log([...new Set(imgs)].join("\n"));
  console.log("--- mailto ---");
  console.log(mail.join("\n"));
  await page.screenshot({ path: "demos/_shots/general-paving-full.png", fullPage: true });
  await page.close();
}
await browser.close();
