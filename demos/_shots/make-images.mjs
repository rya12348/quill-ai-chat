import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "general-paving");
const PORT = 8131;
const MIME = { ".html": "text/html", ".jpg": "image/jpeg", ".css": "text/css", ".js": "text/javascript" };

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
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: "domcontentloaded" });

const names = ["hero", "road", "truck", "crew", "skid", "paver", "drain"];

for (const name of names) {
  for (const width of [1600, 1200, 800]) {
    const b64 = await page.evaluate(async ([src, w]) => {
      const res = await fetch(src);
      const blob = await res.blob();
      const bmp = await createImageBitmap(blob);
      const scale = Math.min(1, w / bmp.width);
      const cw = Math.round(bmp.width * scale);
      const ch = Math.round(bmp.height * scale);
      const c = document.createElement("canvas");
      c.width = cw;
      c.height = ch;
      const ctx = c.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bmp, 0, 0, cw, ch);
      return { data: c.toDataURL("image/webp", 0.74).split(",")[1], cw, ch };
    }, [`/img/${name}.jpg`, width]);

    const file = join(ROOT, "img", `${name}-${width}.webp`);
    await writeFile(file, Buffer.from(b64.data, "base64"));
    console.log(name, width, b64.cw + "x" + b64.ch, Math.round(Buffer.from(b64.data, "base64").length / 1024) + "KB");
  }
}

await browser.close();
server.close();
