#!/usr/bin/env node
// Render assets/preview.gif: a looping grid of icons mid-animation, frame by frame.
// Frames are taken by seeking every CSS animation/transition, so the GIF is
// deterministic. Needs ffmpeg on PATH.
//   node tests/preview.mjs [out.gif]
import { createServer } from 'node:http';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { extname, join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(process.argv[2] || join(root, 'assets', 'preview.gif'));
const ICONS = [
  'bell', 'menu-toggle', 'trash', 'lock-open', 'wifi', 'heart-toggle', 'clock', 'chart-column', 'send', 'theme-toggle',
  'refresh-cw', 'brand-github', 'sparkles', 'circle-check', 'download', 'play-toggle', 'search', 'brand-youtube', 'copy-toggle', 'rocket',
];
const FRAMES = 50;
const STEP = 45; // ms per frame
const START = 240; // hold the resting pose first
const TOGGLE_AT = [START, 1200]; // switch on, then off again

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/__blank') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><body style="margin:0;background:#fff">');
  try {
    res.writeHead(200, { 'content-type': extname(path) === '.js' ? 'text/javascript' : 'application/json' }).end(await readFile(join(root, path)));
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
const dir = await mkdtemp(join(process.env.TMPDIR || tmpdir(), 'ani-gif-'));
try {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 760, height: 200 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/__blank`);
  await page.evaluate(async (names) => {
    const { icons } = await import('/dist/all.js');
    const rt = await import('/dist/runtime.js');
    rt.injectStyles();
    const grid = document.createElement('div');
    grid.id = 'grid';
    grid.style.cssText = 'display:inline-grid;grid-template-columns:repeat(10,64px);gap:8px;padding:20px;background:#fff;color:#18181b';
    document.body.append(grid);
    window.__svgs = names.map((n, i) => {
      const cell = document.createElement('div');
      cell.style.cssText = 'display:grid;place-items:center;height:64px;border-radius:16px;background:#f6f5f2';
      const svg = rt.createElement(icons[n], { size: 32, click: false });
      if (i % 3 === 1 && !icons[n].toggle) svg.style.color = '#ff4d2e';
      cell.append(svg);
      grid.append(cell);
      return svg;
    });
    window.__frame = (t, toggleAt) => {
      for (const svg of window.__svgs) {
        if (svg.hasAttribute('data-ani-toggle')) {
          const want = t >= toggleAt[0] && t < toggleAt[1];
          if ((svg.getAttribute('data-state') === 'on') !== want) {
            svg.setAttribute('data-state', want ? 'on' : 'off');
            svg.__since = want ? toggleAt[0] : toggleAt[1];
            if (want) svg.classList.add('ani-playing');
            else svg.classList.remove('ani-playing');
          }
          for (const a of svg.getAnimations({ subtree: true })) { a.pause(); a.currentTime = t - svg.__since; }
        } else if (t < toggleAt[0]) {
          svg.classList.remove('ani-playing');
        } else {
          svg.classList.add('ani-playing');
          for (const a of svg.getAnimations({ subtree: true })) { a.pause(); a.currentTime = t - toggleAt[0]; }
        }
      }
    };
  }, ICONS);
  for (let f = 0; f < FRAMES; f++) {
    await page.evaluate(([t, at]) => window.__frame(t, at), [f * STEP, TOGGLE_AT]);
    await page.locator('#grid').screenshot({ path: join(dir, `f${String(f).padStart(3, '0')}.png`) });
  }
  const ff = process.env.FFMPEG || 'ffmpeg';
  execFileSync(ff, ['-y', '-loglevel', 'error', '-framerate', String(1000 / STEP), '-i', join(dir, 'f%03d.png'),
    '-vf', 'scale=760:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=64[p];[b][p]paletteuse=dither=none', '-loop', '0', out]);
  console.log(out);
} finally {
  await browser.close();
  server.close();
  await rm(dir, { recursive: true, force: true });
}
