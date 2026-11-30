#!/usr/bin/env node
/**
 * What this machine can actually do.
 *
 * One command that answers the question a new session otherwise spends ten
 * tool calls on: is there a browser, are the CLI tools installed, is gh signed
 * in, and is production running this commit?
 *
 *   npm run doctor
 *
 * It reports; it does not install or change anything.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const PROD = process.env.DOCTOR_URL?.trim() || 'https://www.inkbrowser.dpdns.org';

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

function run(command, args, cwd = root) {
  try {
    return execFileSync(command, args, {
      cwd,
      encoding: 'utf8',
      timeout: 20_000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return null;
  }
}

function firstLine(value) {
  return value ? value.split('\n')[0].trim() : null;
}

const rows = [];
function report(group, label, value, ok) {
  rows.push({ group, label, value, ok });
}

// Runtime
report('runtime', 'node', process.version, true);
report('runtime', 'browser', CHROME_CANDIDATES.find((candidate) => existsSync(candidate)) ?? 'none found', Boolean(CHROME_CANDIDATES.find((candidate) => existsSync(candidate))));

let playwright = null;
try {
  playwright = JSON.parse(readFileSync(join(root, 'node_modules', 'playwright-core', 'package.json'), 'utf8')).version;
} catch {
  playwright = null;
}
report('runtime', 'playwright-core', playwright ?? 'not installed (npm i -D playwright-core)', Boolean(playwright));
report('runtime', 'wrangler', existsSync(join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js')) ? 'local install' : 'missing', existsSync(join(root, 'node_modules', 'wrangler', 'bin', 'wrangler.js')));

// CLI tools
const TOOLS = [
  ['ripgrep', 'rg', ['--version']],
  ['jq', 'jq', ['--version']],
  ['gh', 'gh', ['--version']],
  ['fd', 'fd', ['--version']],
  ['ffmpeg', 'ffmpeg', ['-version']],
  ['ffprobe', 'ffprobe', ['-version']],
  ['git', 'git', ['--version']],
];
for (const [label, command, args] of TOOLS) {
  const out = firstLine(run(command, args));
  report('tools', label, out ?? 'missing', Boolean(out));
}

const auth = run('gh', ['auth', 'status']);
const authed = Boolean(auth && !/not logged into any/i.test(auth));
report('tools', 'gh auth', authed ? 'signed in' : 'not signed in (gh auth login)', authed);

// Repository
const head = run('git', ['rev-parse', 'HEAD']);
const headShort = head?.slice(0, 7) ?? 'unknown';
const upstream = run('git', ['rev-parse', '@{upstream}']);
const dirty = run('git', ['status', '--porcelain']);
report('repo', 'branch', run('git', ['rev-parse', '--abbrev-ref', 'HEAD']) ?? 'unknown', true);
report('repo', 'HEAD', headShort, true);
report('repo', 'upstream', upstream ? (upstream === head ? 'in sync' : `differs (${upstream.slice(0, 7)})`) : 'no upstream', Boolean(upstream && upstream === head));
report('repo', 'worktree', dirty ? `${dirty.split('\n').length} changed file(s)` : 'clean', !dirty);

// Production
const version = await (async () => {
  try {
    const response = await fetch(`${PROD}/api/version`, { signal: AbortSignal.timeout(8_000), cache: 'no-store' });
    if (!response.ok) return { error: `HTTP ${response.status}` };
    return await response.json();
  } catch (error) {
    return { error: String(error?.message ?? error).slice(0, 120) };
  }
})();
if (version.error) {
  report('production', PROD, version.error, false);
} else {
  const commit = String(version.commit ?? '');
  const match = Boolean(head && commit && (head.startsWith(commit) || commit.startsWith(head.slice(0, 7))));
  report('production', PROD, `${commit.slice(0, 7)}  built ${version.builtAt ?? '?'}`, true);
  report('production', 'running HEAD', match ? 'yes' : `no — HEAD is ${headShort} (deploy to ship it)`, match);
}

const groups = [...new Set(rows.map((row) => row.group))];
const width = Math.max(...rows.map((row) => row.label.length));
for (const group of groups) {
  console.log(`\n${group}`);
  for (const row of rows.filter((entry) => entry.group === group)) {
    console.log(`  ${row.ok ? 'ok  ' : '--  '} ${row.label.padEnd(width)}  ${row.value}`);
  }
}
const missing = rows.filter((row) => !row.ok);
console.log(`\n${missing.length ? `${missing.length} item(s) need attention` : 'everything this repo assumes is present'}`);
