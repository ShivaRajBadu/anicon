#!/usr/bin/env node
// Render-level verification of every icon in headless Chromium:
//   1. rest:   the animated SVG at rest is pixel-identical to the original static icon
//   2. end:    after the animation finishes, the icon is back at its resting pose
//   3. motion: mid-animation frames visibly differ from rest (every icon really moves)
//   4. reach:  the keyframes are read by the build the way the browser plays them
//   5. runtime: React SSR + vanilla createElement + <ani-icon> produce the same markup
//   6. sound:  click sounds are opt-in, mutable, and toggles go up when switching on
// Usage: node tests/verify.mjs   (exit code 1 on any failure)
//   ANI_SAMPLE=40  render only every 40th icon, for a quick run while developing
//   ANI_DEBUG=dir  save the screenshots that are compared
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { loadSets, selectIcons } from '../src/artwork.mjs';
import { VAR } from '../src/compile.mjs';
import { PRESETS } from '../src/presets.mjs';
import { frames, place } from '../src/reach.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' };
// The static artwork each animated icon is compared with: the outline icons the build
// picks from the sets in data/, exactly as they were drawn.
const artwork = Object.fromEntries(Object.entries(selectIcons(loadSets(root)).icons).map(([name, icon]) => [name, { nodes: icon.nodes }]));

// React for the page. The package ships CommonJS, so wrap it as one ES module that the
// blank page maps the bare `react` import to (dist/react/* imports it that way).
async function reactModule() {
  const files = { react: 'react/cjs/react.development.js', scheduler: 'scheduler/cjs/scheduler.development.js', 'react-dom': 'react-dom/cjs/react-dom.development.js', 'react-dom/client': 'react-dom/cjs/react-dom-client.development.js' };
  const defs = await Promise.all(Object.entries(files).map(async ([name, file]) => `${JSON.stringify(name)}:function(module,exports,require){${await readFile(join(root, 'node_modules', file), 'utf8')}\n}`));
  const names = Object.keys(await import('react')).filter((k) => k !== 'default' && /^[A-Za-z_$][\w$]*$/.test(k));
  return `const process={env:{NODE_ENV:'development'}};const __defs={${defs.join(',')}};const __loaded={};
function __require(name){if(!__loaded[name]){const module=__loaded[name]={exports:{}};__defs[name](module,module.exports,__require);}return __loaded[name].exports}
const __React=__require('react');export default __React;export const {${names.join(',')}}=__React;
export const createRoot=__require('react-dom/client').createRoot;`;
}

const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/__blank') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end('<!doctype html><meta charset="utf-8"><script type="importmap">{"imports":{"react":"/__react.js"}}</script><body style="margin:0;background:#fff">');
  }
  if (path === '/__react.js') {
    res.writeHead(200, { 'content-type': 'text/javascript' });
    return res.end(await reactModule());
  }
  if (path === '/__artwork.json') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(artwork));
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
const SAMPLE = Math.max(1, Number(process.env.ANI_SAMPLE) || 1);
const failures = [];
let browser;

