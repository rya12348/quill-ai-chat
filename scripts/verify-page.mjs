#!/usr/bin/env node
/**
 * Agent eyes.
 *
 * Opens a route in a real Chrome, records what every frame actually did, saves
 * a screenshot, and exits non-zero when something is broken. This is what turns
 * "it says Preview unavailable, go look" into a diagnosis made in one pass.
 *
 *   npm run verify                                   # production home
 *   node scripts/verify-page.mjs "/proxy?s=1ecgkfy"   # one shortcut
 *   node scripts/verify-page.mjs "/" --local          # the dev server
 *   node scripts/verify-page.mjs "https://example.com" --full
 *
 * Git Bash rewrites a bare "/" argument into a Windows path; pass "/" only as
 * an absolute URL or skip the argument entirely.
 *
 * Flags:
 *   --base <url>    origin to resolve a path against (default production)
 *   --local         shorthand for --base http://127.0.0.1:5173
 *   --out <dir>     screenshot directory (default .verify)
 *   --settle <ms>   wait after load for late failures (default 2500)
 *   --full          full-page screenshot
 *   --headed        show the browser window
 *   --no-guest      do not click "Continue as guest" on Ink's sign-in gate
 *   --strict        treat every failed request/4xx as fatal
 *   --json          print the record as JSON
 *
 * Failure = JS exception, main document >= 400, a document response >= 400 in
 * any frame, or one of Ink's own error pages ("Preview unavailable", "Preview
 * blocked") rendering in place of the site. Ad/tracker noise does not fail a run.
 */

import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROD_BASE = "https://www.inkbrowser.dpdns.org";
const LOCAL_BASE = "http://127.0.0.1:5173";

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);

const INK_ERROR_TEXT = /Preview unavailable|Preview blocked|Application error|Something went wrong\.?$/i;

const NOISE = /doubleclick|googlesyndication|google-analytics|googletagmanager|facebook\.net|adservice|adsystem|scorecardresearch|quantserve|criteo|taboola|outbrain|hotjar|sentry\.io|cloudflareinsights|prebid|pubmatic|rubiconproject|casalemedia|3lift|smartadserver|adnxs|moatads|amazon-adsystem|serving-sys|sharethrough|teads|yieldmo|bidswitch|openx|33across|gumgum|triplelift|districtm|nativo|seedtag|loopme|smaato|adform|adroll|bat\.bing\.com/i;

function parseArgs(argv) {
  const opts = {
    target: null,
    base: PROD_BASE,
    out: ".verify",
    settle: 2500,
    full: false,
    headed: false,
    guest: true,
    strict: false,
    json: false,
    name: null,
    help: false,
  };
  const value = (index) => {
    if (argv[index + 1] === undefined) throw new Error(`${argv[index]} needs a value`);
    return argv[index + 1];
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--base") { opts.base = value(i); i += 1; }
    else if (arg === "--local") { opts.base = LOCAL_BASE; }
    else if (arg === "--out") { opts.out = value(i); i += 1; }
    else if (arg === "--settle") { opts.settle = Number(value(i)); i += 1; }
    else if (arg === "--name") { opts.name = value(i); i += 1; }
    else if (arg === "--full") { opts.full = true; }
    else if (arg === "--headed") { opts.headed = true; }
    else if (arg === "--no-guest") { opts.guest = false; }
    else if (arg === "--strict") { opts.strict = true; }
    else if (arg === "--json") { opts.json = true; }
    else if (arg === "--help" || arg === "-h") { opts.help = true; }
    else if (arg.startsWith("--")) { throw new Error(`unknown flag ${arg}`); }
    else if (opts.target === null) { opts.target = arg; }
    else { throw new Error(`unexpected argument ${arg}`); }
  }
  return opts;
}

