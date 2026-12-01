#!/usr/bin/env node
/**
 * Every surface that matters, opened in a real browser, in one command.
 *
 * A single route check catches one bug; this catches "the app boots but the
 * rail is dead", which is the failure a deploy smoke test never sees.
 *
 *   npm run verify:smoke              # production
 *   npm run verify:smoke -- --local   # the dev server
 *   npm run verify:smoke -- --only butter,poki,arcade
 *
 * Each surface runs scripts/verify-page.mjs in its own browser, so one failure
 * does not hide the next. The run continues after a failure and reports every
 * surface in the summary; the exit code is 1 if any of them broke.
 */

import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const verifier = join(root, 'scripts', 'verify-page.mjs');
const argv = process.argv.slice(2);
const local = argv.includes('--local') || process.env.VERIFY_LOCAL === '1';
const base = process.env.VERIFY_BASE?.trim() || (local ? 'http://127.0.0.1:5180' : 'https://www.inkbrowser.dpdns.org');

const SURFACES = [
  { name: 'home', path: '/', settle: 3000, why: 'the app boots' },
  { name: 'library', path: '/library', settle: 2500, why: 'saved chats render' },
  { name: 'math', path: '/math', settle: 2500, why: 'the browser tile opens' },
  { name: 'butter', path: '/butter', settle: 3500, why: 'the game table opens' },
  { name: 'poki', path: '/proxy?s=02sco4d', settle: 4000, why: 'the proxy renders a real site' },
  { name: 'arcade', path: '/arcade', settle: 3000, why: 'apps and the game shelf render' },
];

function only() {
  const flag = argv.findIndex((arg) => arg === '--only');
  if (flag !== -1 && argv[flag + 1]) return argv[flag + 1].split(',').map((name) => name.trim()).filter(Boolean);
  const inline = argv.find((arg) => arg.startsWith('--only='));
  if (inline) return inline.slice('--only='.length).split(',').map((name) => name.trim()).filter(Boolean);
  return null;
}

function runSurface(surface) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      [verifier, surface.path, '--base', base, '--settle', String(surface.settle), '--out', join('.verify', 'smoke')],
      { cwd: root },
    );
    let output = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk) => {
        output += chunk;
        process.stdout.write(chunk);
      });
    }
    // A page can hang past every internal timeout; kill rather than stall the run.
    const watchdog = setTimeout(() => {
      output += '\nverify-smoke: killed after 120s\n';
      child.kill('SIGKILL');
    }, 120_000);
    child.on('error', (error) => {
      clearTimeout(watchdog);
      resolve({ code: 1, output: String(error) });
    });
    child.on('close', (code) => {
      clearTimeout(watchdog);
      resolve({ code: code ?? 1, output });
    });
  });
}

async function main() {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('usage: node scripts/verify-smoke.mjs [--local] [--only name,name]');
    return;
  }
  const wanted = only();
  const surfaces = wanted ? SURFACES.filter((surface) => wanted.includes(surface.name)) : SURFACES;
  if (!surfaces.length) {
    console.error(`verify-smoke: no surface matches ${wanted?.join(',')}; known: ${SURFACES.map((s) => s.name).join(', ')}`);
    process.exit(2);
  }

  console.log(`verify-smoke  ${base}`);
  console.log(`  surfaces   ${surfaces.map((surface) => surface.name).join(', ')}\n`);

  const results = [];
  for (const surface of surfaces) {
    const started = Date.now();
    console.log(`── ${surface.name}  ${surface.path}  (${surface.why})`);
    const result = await runSurface(surface);
    results.push({ ...surface, code: result.code, ms: Date.now() - started, output: result.output });
    console.log('');
  }

  const width = Math.max(...results.map((result) => result.name.length));
  console.log('summary');
  for (const result of results) {
    const verdict = result.code === 0 ? 'OK  ' : 'FAIL';
    console.log(`  ${verdict}  ${result.name.padEnd(width)}  ${String(result.ms).padStart(6)} ms  ${result.path}`);
  }
  const failed = results.filter((result) => result.code !== 0);
  if (failed.length) {
    console.log('');
    for (const result of failed) {
      const reasons = result.output.split('\n').filter((line) => line.includes('FAIL')).slice(0, 6).join('\n');
      console.log(`  ${result.name}:`);
      console.log(reasons ? reasons.replace(/^/gm, '    ') : result.output.split('\n').slice(-6).join('\n'));
    }
  }
  console.log(`\n${failed.length ? `${failed.length} of ${results.length} surfaces failed` : `all ${results.length} surfaces rendered`}`);
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((error) => {
  console.error(`verify-smoke: ${error?.stack ?? error}`);
  process.exit(2);
});
