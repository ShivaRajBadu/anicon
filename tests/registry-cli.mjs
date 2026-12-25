#!/usr/bin/env node
// The registry through the real shadcn CLI, from an empty folder to a running page. It
// downloads the CLI and a project's packages, so it needs the network and a few minutes,
// and is not part of npm test:
//   1. the CLI scaffolds a fresh Vite + React + TypeScript project
//   2. it adds icons from this build's registry, served here on 127.0.0.1: by address,
//      then by @anicon name, and the index answers a search
//   3. the project type-checks, passes its own lint rules and builds
//   4. the built page in headless Chromium: hover, click, loop, toggles, play()
// Usage: node tests/registry-cli.mjs [--keep]   (after npm run build; exit code 1 on any failure)
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const built = join(root, '_site');
if (!existsSync(join(built, 'r', 'registry.json'))) {
  console.error('No _site/r/registry.json: run npm run build first.');
  process.exit(1);
}
const site = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).homepage;
const failures = [];
let checks = 0;
const expect = (ok, what, got) => {
  checks++;
  if (!ok) failures.push(got === undefined ? what : `${what}: ${JSON.stringify(got)}`.slice(0, 900));
};

// A folder over HTTP. The registry's JSON names the public site; `local` points those
// addresses back here, so the CLI finds an icon's base item on this machine too.
const TYPES = { '.json': 'application/json', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const serve = (folder, asked) => new Promise((resolve) => {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    asked?.push(path);
    try {
      let body = await readFile(join(folder, path.endsWith('/') ? `${path}index.html` : path));
      if (asked) body = Buffer.from(body.toString('utf8').split(site).join(`http://127.0.0.1:${server.address().port}/`));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'text/html' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  }).listen(0, '127.0.0.1', () => resolve(server));
});
// Not spawnSync: the CLI asks the server above while it runs.
const run = (command, args, cwd) => new Promise((resolve) => {
  const child = spawn(command, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, CI: '1' } });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  child.on('close', (code) => resolve({ code, output }));
});
const tail = (text) => text.trim().split('\n').slice(-8).join(' | ').slice(0, 700);

const APP = `import * as React from "react"

import { play } from "@/components/anicon/anicon"
import { Bell } from "@/components/anicon/bell"
import { BrandGithub } from "@/components/anicon/brand-github"
import { HeartToggle } from "@/components/anicon/heart-toggle"
import { MenuToggle } from "@/components/anicon/menu-toggle"

export function App() {
  const [open, setOpen] = React.useState(false)
  const [log, setLog] = React.useState<boolean[]>([])
  const ref = React.useRef<SVGSVGElement>(null)
  return (
    <main style={{ display: "flex", gap: 24, padding: 40, alignItems: "center" }}>
      <Bell id="hover" size={48} />
      <Bell id="still" size={48} />
      <Bell id="click" size={48} trigger="click" />
      <Bell id="loop" size={48} trigger="loop" />
      <Bell id="styled" size={32} strokeWidth={1.5} color="rgb(200, 0, 0)" className="mine" duration={1200} />
      <BrandGithub id="brand" size={48} />
      <MenuToggle id="toggle" size={48} onToggle={(on) => setLog((l) => [...l, on])} />
      <HeartToggle id="held" size={48} on={open} />
      <button id="flip" onClick={() => setOpen((o) => !o)}>
        flip
      </button>
      <Bell id="by-ref" ref={ref} size={48} trigger="none" />
      <button id="replay" onClick={() => play(ref.current)}>
        replay
      </button>
      <button id="around" className="ani-trigger">
        <Bell id="inside" size={48} /> Alerts
      </button>
      <output id="log">{JSON.stringify(log)}</output>
    </main>
  )
}

export default App
`;