function resolveTarget(target, base) {
  const resolved = (() => {
    if (!target) return new URL("/", base);
    if (/^https?:\/\//i.test(target)) return new URL(target);
    return new URL(target.startsWith("/") ? target : `/${target}`, base);
  })();
  // Git Bash turns a "/route" argument into C:/Users/... before node sees it, so
  // the run would quietly verify the home page and report OK. Refuse instead.
  if (/^\/[A-Za-z]:[\\/]/.test(resolved.pathname)) {
    const error = new Error(
      `the shell rewrote the path argument into ${resolved.pathname}. Pass the route with conversion off:\n` +
        `  MSYS2_ARG_CONV_EXCL='*' node scripts/verify-page.mjs ${target?.split('/').at(-1) ?? '/route'}`,
    );
    error.expected = true;
    throw error;
  }
  return resolved.toString();
}

function slugify(value) {
  return value
    .replace(/^https?:\/\//, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function isNoise(url) {
  return NOISE.test(url);
}

/** An exception whose stack lives under the proxy path comes from the site, not Ink. */
function fromProxiedSite(...parts) {
  return parts.some(
    (part) => typeof part === "string" && /\/api\/web-proxy\/|\/p\/https?[%:]|\/net\?url=|\/p\/https?:/.test(part),
  );
}

function describe(request) {
  let method = request.method;
  let url = request.url;
  if (typeof method === "function") {
    try { method = method.call(request); } catch { method = ""; }
  }
  if (typeof url === "function") {
    try { url = url.call(request); } catch { url = ""; }
  }
  if (typeof method !== "string" || /[(){}]/.test(method)) method = "?";
  if (typeof url !== "string") url = "?";
  return `${method} ${url}`;
}

/** Ink shows a sign-in gate; its "Continue as guest" is a clickable text node. */
async function signInAsGuest(page) {
  const gate = page.getByText(/continue as guest/i).first();
  try {
    await gate.waitFor({ state: "visible", timeout: 8000 });
    await gate.click({ timeout: 5000 });
    await page.waitForTimeout(2500);
    return "clicked";
  } catch {
    const gated = await page.evaluate(() => /sign in to ink/i.test(document.body?.innerText ?? ""));
    return gated ? "gate-found-no-button" : "no-gate";
  }
}

function resourceType(request) {
  try {
    return request.resourceType();
  } catch {
    return "other";
  }
}

function frameUrlOf(request) {
  try {
    return request.frame()?.url() ?? "";
  } catch {
    return "";
  }
}

async function findChrome() {
  const { access } = await import("node:fs/promises");
  for (const candidate of CHROME_CANDIDATES) {
    try {
      await access(candidate);
      return candidate;
    } catch {
      /* next */
    }
  }
  return null;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    const text = await readFile(fileURLToPath(import.meta.url), "utf8");
    process.stdout.write(`${text.split("\n").slice(1, 32).join("\n")}\n`);
    return;
  }

  const target = resolveTarget(opts.target, opts.base);
  let chromium;
  try {
    ({ chromium } = await import("playwright-core"));
  } catch {
    console.error("verify-page: playwright-core is not installed. Run: npm i -D playwright-core");
    process.exit(2);
  }

  const executablePath = await findChrome();
  if (!executablePath) {
    console.error("verify-page: no Chrome or Edge found. Set CHROME_PATH to its executable.");
    process.exit(2);
  }

  const started = Date.now();
  const browser = await chromium.launch({
    executablePath,
    headless: !opts.headed,
    args: ["--disable-blink-features=AutomationControlled", "--no-first-run", "--no-default-browser-check"],
  });

  const consoleErrors = [];
  const consoleWarnings = [];
  const pageErrors = [];
  const failedRequests = [];
  const badResponses = [];

  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    ignoreHTTPSErrors: true,
    locale: "en-US",
  });
  const page = await context.newPage();

  page.on("console", (message) => {
    const entry = { text: message.text().slice(0, 500), location: message.location()?.url ?? "" };
    if (message.type() === "error") consoleErrors.push(entry);
    else if (message.type() === "warning") consoleWarnings.push(entry);
  });
  page.on("pageerror", (error) => {
    const stack = String(error?.stack ?? "").split("\n").slice(0, 8).join("\n");
    const message = String(error?.message ?? error).slice(0, 800);
    // Cross-origin failures arrive with no stack and no URL; they belong to the
    // site's own resources, and the HTTP list already covers the actionable part.
    const muted = /^(failed to fetch|script error\.?|networkerror|load failed|aborterror)$/i.test(message.trim());
    pageErrors.push({ message, stack, proxied: fromProxiedSite(stack, message) || muted });
  });
  page.on("requestfailed", (request) => {
    failedRequests.push({
      request: describe(request),
      resourceType: resourceType(request),
      failure: request.failure()?.errorText ?? "failed",
      noise: isNoise(request.url()),
    });
  });
  page.on("response", (response) => {
    if (response.status() < 400) return;
    const request = response.request();
    const type = resourceType(request);
    badResponses.push({
      status: response.status(),
      request: describe(request),
      resourceType: type,
      document: type === "document",
      frame: frameUrlOf(request),
      noise: isNoise(response.url()),
    });
  });

  let navStatus = null;
  let navError = null;
  try {
    const response = await page.goto(target, { waitUntil: "domcontentloaded", timeout: 45000 });
    navStatus = response?.status() ?? null;
  } catch (error) {
    navError = String(error?.message ?? error).slice(0, 800);
  }

  const guest = opts.guest ? await signInAsGuest(page) : "disabled";

  if (opts.settle > 0) await page.waitForTimeout(opts.settle);

  // A page like /butter carries ~200 ad/tracking iframes; reading every one
  // costs 15 seconds and can hold the context open past its close timeout.
  const allFrames = page.frames();
  const FRAME_READ_LIMIT = 20;
  const frameReports = [];
  let unreadFrames = 0;
  for (const frame of allFrames) {
    if (frameReports.length >= FRAME_READ_LIMIT) {
      unreadFrames += 1;
      continue;
    }
    const report = { url: frame.url(), title: "", text: "", readable: false };
    try {
      report.title = await frame.title();
    } catch {
      /* detached or blocked */
    }
    try {
      report.text = await frame.evaluate(() => document.body?.innerText?.slice(0, 900) ?? "");
      report.readable = true;
    } catch {
      /* cross-origin frame */
    }
    frameReports.push(report);
  }

  const title = frameReports[0]?.title ?? "";
  const bodyText = frameReports[0]?.text ?? "";
  const errorFrame = frameReports.find((frame) => INK_ERROR_TEXT.test(frame.text));

  const dir = path.resolve(opts.out);
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const file = path.join(dir, `${opts.name ? slugify(opts.name) : slugify(target) || "page"}-${stamp}.png`);
  let screenshot = null;
  try {
    await page.screenshot({ path: file, fullPage: opts.full });
    screenshot = path.relative(process.cwd(), file).replace(/\\/g, "/");
  } catch (error) {
    pageErrors.push({ message: `screenshot failed: ${String(error?.message ?? error)}`, stack: "" });
  }

  const finalUrl = page.url();
  const hard = [];
  if (navError) hard.push(`navigation failed: ${navError}`);
  if (navStatus !== null && navStatus >= 400) hard.push(`main document answered HTTP ${navStatus}`);
  for (const error of pageErrors) {
    if (opts.strict || !error.proxied) hard.push(`JS exception: ${error.message}`);
  }
  for (const response of badResponses) {
    if (response.noise) continue;
    if (response.document) hard.push(`frame document HTTP ${response.status}: ${response.request}`);
    else if (opts.strict) hard.push(`HTTP ${response.status}: ${response.request}`);
  }
  if (opts.strict) {
    for (const failed of failedRequests) if (!failed.noise) hard.push(`failed request: ${failed.request}`);
  }
  if (errorFrame) hard.push(`Ink error page in frame ${errorFrame.url}: ${errorFrame.text.replace(/\s+/g, " ").slice(0, 200)}`);

  const record = {
    target,
    finalUrl,
    title,
    navStatus,
    navError,
    guest,
    ok: hard.length === 0,
    hard,
    screenshot,
    durationMs: Date.now() - started,
    unreadFrames,
    frames: frameReports.map((frame) => ({
      url: frame.url,
      title: frame.title,
      readable: frame.readable,
      text: frame.text.replace(/\s+/g, " ").slice(0, 300),
    })),
    consoleErrors,
    consoleWarnings,
    pageErrors,
    badResponses,
    failedRequests,
  };

  try {
    await context.close();
  } catch {
    /* a still-loading ad iframe can hold the context open */
  }
  try {
    await browser.close();
  } catch {
    /* the process is exiting anyway */
  }

  if (opts.json) {
    process.stdout.write(`${JSON.stringify(record, null, 2)}\n`);
  } else {
    const lines = [];
    lines.push(`verify  ${target}`);
    lines.push(`  final      ${finalUrl}`);
    lines.push(`  title      ${title || "(none)"}`);
    lines.push(`  status     ${navStatus ?? "no response"}${navError ? ` — ${navError}` : ""}`);
    lines.push(`  guest      ${guest}`);
    lines.push(`  time       ${record.durationMs} ms`);
    lines.push(`  frames     ${frameReports.length}`);
    for (const frame of frameReports.slice(0, 12)) {
      const label = frame.readable ? `${frame.url}` : `${frame.url}  (cross-origin, unreadable)`;
      lines.push(`    · ${label}`);
      if (frame.title) lines.push(`      title: ${frame.title}`);
      const text = frame.text.replace(/\s+/g, " ").trim();
      if (text) lines.push(`      text:  ${text.slice(0, 220)}`);
    }
    if (frameReports.length > 12) lines.push(`    … ${frameReports.length - 12} more frame(s)`);
    if (unreadFrames) lines.push(`    +${unreadFrames} frame(s) not read (ad/tracking iframes)`);
    lines.push(`  console    ${consoleErrors.length} error(s), ${consoleWarnings.length} warning(s)`);
    for (const entry of consoleErrors.filter((entry) => !isNoise(entry.location)).slice(0, 8)) {
      lines.push(`    ! ${entry.text}${entry.location ? `  (${entry.location})` : ""}`);
    }
    const ownErrors = pageErrors.filter((error) => opts.strict || !error.proxied);
    const siteErrors = pageErrors.filter((error) => !opts.strict && error.proxied);
    if (ownErrors.length) {
      lines.push(`  js         ${ownErrors.length} exception(s)`);
      for (const error of ownErrors.slice(0, 6)) lines.push(`    x ${error.message}`);
    }
    if (siteErrors.length) {
      lines.push(`  site js    ${siteErrors.length} exception(s) from the proxied page (not Ink)`);
      for (const error of siteErrors.slice(0, 4)) lines.push(`    ~ ${error.message}`);
    }
    const realBad = badResponses.filter((response) => !response.noise);
    if (realBad.length) {
      lines.push(`  http       ${realBad.length} response(s) >= 400`);
      for (const response of realBad.slice(0, 10)) {
        lines.push(`    ${response.status} ${response.resourceType} ${response.request}`);
      }
    }
    const realFailed = failedRequests.filter((request) => !request.noise);
    if (realFailed.length) {
      lines.push(`  requests   ${realFailed.length} failed`);
      for (const request of realFailed.slice(0, 8)) lines.push(`    ${request.request} — ${request.failure}`);
    }
    if (screenshot) lines.push(`  shot       ${screenshot}`);
    lines.push("");
    for (const reason of hard) lines.push(`  FAIL  ${reason}`);
    lines.push(hard.length ? "  result     FAIL" : "  result     OK");
    process.stdout.write(`${lines.join("\n")}\n`);
  }

  process.exitCode = hard.length ? 1 : 0;
}

main().catch((error) => {
  if (error?.expected) {
    console.error(`verify-page: ${error.message}`);
  } else {
    console.error(`verify-page: ${error?.stack ?? error}`);
  }
  process.exit(2);
});
