#!/usr/bin/env node
// Render-level verification of every icon in headless Chromium:
//   1. rest:   the animated SVG at rest is pixel-identical to the original static icon
//   2. end:    after the animation finishes, the icon is back at its resting pose
//   3. motion: mid-animation frames visibly differ from rest (every icon really moves)
//   4. runtime: React SSR + vanilla createElement + <animated-icon> produce the same markup
// Usage: node tests/verify.mjs   (exit code 1 on any failure)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/__blank') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff">');
  }
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const CELL = 40;
const SIZE = 32;
const COLS = 50;
const failures = [];
let browser;

try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: COLS * CELL, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${base}/__blank`);

  const names = await page.evaluate(async ({ CELL, SIZE, COLS }) => {
    const { icons } = await import('/dist/all.js');
    const rt = await import('/dist/runtime.js');
    rt.injectStyles();
    const data = await fetch('/data/icons.json').then((r) => r.json());
    const brands = (await fetch('/data/brands.json').then((r) => r.json())).brands;
    Object.assign(data.icons, brands);
    const names = Object.keys(data.icons).sort();
    const NS = 'http://www.w3.org/2000/svg';
    const grid = document.createElement('div');
    grid.id = 'grid';
    grid.style.cssText = `display:grid;grid-template-columns:repeat(${COLS},${CELL}px);grid-auto-rows:${CELL}px;width:${COLS * CELL}px;color:#000`;
    document.body.append(grid);
    window.__render = (mode, frac = 0) => {
      grid.replaceChildren();
      for (const name of names) {
        const cell = document.createElement('div');
        cell.style.cssText = `display:grid;place-items:center;width:${CELL}px;height:${CELL}px;overflow:hidden`;
        let svg;
        if (mode === 'orig') {
          svg = document.createElementNS(NS, 'svg');
          const filled = name in brands;
          for (const [k, v] of Object.entries({ width: SIZE, height: SIZE, viewBox: '0 0 24 24', fill: filled ? 'currentColor' : 'none', stroke: filled ? 'none' : 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) svg.setAttribute(k, v);
          for (const [tag, attrs] of data.icons[name].nodes) {
            const el = document.createElementNS(NS, tag);
            for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
            svg.append(el);
          }
        } else {
          svg = rt.createElement(icons[name], { size: SIZE, click: false });
        }
        cell.append(svg);
        grid.append(cell);
      }
      if (mode === 'orig' || mode === 'rest') return 0;
      let count = 0;
      for (const svg of grid.querySelectorAll('svg')) svg.classList.add('ani-playing');
      // One getAnimations() call: per-element calls would force a style recalc each time.
      const anims = document.getAnimations();
      for (const a of anims) {
        const svg = a.effect.target.closest('svg');
        svg.dataset.anims = Number(svg.dataset.anims || 0) + 1;
      }
      for (const a of anims) {
        count++;
        if (mode === 'end') {
          a.finish();
          // Numeric end pose: transform identity (or a full turn), opacity 1, no dash offset.
          const cs = getComputedStyle(a.effect.target);
          const m = cs.transform === 'none' ? [1, 0, 0, 1, 0, 0] : cs.transform.match(/-?[\d.e-]+/g).map(Number);
          const identity = Math.abs(m[0] - 1) < 1e-3 && Math.abs(m[1]) < 1e-3 && Math.abs(m[2]) < 1e-3 && Math.abs(m[3] - 1) < 1e-3 && Math.abs(m[4]) < 1e-3 && Math.abs(m[5]) < 1e-3;
          const ok = identity && Number(cs.opacity) === 1 && (cs.strokeDasharray === 'none' || parseFloat(cs.strokeDashoffset) === 0);
          if (!ok) a.effect.target.closest('svg').dataset.endPose = 'moved';
        }
        else {
          a.pause();
          const t = a.effect.getComputedTiming();
          a.currentTime = t.delay + frac * t.duration;
        }
      }
      return count;
    };
    window.__endMoved = () => names.filter((n, i) => grid.children[i].querySelector('svg').dataset.endPose);
    window.__noAnim = () => names.filter((n, i) => !grid.children[i].querySelector('svg').dataset.anims);
    return names;
  }, { CELL, SIZE, COLS });

  const rows = Math.ceil(names.length / COLS);
  await page.setViewportSize({ width: COLS * CELL, height: rows * CELL });
  const shoot = async (mode, frac) => {
    const count = await page.evaluate(([m, f]) => window.__render(m, f), [mode, frac]);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const buf = await page.locator('#grid').screenshot();
    return { png: PNG.sync.read(buf), count };
  };
  // Exact pixel difference count within one cell.
  const cellDiff = (a, b, i) => {
    const x0 = (i % COLS) * CELL;
    const y0 = Math.floor(i / COLS) * CELL;
    let n = 0;
    for (let y = y0; y < y0 + CELL; y++) {
      for (let x = x0; x < x0 + CELL; x++) {
        const k = (y * a.width + x) * 4;
        if (a.data[k] !== b.data[k] || a.data[k + 1] !== b.data[k + 1] || a.data[k + 2] !== b.data[k + 2]) n++;
      }
    }
    return n;
  };
  // Perceptual difference: 3x3 box-blurred grey levels, so anti-aliasing noise from
  // GPU-composited (transformed) layers does not count, but any real displacement does.
  const blurCell = (img, i) => {
    const x0 = (i % COLS) * CELL;
    const y0 = Math.floor(i / COLS) * CELL;
    const g = (x, y) => (x < 0 || y < 0 || x >= CELL || y >= CELL ? 255 : img.data[((y0 + y) * img.width + x0 + x) * 4]);
    const out = new Float32Array(CELL * CELL);
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += g(x + dx, y + dy);
      out[y * CELL + x] = s / 9;
    }
    return out;
  };
  const perceptual = (a, b, i) => {
    const A = blurCell(a, i);
    const B = blurCell(b, i);
    let n = 0;
    for (let k = 0; k < A.length; k++) if (Math.abs(A[k] - B[k]) > 48) n++;
    return n;
  };

  const orig = (await shoot('orig')).png;
  const rest = (await shoot('rest')).png;
  const end = await shoot('end');
  const noAnim = await page.evaluate(() => window.__noAnim());
  const endMoved = new Set(await page.evaluate(() => window.__endMoved()));
  if (process.env.LM_DEBUG) {
    const { writeFileSync } = await import('node:fs');
    writeFileSync(`${process.env.LM_DEBUG}/orig.png`, PNG.sync.write(orig));
    writeFileSync(`${process.env.LM_DEBUG}/end.png`, PNG.sync.write(end.png));
    writeFileSync(`${process.env.LM_DEBUG}/rest.png`, PNG.sync.write(rest));
  }
  const mids = [];
  for (const f of [0.08, 0.2, 0.35, 0.55]) mids.push((await shoot('mid', f)).png);

  const restBad = [];
  let restExact = 0;
  const endBad = [];
  const still = [];
  names.forEach((name, i) => {
    const r = cellDiff(orig, rest, i);
    if (r === 0) restExact++;
    else restBad.push(`${name}(${r}px)`);
    // A non-identity end transform is only allowed for symmetric turns that look identical.
    const e = perceptual(orig, end.png, i);
    if ((endMoved.has(name) && e > 2) || e > 12) endBad.push(`${name}(${e})`);
    const moved = Math.max(...mids.map((m) => perceptual(orig, m, i)));
    if (moved < 3) still.push(`${name}(${moved})`);
  });

  console.log(`icons: ${names.length}, running animations when played: ${end.count}`);
  console.log(`rest pixel-identical to static artwork: ${restExact}/${names.length}`);
  console.log(`returns to rest after animation: ${names.length - endBad.length}/${names.length}`);
  console.log(`visibly moves mid-animation: ${names.length - still.length}/${names.length}`);
  if (restBad.length) failures.push(`rest differs from static artwork: ${restBad.join(', ')}`);
  if (endBad.length) failures.push(`end pose differs from rest: ${endBad.join(', ')}`);
  if (still.length) failures.push(`no visible motion: ${still.join(', ')}`);
  if (noAnim.length) failures.push(`no animations attached: ${noAnim.join(', ')}`);

  // Toggles: switching on visibly changes the icon; switching back restores it exactly.
  const toggleNames = await page.evaluate(async () => (await fetch('/dist/manifest.json').then((r) => r.json())).icons.filter((i) => i.categories.includes('toggles')).map((i) => i.name));
  await page.setViewportSize({ width: COLS * CELL, height: CELL * 2 });
  const toggleShot = async (state) => {
    await page.evaluate(([names, state, SIZE, CELL, COLS]) => {
      const grid = document.getElementById('grid');
      if (!grid.dataset.toggles) {
        grid.dataset.toggles = '1';
        grid.replaceChildren();
        return import('/dist/all.js').then(({ icons }) => import('/dist/runtime.js').then((rt) => {
          for (const n of names) {
            const cell = document.createElement('div');
            cell.style.cssText = `display:grid;place-items:center;width:${CELL}px;height:${CELL}px;overflow:hidden`;
            cell.append(rt.createElement(icons[n], { size: SIZE }));
            grid.append(cell);
          }
        }));
      }
      return import('/dist/runtime.js').then((rt) => { for (const svg of grid.querySelectorAll('svg')) rt.setState(svg, state); });
    }, [toggleNames, state, SIZE, CELL, COLS]);
    await page.waitForTimeout(900);
    return PNG.sync.read(await page.locator('#grid').screenshot());
  };
  const tOff = await toggleShot(false);
  const tOn = await toggleShot(true);
  const tBack = await toggleShot(false);
  const toggleBad = [];
  toggleNames.forEach((n, i) => {
    const changed = perceptual(tOff, tOn, i);
    const restored = perceptual(tOff, tBack, i);
    if (changed < 15 || restored > 2) toggleBad.push(`${n}(changed ${changed}, restored diff ${restored})`);
  });
  console.log(`toggles switch on and back cleanly: ${toggleNames.length - toggleBad.length}/${toggleNames.length}`);
  if (toggleBad.length) failures.push(`toggle states: ${toggleBad.join(', ')}`);
  const toggleEvents = await page.evaluate(async () => {
    const { icons } = await import('/dist/all.js');
    const rt = await import('/dist/runtime.js');
    await import('/dist/element.js');
    const svg = rt.createElement(icons['menu-toggle']);
    document.body.append(svg);
    const seen = [];
    svg.addEventListener('ani-toggle', (e) => seen.push(e.detail.on));
    svg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    svg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const el = document.createElement('animated-icon');
    el.setAttribute('name', 'play-toggle');
    document.body.append(el);
    el.firstElementChild.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return { seen, hostState: el.getAttribute('state'), svgState: el.firstElementChild.getAttribute('data-state') };
  });
  console.log('toggle events:', JSON.stringify(toggleEvents));
  if (JSON.stringify(toggleEvents.seen) !== '[true,false]' || toggleEvents.hostState !== 'on' || toggleEvents.svgState !== 'on') failures.push(`toggle events wrong: ${JSON.stringify(toggleEvents)}`);

  // Runtime parity: string renderer, DOM renderer, web component.
  const parity = await page.evaluate(async () => {
    const { icons } = await import('/dist/all.js');
    const rt = await import('/dist/runtime.js');
    await import('/dist/element.js');
    const out = [];
    for (const name of ['bell', 'trash', 'trash-2', 'circle-check', 'loader', 'brand-github', 'menu-toggle']) {
      const fromString = new DOMParser().parseFromString(rt.toSvg(icons[name]), 'image/svg+xml').documentElement;
      const fromDom = rt.createElement(icons[name]);
      const el = document.createElement('animated-icon');
      el.setAttribute('name', name);
      document.body.append(el);
      const fromWc = el.firstElementChild;
      const norm = (s) => new XMLSerializer().serializeToString(s);
      out.push(norm(fromString) === norm(fromDom) && norm(fromDom) === norm(fromWc) ? null : name);
    }
    // Click replays the animation.
    const svg = rt.createElement(icons.bell);
    document.body.append(svg);
    svg.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const running = svg.getAnimations({ subtree: true }).length;
    // Loop trigger keeps iterating.
    const loop = rt.createElement(icons.bell, { trigger: 'loop' });
    document.body.append(loop);
    const iters = loop.getAnimations({ subtree: true }).map((a) => a.effect.getComputedTiming().iterations);
    return { mismatched: out.filter(Boolean), clickRunning: running, loopIterations: iters };
  });
  console.log('runtime parity:', JSON.stringify(parity));
  if (parity.mismatched.length) failures.push(`renderer mismatch: ${parity.mismatched.join(', ')}`);
  if (!parity.clickRunning) failures.push('click did not start an animation');
  if (!parity.loopIterations.length || parity.loopIterations.some((n) => n !== Infinity)) failures.push('loop trigger is not infinite');
  if (errors.length) failures.push(`browser errors: ${errors.join(' | ')}`);
} finally {
  await browser?.close();
  server.close();
}

if (failures.length) {
  console.error(`\nFAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nAll render checks passed.');