try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: COLS * CELL, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  const errors = [];
  const fetched = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('request', (r) => fetched.push(r.url()));
  await page.goto(`${base}/__blank`);

  const names = await page.evaluate(async ({ CELL, SIZE, COLS, SAMPLE }) => {
    const { icons } = await import('/dist/all.js');
    const rt = await import('/dist/runtime.js');
    rt.injectStyles();
    const data = { icons: await fetch('/__artwork.json').then((r) => r.json()) };
    const brands = (await fetch('/data/brands.json').then((r) => r.json())).brands;
    Object.assign(data.icons, brands);
    const names = Object.keys(data.icons).sort().filter((_, i) => i % SAMPLE === 0);
    const NS = 'http://www.w3.org/2000/svg';
    const grid = document.createElement('div');
    grid.id = 'grid';
    grid.style.cssText = `display:grid;grid-template-columns:repeat(${COLS},${CELL}px);grid-auto-rows:${CELL}px;width:${COLS * CELL}px;color:#000`;
    document.body.append(grid);
    window.__render = (mode, frac = 0, from = 0, to = names.length) => {
      grid.replaceChildren();
      for (const name of names.slice(from, to)) {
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
          // An accent is not part of the artwork: it ends as it rests, invisible.
          const cs = getComputedStyle(a.effect.target);
          const m = cs.transform === 'none' ? [1, 0, 0, 1, 0, 0] : cs.transform.match(/-?[\d.e-]+/g).map(Number);
          const identity = Math.abs(m[0] - 1) < 1e-3 && Math.abs(m[1]) < 1e-3 && Math.abs(m[2]) < 1e-3 && Math.abs(m[3] - 1) < 1e-3 && Math.abs(m[4]) < 1e-3 && Math.abs(m[5]) < 1e-3;
          const accent = a.effect.target.classList.contains('ani-fx');
          const ok = accent ? Number(cs.opacity) === 0 : identity && Number(cs.opacity) === 1 && (cs.strokeDasharray === 'none' || parseFloat(cs.strokeDashoffset) === 0);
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
    // Both report on the icons rendered last, by their position in the grid.
    window.__endMoved = () => [...grid.children].flatMap((cell, i) => (cell.querySelector('svg').dataset.endPose ? [i] : []));
    window.__noAnim = () => [...grid.children].flatMap((cell, i) => (cell.querySelector('svg').dataset.anims ? [] : [i]));
    // The accent lines of the icons rendered last: [how many, how many can be seen now].
    window.__accents = () => {
      const lines = [...grid.querySelectorAll('.ani-fx')];
      return [lines.length, lines.filter((el) => Number(getComputedStyle(el).opacity) > 0.5).length];
    };
    return names;
  }, { CELL, SIZE, COLS, SAMPLE });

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

  // The icons are rendered and compared a batch at a time: a single page holding every
  // icon mid-animation is too heavy for the browser to screenshot.
  const BATCH = 1000;
  // A clipped page screenshot, unlike an element screenshot, does not first wait for the
  // element to hold still. On a busy machine that wait can outlast the timeout.
  const grab = async () => PNG.sync.read(await page.screenshot({ clip: await page.locator('#grid').boundingBox(), timeout: 120000 }));
  const restBad = [];
  let restExact = 0;
  const restTwice = [];
  let animations = 0;
  const endBad = [];
  const still = [];
  const noAnim = [];
  // Accent lines are not part of the artwork: they may be seen only while an icon plays.
  const accents = { lines: 0, rest: 0, playing: 0, end: 0 };
  for (let from = 0; from < names.length; from += BATCH) {
    const batch = names.slice(from, from + BATCH);
    await page.setViewportSize({ width: COLS * CELL, height: Math.ceil(batch.length / COLS) * CELL });
    const shoot = async (mode, frac, a = from, b = from + batch.length) => {
      const count = await page.evaluate(([m, f, a, b]) => window.__render(m, f, a, b), [mode, frac, a, b]);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      return { png: await grab(), count };
    };
    const orig = (await shoot('orig')).png;
    const rest = (await shoot('rest')).png;
    accents.rest += (await page.evaluate(() => window.__accents()))[1];
    const end = await shoot('end');
    accents.end += (await page.evaluate(() => window.__accents()))[1];
    animations += end.count;
    noAnim.push(...(await page.evaluate(() => window.__noAnim())).map((i) => batch[i]));
    const endMoved = new Set((await page.evaluate(() => window.__endMoved())).map((i) => batch[i]));
    if (process.env.ANI_DEBUG) {
      const { writeFileSync } = await import('node:fs');
      const part = from / BATCH + 1;
      writeFileSync(`${process.env.ANI_DEBUG}/orig-${part}.png`, PNG.sync.write(orig));
      writeFileSync(`${process.env.ANI_DEBUG}/end-${part}.png`, PNG.sync.write(end.png));
      writeFileSync(`${process.env.ANI_DEBUG}/rest-${part}.png`, PNG.sync.write(rest));
    }
    const mids = [];
    for (const f of [0.08, 0.2, 0.35, 0.55]) mids.push((await shoot('mid', f)).png);
    const [lines, playing] = await page.evaluate(() => window.__accents());
    accents.lines += lines;
    accents.playing += playing;

    // A cell that differs at rest is looked at again, on its own. Late in a long run the
    // browser now and then rasterises a path a shade differently (seen on the static
    // reference of one icon in 6,989: a few grey levels on some edge pixels, and not in a
    // fresh page). A difference in the icon itself is still there the second time.
    const again = new Map();
    for (const [i, name] of batch.entries()) {
      if (cellDiff(orig, rest, i) === 0) continue;
      const one = [from + i, from + i + 1];
      again.set(name, cellDiff((await shoot('orig', 0, ...one)).png, (await shoot('rest', 0, ...one)).png, 0));
    }
    restTwice.push(...[...again].filter(([, r]) => r === 0).map(([name]) => name));

    batch.forEach((name, i) => {
      const r = again.get(name) ?? 0;
      if (r === 0) restExact++;
      else restBad.push(`${name}(${r}px)`);
      // A non-identity end transform is only allowed for symmetric turns that look identical.
      const e = perceptual(orig, end.png, i);
      if ((endMoved.has(name) && e > 2) || e > 12) endBad.push(`${name}(${e})`);
      const moved = Math.max(...mids.map((m) => perceptual(orig, m, i)));
      if (moved < 3) still.push(`${name}(${moved})`);
    });
  }

  console.log(`icons: ${names.length}, running animations when played: ${animations}`);
  console.log(`rest pixel-identical to static artwork: ${restExact}/${names.length}${restTwice.length ? ` (on a second look: ${restTwice.join(', ')})` : ''}`);
  console.log(`returns to rest after animation: ${names.length - endBad.length}/${names.length}`);
  console.log(`visibly moves mid-animation: ${names.length - still.length}/${names.length}`);
  console.log(`accent lines: ${accents.lines}, seen at rest ${accents.rest}, while playing ${accents.playing}, after the animation ${accents.end}`);
  if (accents.rest || accents.end || accents.playing !== accents.lines) failures.push(`accent lines must show only while an icon plays: ${JSON.stringify(accents)}`);
  if (restBad.length) failures.push(`rest differs from static artwork: ${restBad.join(', ')}`);
  if (endBad.length) failures.push(`end pose differs from rest: ${endBad.join(', ')}`);
  if (still.length) failures.push(`no visible motion: ${still.join(', ')}`);
  if (noAnim.length) failures.push(`no animations attached: ${noAnim.join(', ')}`);

  // The build reads where a part passes from the keyframes of its preset (src/reach.mjs),
  // to keep a base and its badge apart. What it reads must be what the browser plays: at
  // every keyframe of every preset, with and without motion variables.
  const readings = [];
  for (const anim of Object.keys(PRESETS)) {
    for (const vars of [{}, { amp: 0.5, deg: '90deg', dx: 1, dy: -1, s: 0.75, dist: '4px' }]) {
      const keys = frames(anim, vars).map(([percent, pose]) => [percent, place([0, 0, 1, 0, 0, 1], pose, 0, 0)]);
      if (keys.length) readings.push({ anim, style: Object.entries(vars).map(([k, v]) => `${VAR[k]}:${v}`).join(';'), keys });
    }
  }
  const misread = await page.evaluate((readings) => readings.flatMap(({ anim, style, keys }) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('class', 'ani ani-playing');
    path.setAttribute('class', `ani-x ani-${anim}`);
    path.setAttribute('d', 'M4 12h16');
    path.setAttribute('style', style);
    svg.append(path);
    document.body.append(svg);
    const [a] = path.getAnimations();
    a.pause();
    const t = a.effect.getComputedTiming();
    // matrix(a, b, c, d, e, f) takes (0,0) to (e,f), (1,0) to (a+e, b+f) and (0,1) to (c+e, d+f).
    const off = keys.filter(([percent, [e, f, x1, y1, x2, y2]]) => {
      a.currentTime = t.delay + (percent / 100) * t.duration;
      const css = getComputedStyle(path).transform;
      const played = css === 'none' ? [1, 0, 0, 1, 0, 0] : css.match(/-?[\d.e-]+/g).map(Number);
      return [x1 - e, y1 - f, x2 - e, y2 - f, e, f].some((v, k) => Math.abs(v - played[k]) > 1e-3);
    });
    svg.remove();
    return off.length ? [`${anim}${style ? ' with variables' : ''} at ${off.map(([percent]) => `${percent}%`).join(' ')}`] : [];
  }), readings);
  console.log(`keyframes read the way the browser plays them: ${readings.length - misread.length}/${readings.length}`);
  if (misread.length) failures.push(`keyframes misread: ${misread.join(', ')}`);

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
    return grab();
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
    const el = document.createElement('ani-icon');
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
      const el = document.createElement('ani-icon');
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

  // Click sounds. A stand-in for the audio device records what each click plays, so these
  // checks read the real samples: `null` when nothing played, else level, length and pitch.
  // The sounds load on demand: nothing so far has asked for one, and the first icon
  // rendered with `sound` fetches them.
  const isSounds = (url) => url.includes('/dist/sounds.js');
  const fetchedEarly = fetched.some(isSounds);
  const asked = page.waitForRequest((r) => isSounds(r.url()), { timeout: 10000 }).then(() => true, () => false);
  await page.evaluate(async () => {
    const { icons } = await import('/dist/all.js');
    const rt = await import('/dist/runtime.js');
    rt.createElement(icons.bell, { sound: true });
  });
  const fetchedOnDemand = await asked;
  const sound = await page.evaluate(async () => {
    const { icons } = await import('/dist/all.js');
    const rt = await import('/dist/runtime.js');
    await import('/dist/element.js');
    const React = await import('react');
    const RealAudioContext = window.AudioContext;
    const made = [];
    const wakers = [];
    let blocked = false; // true: behave like a browser that holds audio until a gesture
    const RATE = 48000;
    const QUIET_AFTER = RATE * 1.2; // every sound and its echo is over by then
    window.AudioContext = class extends OfflineAudioContext {
      constructor() { super(1, RATE * 1.5, RATE); this.awake = !blocked; made.push(this); }
      get state() { return super.state === 'closed' ? 'closed' : this.awake ? 'running' : 'suspended'; }
      resume() { return this.awake ? Promise.resolve() : new Promise((done) => wakers.push(() => { this.awake = true; done(); })); }
    };
    const pitch = (d, from, to) => {
      let crossings = 0;
      for (let i = from + 1; i < to; i++) if (d[i - 1] < 0 !== d[i] < 0) crossings++;
      return Math.round(crossings / 2 / ((to - from) / RATE));
    };
    const heard = async (action) => {
      await action();
      const ctx = made.pop();
      if (!ctx) return null;
      const d = (await ctx.startRendering()).getChannelData(0);
      let peak = 0;
      let first = -1;
      let last = 0;
      for (let i = 0; i < d.length; i++) {
        const a = Math.abs(d[i]);
        if (a > peak) peak = a;
        if (a > 1e-3) { if (first < 0) first = i; last = i; }
      }
      if (first < 0) return { peak, start: 0, ms: 0, hz: [0, 0], tail: 0 };
      const win = Math.min(1440, (last - first) >> 1);
      const tail = d.subarray(QUIET_AFTER).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      return { peak: +peak.toFixed(3), start: +(first / (RATE / 1000)).toFixed(1), ms: Math.round(last / (RATE / 1000)), hz: [pitch(d, first, first + win), pitch(d, last - win, last)], tail };
    };
    const click = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const until = async (test) => { for (let i = 0; !test(); i++) { if (i > 300) throw new Error(`timed out waiting for ${test}`); await new Promise((r) => setTimeout(r, 10)); } };
    const out = { named: {}, wrongSound: [] };

    // With the sounds loaded, a click plays at once.
    await rt.loadSounds();
    const { names } = await import('/dist/sounds.js');
    out.count = names.length;

    // Every sound renders, and every icon has one.
    for (const name of names) out.named[name] = await heard(() => rt.playSound(name));
    out.unknown = await heard(() => { rt.playSound('nope'); rt.playSound('constructor'); rt.playSound(null); });
    for (const [name, icon] of Object.entries(icons)) if (![...names, 'toggle'].includes(rt.soundFor(icon))) out.wrongSound.push(name);
    out.bellSound = rt.soundFor(icons.bell);
    out.fits = ['camera', 'coins', 'trash', 'lock-open', 'send', 'bell-off', 'file-text'].map((name) => rt.soundFor(icons[name])).join();

    // Opt-in per icon; a static icon stays silent.
    out.attrs = [rt.createElement(icons.bell), rt.createElement(icons.bell, { sound: true }), rt.createElement(icons.bell, { sound: 'tick' }), rt.createElement(icons['menu-toggle'], { sound: true })].map((svg) => svg.getAttribute('data-ani-sound'));
    out.silentByDefault = await heard(() => click(rt.createElement(icons.bell)));
    out.optedIn = await heard(() => click(rt.createElement(icons.bell, { sound: true })));
    out.picked = await heard(() => click(rt.createElement(icons.bell, { sound: 'tick' })));
    out.staticIcon = await heard(() => click(rt.createElement(icons.bell, { sound: true, trigger: 'none' })));

    // A toggle goes up when it switches on and down when it switches off.
    const menu = rt.createElement(icons['menu-toggle'], { sound: true });
    out.toggleOn = await heard(() => click(menu));
    out.toggleOff = await heard(() => click(menu));

    // Mute silences everything, is announced, and is remembered for the next page load.
    const announced = [];
    document.addEventListener('ani-mute', (e) => announced.push(e.detail.muted));
    rt.setMuted(true);
    out.muted = { state: rt.isMuted(), stored: localStorage.getItem('anicon-muted'), click: await heard(() => click(rt.createElement(icons.bell, { sound: true }))), named: await heard(() => rt.playSound('pop')) };
    out.nextLoad = (await import('/dist/runtime.js?next-page-load')).isMuted();
    rt.setMuted(false);
    out.unmuted = { state: rt.isMuted(), stored: localStorage.getItem('anicon-muted'), click: await heard(() => click(rt.createElement(icons.bell, { sound: true }))) };
    out.announced = announced;

    // Web component and placeholders.
    const el = document.createElement('ani-icon');
    el.setAttribute('name', 'bell');
    el.setAttribute('sound', '');
    document.body.append(el);
    const holder = document.createElement('div');
    holder.innerHTML = '<i data-anicon="bell" data-sound></i><i data-anicon="bell"></i>';
    document.body.append(holder);
    rt.createIcons({ icons, root: holder });
    out.element = { attr: el.firstElementChild.getAttribute('data-ani-sound'), click: await heard(() => click(el.firstElementChild)), placeholders: [...holder.children].map((svg) => svg.getAttribute('data-ani-sound')) };
    el.setAttribute('sound', 'pop');
    out.element.changed = el.firstElementChild.getAttribute('data-ani-sound');

    // React components, rendered in the page.
    const { default: Bell } = await import('/dist/react/icons/bell.js');
    const { default: MenuToggle } = await import('/dist/react/icons/menu-toggle.js');
    const mount = async (element) => {
      const host = document.body.appendChild(document.createElement('div'));
      React.createRoot(host).render(element);
      await until(() => host.firstElementChild);
      return host.firstElementChild;
    };
    const rBell = await mount(React.createElement(Bell, { sound: true }));
    const rQuiet = await mount(React.createElement(Bell));
    const rMenu = await mount(React.createElement(MenuToggle, { sound: true }));
    const rHeldOn = await mount(React.createElement(MenuToggle, { sound: true, on: true }));
    out.react = { attr: rBell.getAttribute('data-ani-sound'), leaked: rBell.hasAttribute('sound'), click: await heard(() => click(rBell)), quiet: await heard(() => click(rQuiet)) };
    out.react.toggleOn = await heard(() => click(rMenu));
    await until(() => rMenu.getAttribute('data-state') === 'on');
    out.react.toggleOff = await heard(() => click(rMenu));
    out.react.controlledOff = await heard(() => click(rHeldOn)); // shown on, so the click asks for off

    // Sounds asked for while the browser still blocks audio must not all fire once it wakes.
    blocked = true;
    out.afterBlock = await heard(async () => {
      for (let i = 0; i < 3; i++) rt.playSound('pop');
      await new Promise((r) => setTimeout(r, 650));
      rt.playSound('tick'); // asked just before audio wakes: this one should play
      wakers.splice(0).forEach((wake) => wake());
      await new Promise((r) => setTimeout(r, 0));
    });

    // Leave a real audio device and one sounding icon for a trusted click.
    window.AudioContext = class extends RealAudioContext {
      constructor() { super(); window.__audio = { ctx: this, voices: 0 }; }
      createGain() { window.__audio.voices++; return super.createGain(); }
    };
    const live = rt.createElement(icons.bell, { size: 40, sound: true });
    live.id = 'live-sound';
    live.style.cssText = 'position:fixed;left:0;top:0;z-index:9;background:#fff';
    document.body.append(live);
    return out;
  });
  await page.click('#live-sound');
  sound.device = await page.evaluate(() => (window.__audio ? { state: window.__audio.ctx.state, voices: window.__audio.voices } : null));

  const good = (h) => h && h.peak >= 0.05 && h.peak <= 0.95 && h.start <= 5 && h.ms <= 1000 && h.tail < 1e-4;
  const rises = (h) => good(h) && h.hz[1] > h.hz[0] * 1.2;
  const falls = (h) => good(h) && h.hz[1] < h.hz[0] * 0.8;
  const soundBad = [];
  let soundChecks = 0;
  const expect = (ok, what, got) => { soundChecks++; if (!ok) soundBad.push(`${what}: ${JSON.stringify(got)}`); };
  expect(!fetchedEarly && fetchedOnDemand, 'the sounds are fetched only once an icon asks for sound', { fetchedEarly, fetchedOnDemand });
  for (const [name, h] of Object.entries(sound.named)) expect(good(h), `"${name}" should be a short, clean sound`, h);
  expect(rises(sound.named.up) && falls(sound.named.down), 'up should rise and down should fall', [sound.named.up, sound.named.down]);
  expect(sound.unknown === null, 'unknown sound names stay silent', sound.unknown);
  expect(!sound.wrongSound.length && sound.bellSound === 'ding', 'every icon has a sound and bells ding', [sound.wrongSound.slice(0, 5), sound.bellSound]);
  expect(sound.fits === 'shutter,coin,trash,unlock,whoosh,down,paper', 'an icon sounds like what it shows', sound.fits);
  expect(JSON.stringify(sound.attrs) === '[null,"ding","tick","toggle"]', 'data-ani-sound follows the sound option', sound.attrs);
  expect(sound.silentByDefault === null && sound.staticIcon === null, 'icons are silent unless they opt in, and static icons always', [sound.silentByDefault, sound.staticIcon]);
  expect(good(sound.optedIn) && good(sound.picked) && sound.picked.ms < sound.optedIn.ms, 'an icon with sound plays it on click, and a picked sound replaces its own', [sound.optedIn, sound.picked]);
  expect(rises(sound.toggleOn) && falls(sound.toggleOff), 'a toggle goes up when switched on and down when switched off', [sound.toggleOn, sound.toggleOff]);
  expect(sound.muted.state === true && sound.muted.stored === '1' && sound.muted.click === null && sound.muted.named === null && sound.nextLoad === true, 'mute silences every sound and is remembered', [sound.muted, sound.nextLoad]);
  expect(sound.unmuted.state === false && sound.unmuted.stored === null && good(sound.unmuted.click), 'unmute brings the sound back', sound.unmuted);
  expect(JSON.stringify(sound.announced) === '[true,false]', 'ani-mute announces each change', sound.announced);
  expect(sound.element.attr === 'ding' && good(sound.element.click) && sound.element.changed === 'pop' && JSON.stringify(sound.element.placeholders) === '["ding",null]', '<ani-icon sound> and data-sound placeholders', sound.element);
  expect(sound.react.attr === 'ding' && !sound.react.leaked && good(sound.react.click) && sound.react.quiet === null, 'React: sound prop', sound.react);
  expect(rises(sound.react.toggleOn) && falls(sound.react.toggleOff) && falls(sound.react.controlledOff), 'React: toggles go up when switched on and down when switched off', sound.react);
  // Had the three blocked pops played late, the result would be longer and lower than a tick.
  expect(good(sound.afterBlock) && sound.afterBlock.hz[0] > 1200 && sound.afterBlock.ms < 130, 'sounds requested while audio was blocked are dropped, not played late', sound.afterBlock);
  // How a machine without a sound card (CI) starts its audio device is not ours to assert:
  // require only that a trusted click reaches a live one.
  expect(sound.device && sound.device.state !== 'closed', 'a real click reaches the audio device', sound.device);
  console.log(`click sounds (${sound.count}): ${Object.entries(sound.named).map(([name, h]) => `${name} ${h ? `${h.ms}ms` : 'silent'}`).join(', ')}`);
  console.log(`click sound behaviours: ${soundChecks - soundBad.length}/${soundChecks}; audio device on a real click: ${JSON.stringify(sound.device)}`);
  if (soundBad.length) failures.push(...soundBad.map((s) => `sound: ${s}`));
  if (errors.length) failures.push(`browser errors: ${errors.join(' | ')}`);
} finally {
  await browser?.close();
  server.close();
}

if (failures.length) {
  console.error(`\nFAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(SAMPLE > 1 ? `\nRender checks passed for a sample: every ${SAMPLE}th icon. Run without ANI_SAMPLE to check them all.` : '\nAll render checks passed.');