const work = mkdtempSync(join(tmpdir(), 'anicon-registry-cli-'));
const app = join(work, 'app');
const asked = [];
const registry = await serve(built, asked);
const local = `http://127.0.0.1:${registry.address().port}/`;
let pages;
let browser;
try {
  // ---- 1: a fresh project ------------------------------------------------------
  const init = await run('npx', ['--yes', 'shadcn@latest', 'init', '-t', 'vite', '-b', 'radix', '-p', 'nova', '--no-monorepo', '-n', 'app', '-y'], work);
  expect(init.code === 0 && existsSync(join(app, 'components.json')), 'the shadcn CLI scaffolds a Vite project', tail(init.output));
  if (!existsSync(join(app, 'components.json'))) throw new Error('no project to install into');
  const cli = (await run('npx', ['shadcn', '--version'], app)).output.trim();
  const before = readFileSync(join(app, 'package.json'), 'utf8');
  const versions = JSON.parse(before);

  // ---- 2: add icons ------------------------------------------------------------
  const byAddress = await run('npx', ['shadcn', 'add', `${local}r/bell.json`, `${local}r/menu-toggle.json`, `${local}r/brand-github.json`, '-y'], app);
  const folder = join(app, 'src', 'components', 'anicon');
  const files = () => (existsSync(folder) ? readdirSync(folder).sort() : []);
  expect(byAddress.code === 0 && JSON.stringify(files()) === JSON.stringify(['anicon.tsx', 'bell.tsx', 'brand-github.tsx', 'menu-toggle.tsx']), 'adding three icons by address writes them and the base into components/anicon', [tail(byAddress.output), files()]);
  expect(asked.includes('/r/anicon.json'), 'the CLI fetched the base because the icons depend on it', asked);
  const source = (name) => JSON.parse(readFileSync(join(built, 'r', `${name}.json`), 'utf8')).files[0].content.split(site).join(local);
  expect(['anicon', 'bell', 'menu-toggle', 'brand-github'].every((name) => readFileSync(join(folder, `${name}.tsx`), 'utf8') === source(name)), 'the files in the project are the registry\'s sources, unchanged');

  const config = JSON.parse(readFileSync(join(app, 'components.json'), 'utf8'));
  writeFileSync(join(app, 'components.json'), `${JSON.stringify({ ...config, registries: { ...config.registries, '@anicon': `${local}r/{name}.json` } }, null, 2)}\n`);
  const byName = await run('npx', ['shadcn', 'add', '@anicon/heart-toggle', '-y'], app);
  expect(byName.code === 0 && files().includes('heart-toggle.tsx'), 'with the registry named in components.json, "add @anicon/heart-toggle" works', tail(byName.output));
  const search = await run('npx', ['shadcn', 'search', '@anicon', '-q', 'bell-ringing'], app);
  expect(search.code === 0 && search.output.includes('bell-ringing'), 'the CLI searches the index', tail(search.output));
  expect(readFileSync(join(app, 'package.json'), 'utf8') === before, 'adding icons changes no dependency of the project');

  // ---- 3: the project still checks and builds -------------------------------------
  writeFileSync(join(app, 'src', 'App.tsx'), APP);
  const lint = await run('npx', ['eslint', 'src/components/anicon', 'src/App.tsx'], app);
  expect(lint.code === 0, 'the installed files pass the project\'s own lint rules', tail(lint.output));
  const build = await run('npm', ['run', 'build'], app);
  expect(build.code === 0 && existsSync(join(app, 'dist', 'index.html')), 'the project type-checks and builds (tsc -b && vite build)', tail(build.output));
  if (!existsSync(join(app, 'dist', 'index.html'))) throw new Error('no built page to open');

  // ---- 4: the built page ---------------------------------------------------------
  pages = await serve(join(app, 'dist'));
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1100, height: 500 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${pages.address().port}/`);
  await page.waitForSelector('#hover');
  const running = (id) => page.evaluate((id) => document.getElementById(id).getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length, id);
  const away = () => page.mouse.move(1090, 490);
  const state = (id) => page.getAttribute(`#${id}`, 'data-state');
  await away();

  const sheets = await page.evaluate(() => [...document.head.querySelectorAll('style[data-href]')].flatMap((style) => style.getAttribute('data-href').split(' ')).filter((href) => href.startsWith('anicon-')).sort());
  expect(JSON.stringify(sheets) === JSON.stringify(['anicon-bell', 'anicon-brand-github', 'anicon-core', 'anicon-heart-toggle']), 'the page has the shared sheet and one per icon that moves, once each', sheets);
  expect(await running('hover') === 0, 'nothing plays before a pointer arrives');
  await page.hover('#hover');
  expect(await running('hover') > 0 && await running('still') === 0, 'hovering a bell plays it and leaves the next bell still', [await running('hover'), await running('still')]);
  await page.click('#click');
  expect(await running('click') > 0, 'a click plays a click-triggered icon');
  const loop = await page.evaluate(() => document.getElementById('loop').getAnimations({ subtree: true }).map((a) => a.effect.getComputedTiming().iterations));
  expect(loop.length > 0 && loop.every((n) => n === Infinity), 'a looping icon runs without end', loop);
  await page.click('#toggle');
  const on = await state('toggle');
  await page.click('#toggle');
  expect(on === 'on' && await state('toggle') === 'off' && await page.textContent('#log') === '[true,false]', 'a toggle switches on a click, back on the next, and reports both', [on, await page.textContent('#log')]);
  await page.click('#held');
  const waits = await state('held');
  await page.click('#flip');
  expect(waits === 'off' && await state('held') === 'on', 'a toggle the page holds follows the page', [waits, await state('held')]);
  await page.click('#replay');
  expect(await running('by-ref') > 0, 'play(ref.current) plays an icon');
  await away();
  await page.hover('#around');
  expect(await running('inside') > 0, 'an icon in an .ani-trigger button plays when the button is hovered');
  const styled = await page.evaluate(() => { const svg = document.getElementById('styled'); const brand = document.getElementById('brand'); return { stroke: getComputedStyle(svg).stroke, width: svg.getAttribute('width'), strokeWidth: svg.getAttribute('stroke-width'), mine: svg.classList.contains('mine'), duration: svg.style.getPropertyValue('--ani-duration'), brandFill: getComputedStyle(brand).fill, brandStroke: getComputedStyle(brand).stroke, text: getComputedStyle(brand).color }; });
  expect(styled.stroke === 'rgb(200, 0, 0)' && styled.width === '32' && styled.strokeWidth === '1.5' && styled.mine && styled.duration === '1200ms', 'size, strokeWidth, color, className and duration reach the icon', styled);
  expect(styled.brandFill === styled.text && styled.brandStroke === 'none', 'a brand logo is filled with the text colour', styled);
  expect(!errors.length, 'the page reports no errors', errors.slice(0, 4));
  console.log(`registry through the CLI: shadcn ${cli}, React ${versions.dependencies.react}, TypeScript ${versions.devDependencies.typescript}, Vite ${versions.devDependencies.vite}; ${files().length} files installed, the project lints and builds, and the icons play in its built page`);
  console.log(`registry CLI checks: ${checks - failures.length}/${checks}`);
} catch (error) {
  failures.push(`the test itself broke after ${checks} checks: ${String(error && error.stack ? error.stack : error).split('\n').slice(0, 5).join(' | ')}`.slice(0, 900));
} finally {
  await browser?.close();
  registry.close();
  pages?.close();
  if (process.argv.includes('--keep')) console.log(`kept ${work}`);
  else rmSync(work, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\nFAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('All registry CLI checks passed.');
