import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const candidates = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  process.env.LOCALAPPDATA + "/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe"
];

const executablePath = candidates.find((path) => path && existsSync(path));
if (!executablePath) {
  console.error("no chrome found");
  process.exit(2);
}

const url = process.argv[2] || "http://127.0.0.1:5201/";
const browser = await chromium.launch({ executablePath, args: ["--no-first-run"] });
const errors = [];

for (const [name, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(`${name}: ${msg.text()}`); });
  page.on("pageerror", (err) => errors.push(`${name}: ${err.message}`));
  page.on("response", (res) => {
    if (res.status() >= 400) errors.push(`${name}: ${res.status()} ${res.url()}`);
  });
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);

  // Captures should not depend on scroll-triggered reveals.
  await page.addStyleTag({ content: ".reveal{opacity:1!important;transform:none!important}" });
  await page.evaluate(() => {
    document.querySelectorAll("img[loading=lazy]").forEach((img) => { img.loading = "eager"; });
  });

  // Walk the page so lazy images load.
  await page.evaluate(async () => {
    const step = window.innerHeight * 0.6;
    for (let y = 0; y < document.body.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
    await new Promise((r) => setTimeout(r, 800));
  });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);

  await page.screenshot({ path: `demos/_shots/g-${name}.png`, fullPage: true });
  const pageHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(name, "height", pageHeight, "overflow", overflow);

  if (name === "desktop") {
    for (const sel of ["hero", "services", "work", "about", "visit", "site-foot"]) {
      const el = page.locator(`.${sel}`).first();
      if (await el.count()) {
        await el.scrollIntoViewIfNeeded();
        await page.waitForTimeout(700);
        await el.screenshot({ path: `demos/_shots/g-${sel}.png` });
      }
    }
    await page.evaluate(() => document.querySelector("#contact").scrollIntoView({ block: "start" }));
    await page.waitForTimeout(3000);
    await page.screenshot({ path: "demos/_shots/g-visit-viewport.png" });
  }
  await page.close();
}

await browser.close();
console.log(errors.length ? "errors:\n" + errors.join("\n") : "no console errors");