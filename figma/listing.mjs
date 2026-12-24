#!/usr/bin/env node
// The two images Figma asks for when the plugin is published: an icon (128 x 128) and a
// thumbnail (1920 x 1080). Drawn from the library's own icons, in the site's colours.
// Usage: node figma/listing.mjs   (after npm run build; writes figma/listing/*.png)
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { staticSvg } from '../src/static.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const { icons } = await import(pathToFileURL(join(root, 'dist', 'all.js')));
const out = join(here, 'listing');
mkdirSync(out, { recursive: true });

const PAPER = '#fbfaf8';
const INK = '#18181b';
const MUTED = '#71717a';
const ACCENT = '#ff4d2e';
const SHOWN = ['bell', 'heart', 'star', 'rocket', 'camera', 'send', 'sparkles', 'trophy', 'zap', 'map-pin', 'lightbulb', 'gem', 'crown', 'coins', 'eighth-notes', 'cloud-sun', 'gift', 'flame', 'compass', 'palette', 'person-cycling', 'umbrella', 'leaf', 'globe'];
// The manifest lists each icon once; dist/all.js also answers to older names.
const count = JSON.parse(readFileSync(join(root, 'dist', 'manifest.json'), 'utf8')).icons.length.toLocaleString('en-US');
const art = (name, size, color, strokeWidth = 2) => staticSvg(icons[name], { size, color, strokeWidth });
const page = (width, height, body) => `<!doctype html><meta charset="utf-8"><style>
  html, body { margin: 0; }
  body { width: ${width}px; height: ${height}px; overflow: hidden; font-family: Inter, -apple-system, "SF Pro Display", "Helvetica Neue", Arial, sans-serif; -webkit-font-smoothing: antialiased; }
  svg { display: block; }
</style>${body}`;

// The icon: the site's mark, white on the accent colour.
const icon = page(128, 128, `<div style="width:128px;height:128px;display:grid;place-items:center;background:${ACCENT}">${art('zap', 76, '#ffffff', 2.2)}</div>`);

// The thumbnail: what the plugin is, and a few of the icons.
const cover = page(1920, 1080, `<div style="position:relative;width:1920px;height:1080px;background:${PAPER};color:${INK}">
  <div style="position:absolute;left:128px;top:150px;display:flex;align-items:center;gap:36px">
    <div id="mark" style="width:168px;height:168px;border-radius:40px;display:grid;place-items:center;background:${ACCENT}">${art('zap', 100, '#ffffff', 2.2)}</div>
    <div id="title" style="font-size:176px;line-height:1;font-weight:700;letter-spacing:-0.04em">Anicon</div>
  </div>
  <div style="position:absolute;left:128px;top:392px;font-size:56px;line-height:1.2;font-weight:500">${count} free icons for Figma.</div>
  <div style="position:absolute;left:128px;top:468px;font-size:56px;line-height:1.2;font-weight:500;color:${MUTED}">Clean vectors here. Animated in code.</div>
  <div style="position:absolute;left:128px;top:640px;display:grid;grid-template-columns:repeat(12,72px);gap:68px">${SHOWN.map((name) => art(name, 72, INK)).join('')}</div>
</div>`);

const browser = await chromium.launch();
try {
  for (const [name, width, height, html] of [['icon', 128, 128, icon], ['cover', 1920, 1080, cover]]) {
    const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await tab.setContent(html);
    // The title's letters, not its line box, go level with the middle of the mark. Where
    // the letters sit in their box depends on the font this machine draws them in, so
    // they are measured: the rows of the title that have ink.
    const title = tab.locator('#title');
    if (await title.count()) {
      const box = await title.boundingBox();
      const mark = await tab.locator('#mark').boundingBox();
      const shot = PNG.sync.read(await tab.screenshot({ clip: box }));
      const inked = [];
      for (let y = 0; y < shot.height; y++) {
        for (let x = 0; x < shot.width; x++) {
          if (shot.data[(y * shot.width + x) * 4] < 128) { inked.push(y); break; }
        }
      }
      const letters = box.y + (inked[0] + inked[inked.length - 1] + 1) / 2;
      await title.evaluate((el, dy) => { el.style.transform = `translateY(${dy}px)`; }, Math.round(mark.y + mark.height / 2 - letters));
    }
    await tab.screenshot({ path: join(out, `${name}.png`) });
    await tab.close();
    console.log(`figma/listing/${name}.png (${width} x ${height})`);
  }
} finally {
  await browser.close();
}
