import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "general-paving");
const OUT = HERE;
const PORT = 8129;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml"
};

const server = createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p === "/") p = "/index.html";
    const file = normalize(join(ROOT, p));
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("no");
  }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const candidates = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  process.env.LOCALAPPDATA + "/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe"
];
const executablePath = candidates.find((p) => p && existsSync(p));
if (!executablePath) { console.error("no browser"); process.exit(2); }

const browser = await chromium.launch({ executablePath, args: ["--no-first-run"] });
const base = `http://127.0.0.1:${PORT}/`;
const shots = [];

async function make(width, height, scale) {
  return browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
}

/* --- desktop --- */
{
  const page = await make(1440, 900, 1);
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("requestfailed", (r) => errors.push("failed " + r.url()));
  await page.goto(base, { waitUntil: "networkidle" });
  await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((i) => { i.loading = "eager"; }));
  await page.waitForTimeout(1500);

  const info = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    height: document.documentElement.scrollHeight,
    h1: getComputedStyle(document.querySelector("h1")).fontSize,
    h1family: getComputedStyle(document.querySelector("h1")).fontFamily,
    bodyFont: getComputedStyle(document.body).fontFamily,
    bandHeights: [...document.querySelectorAll(".band")].map((b) => Math.round(b.getBoundingClientRect().height)),
    scaleMarks: [...document.querySelectorAll(".scale__mark")].map((m) => {
      const b = m.querySelector("b").getBoundingClientRect();
      const t = m.getBoundingClientRect();
      return [m.querySelector("b").textContent, Math.round(b.bottom), Math.round(t.top), b.bottom < t.top];
    }),
    images: [...performance.getEntriesByType("resource")]
      .filter((e) => e.name.includes("/img/"))
      .map((e) => e.name.split("/").pop() + ":" + Math.round(e.transferSize / 1024) + "k"),
    totalKB: Math.round([...performance.getEntriesByType("resource")].reduce((a, e) => a + e.transferSize, 0) / 1024)
  }));
  console.log("DESKTOP", JSON.stringify(info), errors.length ? "ERRORS: " + errors.join(" | ") : "no console errors");

  await page.screenshot({ path: `${OUT}/n-cover.jpg`, type: "jpeg", quality: 84 });

  for (const [name, sel] of [["section", "#section"], ["work", "#work"], ["services", "#services"], ["record", "#record"], ["contact", "#contact"]]) {
    await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "start", behavior: "instant" }), sel);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/n-${name}.jpg`, type: "jpeg", quality: 84 });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  const revealed = await page.evaluate(() => document.querySelectorAll(".ph.is-in").length);
  const curtainStyle = await page.evaluate(() => {
    const c = document.querySelector(".curtain");
    return c ? getComputedStyle(c).transform : "none";
  });
  console.log("REVEALED", revealed, "curtain", curtainStyle);
  await page.locator(".essay").screenshot({ path: `${OUT}/n-essay.jpg`, type: "jpeg", quality: 84 });
  await page.locator(".intro").screenshot({ path: `${OUT}/n-intro.jpg`, type: "jpeg", quality: 88 });
  await page.close();
}

/* --- overview --- */
{
  const page = await make(1440, 900, 0.46);
  await page.goto(base, { waitUntil: "networkidle" });
  await page.evaluate(() => {
    document.querySelectorAll("img[loading=lazy]").forEach((i) => { i.loading = "eager"; });
    document.querySelectorAll(".ph").forEach((e) => e.classList.add("is-in"));
  });
  await page.addStyleTag({ content: ".curtain{display:none!important}" });
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${OUT}/n-full.jpg`, fullPage: true, type: "jpeg", quality: 84 });
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  console.log("FULL", h);
  await page.close();
}

/* --- mobile --- */
{
  const page = await make(390, 844, 1);
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(base, { waitUntil: "networkidle" });
  await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((i) => { i.loading = "eager"; }));
  await page.waitForTimeout(1200);
  const info = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    height: document.documentElement.scrollHeight,
    h1: getComputedStyle(document.querySelector("h1")).fontSize
  }));
  console.log("MOBILE", JSON.stringify(info), errors.length ? "ERRORS: " + errors.join(" | ") : "no console errors");

  for (const [name, sel, off] of [["cover", null, 0], ["plate", "#section", 0], ["plate2", "#section", 620], ["essay", "#work", 420], ["spec", "#services", 0], ["scale", "#record", 520], ["contact", "#contact", 0]]) {
    if (sel) await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "start", behavior: "instant" }), sel);
    if (off) await page.evaluate((o) => window.scrollBy(0, o), off);
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${OUT}/nm-${name}.jpg`, type: "jpeg", quality: 84 });
  }
  await page.close();
}

await browser.close();
server.close();
console.log("done");
