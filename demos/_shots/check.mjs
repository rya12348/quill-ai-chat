import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "general-paving");
const PORT = 8135;
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".jpg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml" };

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
  process.env.LOCALAPPDATA + "/Google/Chrome/Application/chrome.exe"
];
const executablePath = candidates.find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
const url = `http://127.0.0.1:${PORT}/`;

const init = () => {
  window.__cls = 0;
  new PerformanceObserver((l) => {
    for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value;
  }).observe({ type: "layout-shift", buffered: true });
};

async function run(width, height, dpr, blockFonts, label) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
  await page.addInitScript(init);
  if (blockFonts) await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
  const out = await page.evaluate(() => ({
    h1: Math.round(document.querySelector("h1").getBoundingClientRect().height),
    h1font: getComputedStyle(document.querySelector("h1")).fontFamily.split(",")[0],
    cls: +window.__cls.toFixed(4),
    totalKB: Math.round([...performance.getEntriesByType("resource")].reduce((a, e) => a + e.transferSize, 0) / 1024),
    picks: [...document.images].map((i) => i.currentSrc.split("/").pop()).filter(Boolean)
  }));
  console.log(label, JSON.stringify(out));
  await page.close();
}

await run(1920, 1080, 1, false, "DESKTOP1920");
await run(1920, 1080, 1, true, "FALLBACK1920");
await run(390, 844, 3, false, "PHONE390x3");
await run(768, 1024, 2, false, "TABLET768x2");
await run(1440, 900, 2, false, "LAPTOP1440x2");

await browser.close();
server.close();
