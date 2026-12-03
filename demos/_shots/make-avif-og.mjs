import sharp from "sharp";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "general-paving");
const IMG = join(ROOT, "img");
const names = ["hero", "road", "truck", "crew", "skid", "paver", "drain"];

for (const name of names) {
  for (const width of [1600, 1200, 800]) {
    const out = join(IMG, `${name}-${width}.avif`);
    await sharp(join(IMG, `${name}.jpg`))
      .resize({ width, withoutEnlargement: true })
      .avif({ quality: 55, effort: 4 })
      .toFile(out);
  }
  console.log("avif", name, "done");
}

/* --- social card from the new cover --- */
const PORT = 8133;
const MIME = { ".html": "text/html", ".jpg": "image/jpeg", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml" };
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
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
];
const executablePath = candidates.find((p) => p && existsSync(p));
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage({ viewport: { width: 1200, height: 732 }, deviceScaleFactor: 1 });
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(700);
const box = await page.evaluate(() => {
  const r = document.querySelector(".cover").getBoundingClientRect();
  return { y: Math.round(r.top), h: Math.round(r.height) };
});
await page.screenshot({
  path: join(IMG, "og.jpg"),
  type: "jpeg",
  quality: 88,
  clip: { x: 0, y: box.y, width: 1200, height: box.h }
});
console.log("og", JSON.stringify(box));

await browser.close();
server.close();
