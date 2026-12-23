#!/usr/bin/env node
// Visual QA: render filmstrips (rest + 7 frames) of chosen icons to a PNG.
//   node tests/filmstrip.mjs out.png bell trash lock ...
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [out = 'filmstrip.png', ...names] = process.argv.slice(2);
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/__blank') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff;font:12px system-ui">');
  try {
    res.writeHead(200, { 'content-type': extname(path) === '.js' ? 'text/javascript' : 'application/json' }).end(await readFile(join(root, path)));
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 900, height: 400 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/__blank`);
  await page.evaluate(async (names) => {
    const { icons } = await import('/dist/all.js');
    const rt = await import('/dist/runtime.js');
    rt.injectStyles();
    const fr = [0.1, 0.2, 0.3, 0.45, 0.6, 0.75, 0.9];
    const wrap = document.createElement('div');
    wrap.id = 'sheet';
    wrap.style.cssText = 'display:inline-grid;grid-template-columns:150px repeat(8,56px);gap:4px 0;padding:10px;align-items:center';
    document.body.append(wrap);
    for (const name of names) {
      const label = document.createElement('div');
      label.textContent = `${name} · ${icons[name]?.motion}`;
      wrap.append(label);
      for (let k = 0; k <= fr.length; k++) {
        const cell = document.createElement('div');
        cell.style.cssText = 'display:grid;place-items:center;height:52px;' + (k === 0 ? 'background:#f4f4f5;border-radius:8px' : '');
        const svg = rt.createElement(icons[name], { size: 36, click: false });
        cell.append(svg);
        wrap.append(cell);
        if (k === 0) continue;
        svg.classList.add('ani-playing');
        // One clock for the whole icon: a part that starts later is shown where it is at that moment.
        const anims = svg.getAnimations({ subtree: true });
        const total = Math.max(0, ...anims.map((a) => a.effect.getComputedTiming().endTime));
        for (const a of anims) {
          a.pause();
          a.currentTime = fr[k - 1] * total;
        }
      }
    }
  }, names);
  await page.locator('#sheet').screenshot({ path: resolve(out) });
  console.log(resolve(out));
} finally {
  await browser.close();
  server.close();
}
