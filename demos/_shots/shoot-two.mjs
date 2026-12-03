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
if (!executablePath) { console.error("no chrome"); process.exit(2); }

const targets = [
  ["maximum-tree", "https://maximum-tree-service.pages.dev/"],
  ["big-red-truck", "https://big-red-truck-company.pages.dev/"]
];

const browser = await chromium.launch({ executablePath, args: ["--no-first-run"] });
const errors = [];

for (const [name, url] of targets) {
  for (const [vp, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${name}/${vp}: ${m.text()}`); });
    page.on("pageerror", (e) => errors.push(`${name}/${vp}: ${e.message}`));
    page.on("response", (r) => { if (r.status() >= 400) errors.push(`${name}/${vp}: ${r.status()} ${r.url()}`); });

    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForTimeout(900);
    await page.addStyleTag({ content: ".reveal{opacity:1!important;transform:none!important}" });
    await page.evaluate(async () => {
      const step = window.innerHeight * 0.6;
      for (let y = 0; y < document.body.scrollHeight; y += step) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 120));
      }
      window.scrollTo(0, 0);
      await new Promise((r) => setTimeout(r, 700));
    });
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);

    await page.screenshot({ path: `demos/_shots/${name}-${vp}.png`, fullPage: true });
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log(`${name} ${vp}: height ${h}, overflow ${overflow}`);

    if (vp === "desktop") {
      await page.screenshot({ path: `demos/_shots/${name}-hero.png` });
    }
    await page.close();
  }
}

await browser.close();
console.log(errors.length ? "ERRORS:\n" + errors.join("\n") : "no console errors");
