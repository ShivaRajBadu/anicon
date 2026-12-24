#!/usr/bin/env node
// The Figma plugin, as far as it can be tested outside Figma:
//   1. shape:   the manifest names real files and asks for no network, and code.js is
//               type-checked against Figma's own API typings
//   2. panel:   the built panel in headless Chromium, at its real size: few tiles in the
//               document, search, categories, a hover that plays, the options
//   3. canvas:  code.js runs against a stand-in for the document. A click or a drop puts
//               a named frame where it belongs, and the library command builds a
//               component for every icon, with pages, a cover and the licenses
//   4. artwork: every SVG the panel sends is pixel-identical to the library's own icon
//               at rest
// The stand-in follows the typings, so it shows that the two halves of the plugin agree
// and that the artwork is right. It cannot show Figma itself importing that artwork: the
// plugin still has to be run once in Figma (figma/README.md).
// Usage: node tests/figma.mjs   (after npm run build; exit code 1 on any failure)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const plugin = join(root, 'figma', 'plugin');
if (!existsSync(join(plugin, 'ui.html'))) {
  console.error('No figma/plugin/ui.html: run npm run build first.');
  process.exit(1);
}
const failures = [];
let checks = 0;
const expect = (ok, what, got) => {
  checks++;
  if (!ok) failures.push(got === undefined ? what : `${what}: ${JSON.stringify(got)}`.slice(0, 700));
};
const icons = JSON.parse(readFileSync(join(root, 'dist', 'manifest.json'), 'utf8')).icons;
const site = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).homepage;
const counted = (n) => `${n.toLocaleString('en-US')} ${n === 1 ? 'icon' : 'icons'}`;

// ---- 1: shape ---------------------------------------------------------------
const manifest = JSON.parse(readFileSync(join(plugin, 'manifest.json'), 'utf8'));
const html = readFileSync(join(plugin, 'ui.html'), 'utf8');
const commands = (manifest.menu || []).filter((m) => m.command).map((m) => m.command);
expect(manifest.name && manifest.id && manifest.api === '1.0.0', 'the manifest has a name, an id and the API version', manifest);
expect(existsSync(join(plugin, manifest.main)) && existsSync(join(plugin, manifest.ui)), 'the manifest names files that exist', [manifest.main, manifest.ui]);
expect(manifest.documentAccess === 'dynamic-page' && JSON.stringify(manifest.editorType) === '["figma"]', 'the manifest loads pages on demand, in Figma Design', [manifest.documentAccess, manifest.editorType]);
expect(JSON.stringify(manifest.networkAccess) === '{"allowedDomains":["none"]}', 'the plugin asks for no network access', manifest.networkAccess);
expect(JSON.stringify(commands) === '["browse","library"]', 'the menu offers the two commands the panel knows', commands);
expect(!/__DATA__|__JS__|__CSS__/.test(html) && !/<script[^>]+src=|<link[^>]+href=|@import|url\(\s*["']?https?:/i.test(html), 'the panel is one file: nothing left to fill in, nothing loaded from elsewhere');
const size = statSync(join(plugin, 'ui.html')).size;
expect(size < 1.5e6, 'the panel stays under 1.5 MB', size);
const tsc = spawnSync(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', join(root, 'figma', 'tsconfig.json')], { encoding: 'utf8' });
expect(tsc.status === 0, 'code.js type-checks against the Figma plugin API', (tsc.stdout || tsc.stderr || '').trim().split('\n').slice(0, 6));
console.log(`figma shape: manifest "${manifest.name}", panel ${(size / 1024).toFixed(0)} kB in one file, code.js ${tsc.status === 0 ? 'type-checks against' : 'FAILS the type check against'} the Figma API typings`);

// ---- a stand-in for the document side of Figma --------------------------------
// It lives in the page that hosts the panel. Its shape is what the typings describe, and
// it is strict where Figma is: text needs its font loaded, a resize needs a real size, a
// documentation link has to be a URL, an instance takes no children.
function makeFigma({ markup, command, stored }) {
  const fonts = new Set();
  const key = (font) => `${font.family} ${font.style}`;
  const dropHandlers = [];
  let panel = null;
  let ids = 0;

  function make(type, more) {
    const node = { id: String(++ids), type, name: type, x: 0, y: 0, width: 100, height: 100, children: [], parent: null, data: {}, fills: [] };
    node.appendChild = (child) => {
      if (node.type === 'INSTANCE') throw new Error('Cannot move node. New parent is an instance or is inside of an instance');
      if (child.parent) child.parent.children.splice(child.parent.children.indexOf(child), 1);
      child.parent = node;
      node.children.push(child);
    };
    node.insertChild = (index, child) => {
      node.appendChild(child);
      node.children.splice(node.children.indexOf(child), 1);
      node.children.splice(index, 0, child);
    };
    node.setPluginData = (k, v) => { node.data[k] = v; };
    node.resize = (w, h) => {
      if (!(w >= 0.01) || !(h >= 0.01)) throw new Error(`in resize: expected a width and a height of at least 0.01, got ${w} x ${h}`);
      node.width = w;
      node.height = h;
      if (node.reflow) node.reflow();
    };
    return Object.assign(node, more);
  }

  // Text: about as wide as its letters, wrapped when its width is fixed.
  function makeText() {
    const node = make('TEXT', { name: 'Text', width: 0, height: 14 });
    const own = { fontName: { family: 'Inter', style: 'Regular' }, fontSize: 12, characters: '', textAutoResize: 'WIDTH_AND_HEIGHT' };
    node.reflow = () => {
      const wide = own.fontSize * 0.55;
      const lines = own.characters.split('\n');
      if (own.textAutoResize === 'HEIGHT') {
        const fit = Math.max(1, Math.floor(node.width / wide));
        node.height = Math.ceil(lines.reduce((n, line) => n + Math.max(1, Math.ceil(line.length / fit)), 0) * own.fontSize * 1.2);
      } else {
        node.width = Math.ceil(Math.max(...lines.map((line) => line.length)) * wide);
        node.height = Math.ceil(lines.length * own.fontSize * 1.2);
      }
    };
    const needsFont = (font) => { if (!fonts.has(key(font))) throw new Error(`Cannot write to node with unloaded font "${key(font)}". Please call figma.loadFontAsync first`); };
    Object.defineProperty(node, 'fontName', { enumerable: true, get: () => own.fontName, set: (v) => { needsFont(v); own.fontName = v; } });
    Object.defineProperty(node, 'fontSize', { enumerable: true, get: () => own.fontSize, set: (v) => { needsFont(own.fontName); own.fontSize = v; node.reflow(); } });
    Object.defineProperty(node, 'characters', { enumerable: true, get: () => own.characters, set: (v) => { needsFont(own.fontName); own.characters = String(v); node.reflow(); } });
    Object.defineProperty(node, 'textAutoResize', { enumerable: true, get: () => own.textAutoResize, set: (v) => { own.textAutoResize = v; node.reflow(); } });
    return node;
  }

  const document_ = make('DOCUMENT', { name: 'Document' });
  const figma = {
    root: document_,
    currentPage: null,
    command,
    viewport: { center: { x: 400, y: 300 }, zoom: 1, shown: null, scrollAndZoomIntoView(nodes) { this.shown = nodes; } },
    notes: [],
    heard: [], // every message the panel sent
    dropped: [], // every drop, and whether the plugin took it
    thumbnail: undefined,
    panelOptions: null,
    dropTarget: null,
    clientStorage: {
      getAsync: async (k) => stored[k],
      setAsync: async (k, v) => { stored[k] = JSON.parse(JSON.stringify(v)); },
    },
    showUI(text, options) {
      panel = document.createElement('iframe');
      panel.id = 'panel';
      panel.width = options.width;
      panel.height = options.height;
      panel.style.cssText = 'border:0;display:block;background:#fff';
      panel.srcdoc = text;
      document.body.replaceChildren(panel);
      figma.panelOptions = options;
    },
    ui: {
      onmessage: undefined,
      postMessage(message) { panel.contentWindow.postMessage({ pluginMessage: JSON.parse(JSON.stringify(message)) }, '*'); },
    },
    on(type, callback) { if (type === 'drop') dropHandlers.push(callback); },
    notify(text, options) { figma.notes.push({ text, error: !!(options && options.error) }); return { cancel() {} }; },
    opened: [],
    openExternal(url) { figma.opened.push(String(new URL(url))); },
    createPage() {
      const page = make('PAGE', { name: `Page ${document_.children.length + 1}`, selection: [] });
      document_.appendChild(page);
      return page;
    },
    async setCurrentPageAsync(page) {
      if (page.type !== 'PAGE') throw new Error('setCurrentPageAsync: not a page');
      figma.currentPage = page;
    },
    createFrame() {
      const node = make('FRAME', { name: 'Frame' });
      figma.currentPage.appendChild(node);
      return node;
    },
    createText() {
      const node = makeText();
      figma.currentPage.appendChild(node);
      return node;
    },
    async loadFontAsync(font) { fonts.add(key(font)); },
    createNodeFromSvg(svg) {
      const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const el = parsed.documentElement;
      if (parsed.querySelector('parsererror') || el.nodeName !== 'svg') throw new Error('createNodeFromSvg: could not parse the SVG');
      const node = make('FRAME', { name: 'svg', width: Number(el.getAttribute('width')), height: Number(el.getAttribute('height')), svg });
      figma.currentPage.appendChild(node);
      return node;
    },
    createComponentFromNode(node) {
      let links = [];
      node.type = 'COMPONENT';
      node.description = '';
      Object.defineProperty(node, 'documentationLinks', { enumerable: true, get: () => links, set: (v) => { for (const link of v) new URL(link.uri); links = v; } });
      return node;
    },
    async setFileThumbnailNodeAsync(node) {
      if (node && !['FRAME', 'COMPONENT', 'COMPONENT_SET', 'SECTION'].includes(node.type)) throw new Error('setFileThumbnailNodeAsync: not a frame');
      figma.thumbnail = node;
    },
    closePlugin() {},
    // A drop on the canvas. Figma turns the panel's pluginDrop message into this event;
    // here the canvas point is the panel's point moved by (1000, 2000).
    drop(drop) {
      const target = figma.dropTarget || figma.currentPage;
      const absoluteX = (drop.clientX || 0) + 1000;
      const absoluteY = (drop.clientY || 0) + 2000;
      const event = {
        node: target,
        absoluteX,
        absoluteY,
        x: target.type === 'PAGE' ? absoluteX : absoluteX - target.x,
        y: target.type === 'PAGE' ? absoluteY : absoluteY - target.y,
        items: drop.items || [],
        files: (drop.files || []).map((file) => ({ name: file.name, type: file.type, getTextAsync: () => file.text() })),
        dropMetadata: drop.dropMetadata,
      };
      const taken = dropHandlers.map((handle) => handle(event)).some((answer) => answer === false);
      figma.dropped.push({ taken, name: drop.dropMetadata && drop.dropMetadata.anicon });
      return taken;
    },
  };
  figma.currentPage = figma.createPage();
  figma.currentPage.name = 'Page 1';
  addEventListener('message', (event) => {
    if (!panel || event.source !== panel.contentWindow) return;
    if (event.data.pluginMessage) {
      figma.heard.push(event.data.pluginMessage);
      if (figma.ui.onmessage) figma.ui.onmessage(event.data.pluginMessage, { origin: 'null' });
    } else if (event.data.pluginDrop) figma.drop(event.data.pluginDrop);
  });
  return figma;
}

const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' };
const HOST = `<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><title>Figma, standing in</title><body style="margin:0;background:#e5e5e5"><script>
window.makeFigma = ${makeFigma};
window.stored = {};
// Run the plugin the way Figma does: code.js with "figma" and "__html__" in reach.
window.openPlugin = async (command, before) => {
  const [code, markup] = await Promise.all(['/figma/plugin/code.js', '/figma/plugin/ui.html'].map((path) => fetch(path).then((r) => r.text())));
  window.figma = window.makeFigma({ markup, command, stored: window.stored });
  if (before) before(window.figma);
  new Function('figma', '__html__', code)(window.figma, markup);
};
</script>`;
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (path === '/__host' || path === '/__blank') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(path === '/__host' ? HOST : '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><body style="margin:0;background:#fff">');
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

let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, locale: 'en-US' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(`${base}/__host`);

  // Open the plugin with a menu command and wait for its panel to show a view.
  const open = async (command, view = command === 'library' ? '#library' : '#browse') => {
    await page.evaluate((c) => window.openPlugin(c), command);
    const frame = await (await page.waitForSelector('#panel')).contentFrame();
    await frame.waitForSelector(`${view}:not([hidden])`);
    return frame;
  };
  const settle = (frame) => frame.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const canvas = () => page.evaluate(() => {
    const strip = (n) => ({ type: n.type, name: n.name, x: n.x, y: n.y, width: n.width, height: n.height, icon: n.data.icon, svg: n.svg, parent: n.parent && n.parent.name });
    return { nodes: window.figma.currentPage.children.map(strip), selection: window.figma.currentPage.selection.map((n) => n.name), notes: window.figma.notes, dropped: window.figma.dropped };
  });

  // ---- 2: the panel ------------------------------------------------------------
  let panel = await open('browse');
  const look = () => panel.evaluate(() => {
    const scroller = document.querySelector('#scroll');
    const grid = document.querySelector('#grid');
    const tiles = [...grid.children];
    const view = scroller.getBoundingClientRect();
    return {
      window: [innerWidth, innerHeight],
      sideways: document.documentElement.scrollWidth > innerWidth || scroller.scrollWidth > scroller.clientWidth,
      elements: document.getElementsByTagName('*').length,
      tiles: tiles.length,
      names: tiles.map((t) => t.dataset.name),
      columns: getComputedStyle(grid).gridTemplateColumns.split(' ').length,
      inView: tiles.filter((t) => { const r = t.getBoundingClientRect(); return r.bottom > view.top && r.top < view.bottom; }).map((t) => t.dataset.name),
      drawn: tiles.every((t) => t.querySelector('svg.ani')),
      scrollHeight: scroller.scrollHeight,
      count: document.querySelector('#count').textContent,
      status: document.querySelector('#status').textContent,
      empty: !document.querySelector('#empty').hidden,
      placeholder: document.querySelector('#q').placeholder,
      focus: document.activeElement && document.activeElement.id,
      licenses: document.querySelector('#licenses').href,
      options: [document.querySelector('#size').value, document.querySelector('#stroke').value, document.querySelector('#color').value],
    };
  });
  const names = icons.map((i) => i.name).sort();
  let v = await look();
  const shown = await page.evaluate(() => window.figma.panelOptions);
  expect(shown.themeColors === true && v.window[0] === shown.width && v.window[1] === shown.height, 'the panel opens at the size code.js asks for, with Figma\'s theme colours', [shown, v.window]);
  expect(v.count === counted(names.length) && v.placeholder === `Search ${counted(names.length)}`, 'the panel counts every icon', [v.count, v.placeholder]);
  expect(v.tiles > 0 && v.tiles < 250 && v.elements < 2500 && v.drawn, 'only the rows near the view are in the panel', { tiles: v.tiles, elements: v.elements });
  expect(v.names[0] === names[0] && !v.sideways && v.focus === 'q', 'the list starts at its first icon, fits the panel and the search has the focus', [v.names[0], v.sideways, v.focus]);
  expect(/licenses\/ARTWORK\.txt$/.test(v.licenses), 'the panel links to the artwork licenses', v.licenses);
  await panel.click('#licenses');
  await page.waitForFunction(() => window.figma.opened.length === 1, null, { timeout: 5000 }).catch(() => {});
  const opened = await page.evaluate(() => window.figma.opened);
  expect(opened.length === 1 && opened[0] === v.licenses, 'a click on that link has Figma open it, since the panel itself has no network', opened);
  let mostTiles = v.tiles;
  const columns = v.columns;
  const scrollHeight = v.scrollHeight;
  // Scrolled to the middle and to the end, the tiles are the list's own rows.
  for (const part of [0.37, 1]) {
    await panel.evaluate((p) => { const s = document.querySelector('#scroll'); s.scrollTop = (s.scrollHeight - s.clientHeight) * p; }, part);
    await settle(panel);
    v = await look();
    mostTiles = Math.max(mostTiles, v.tiles);
    const at = names.indexOf(v.names[0]);
    expect(at >= 0 && at % columns === 0 && v.names.every((n, k) => n === names[at + k]) && v.inView.length > 0 && v.drawn && v.tiles < 250 && v.scrollHeight === scrollHeight, `scrolled ${part === 1 ? 'to the end' : 'part of the way'}: the tiles are a run of the list, and the list keeps its height`, { first: v.names[0], at, tiles: v.tiles });
    if (part === 1) expect(v.inView.includes(names[names.length - 1]), 'the last icon can be reached', v.inView.slice(-3));
  }

  // Search and categories work on every icon, not on the tiles drawn.
  const matches = (q, category = '') => icons.filter((i) => (!category || i.categories.includes(category)) && q.toLowerCase().split(/\s+/).filter(Boolean).every((t) => [i.name, i.motion, ...i.tags, ...i.aliases, ...i.categories].join(' ').toLowerCase().includes(t))).map((i) => i.name).sort();
  await panel.fill('#q', 'arrow up');
  await settle(panel);
  v = await look();
  expect(v.count === counted(matches('arrow up').length) && v.names[0] === matches('arrow up')[0], 'a search lists its matches from the first one', [v.count, v.names[0]]);
  await panel.fill('#q', 'no icon is called this');
  await settle(panel);
  v = await look();
  expect(v.tiles === 0 && v.empty && v.count === '0 icons', 'a search with no match says so', [v.tiles, v.empty, v.count]);
  await panel.fill('#q', '');
  await panel.selectOption('#category', 'brands');
  await settle(panel);
  v = await look();
  expect(v.count === counted(matches('', 'brands').length) && v.names.every((n) => n.startsWith('brand-')), 'a category lists its icons', [v.count, v.names.slice(0, 3)]);
  await panel.selectOption('#category', '');
  await settle(panel);

  // A hover plays the icon and names it; a toggle is switched on while the pointer stays.
  const playing = (name) => panel.evaluate((n) => document.querySelector(`.tile[data-name="${n}"] svg`).getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length, name);
  await panel.fill('#q', 'bell');
  await settle(panel);
  expect(await playing('bell') === 0, 'an icon rests until it is hovered', await playing('bell'));
  await panel.hover('.tile[data-name="bell"]');
  await panel.waitForFunction(() => document.querySelector('.tile[data-name="bell"] svg').getAnimations({ subtree: true }).some((a) => a.playState === 'running'), null, { timeout: 5000 }).catch(() => {});
  v = await look();
  expect(await playing('bell') > 0 && v.status === `bell · ${icons.find((i) => i.name === 'bell').motion}`, 'a hover plays the icon and names it and its motion', [await playing('bell'), v.status]);
  await panel.hover('.tile[data-name="bell-toggle"]');
  const toggled = await panel.evaluate(() => document.querySelector('.tile[data-name="bell-toggle"] svg').getAttribute('data-state'));
  await panel.hover('#q');
  const untoggled = await panel.evaluate(() => document.querySelector('.tile[data-name="bell-toggle"] svg').getAttribute('data-state'));
  v = await look();
  expect(toggled === 'on' && untoggled === 'off' && /^Hover to preview/.test(v.status), 'a toggle is switched on while the pointer is on it, and the hint comes back afterwards', [toggled, untoggled, v.status]);

  // ---- 3: the canvas -------------------------------------------------------------
  // A click: the icon lands in the middle of the view, named, selected, as static artwork.
  await panel.click('.tile[data-name="bell"]');
  await panel.waitForFunction(() => /added$/.test(document.querySelector('#status').textContent));
  let c = await canvas();
  const bell = c.nodes[0];
  const clean = (svg) => typeof svg === 'string' && svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && !/class=|style=|pathLength|ani-|data-|display=|opacity=|currentColor/.test(svg);
  expect(c.nodes.length === 1 && bell.type === 'FRAME' && bell.name === 'anicon/bell' && bell.icon === 'bell' && c.selection[0] === 'anicon/bell', 'a click puts one frame on the page, named after the icon and selected', c.nodes.map((n) => [n.type, n.name, n.icon]));
  expect(bell.width === 24 && bell.x === 400 - 12 && bell.y === 300 - 12, 'it lands in the middle of the view', [bell.x, bell.y, bell.width]);
  expect(clean(bell.svg) && /width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000000" stroke-width="2"/.test(bell.svg), 'the artwork is a plain SVG: no classes, no styles, no accents, a real colour', bell.svg);
  expect((await panel.evaluate(() => document.querySelector('.tile[data-name="bell"]').classList.contains('added'))) && (await look()).status === 'bell added', 'the panel says the icon was added');
  await panel.click('.tile[data-name="bell"]');
  await panel.waitForFunction(() => window.parent.figma.currentPage.children.length === 2);
  c = await canvas();
  expect(c.nodes[1].x === c.nodes[0].x + 12 && c.nodes[1].y === c.nodes[0].y + 12, 'a second click lands a step away from the first', c.nodes.map((n) => [n.x, n.y]));

  // The options: size, stroke and colour go into the artwork, and are kept for next time.
  await panel.selectOption('#size', '48');
  await panel.evaluate(() => { const s = document.querySelector('#stroke'); s.value = '1.5'; s.dispatchEvent(new Event('input', { bubbles: true })); const k = document.querySelector('#color'); k.value = '#ff4d2e'; k.dispatchEvent(new Event('input', { bubbles: true })); });
  expect(await panel.evaluate(() => document.querySelector('.tile[data-name="bell"] svg').getAttribute('stroke-width')) === '1.5', 'the stroke option shows in the panel\'s own icons');
  await panel.press('#q', 'Enter');
  await panel.waitForFunction(() => window.parent.figma.currentPage.children.length === 3);
  c = await canvas();
  const big = c.nodes[2];
  expect(big.width === 48 && big.height === 48 && /width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#ff4d2e" stroke-width="1.5"/.test(big.svg) && clean(big.svg), 'size, stroke and colour go into the artwork, and Enter inserts the first match', big.svg && big.svg.slice(0, 190));
  expect(big.x === 400 - 24 + 24 && big.y === 300 - 24 + 24, 'a larger icon is still centred on the view', [big.x, big.y]);
  await panel.fill('#q', 'brand-github');
  await settle(panel);
  await panel.click('.tile[data-name="brand-github"]');
  await panel.waitForFunction(() => window.parent.figma.currentPage.children.length === 4);
  c = await canvas();
  expect(/fill="#ff4d2e" stroke="none">/.test(c.nodes[3].svg) && !/stroke-width/.test(c.nodes[3].svg) && clean(c.nodes[3].svg), 'a brand logo takes the colour as its fill', c.nodes[3].svg.slice(0, 160));

  // A drag out of the panel: the icon lands where it is let go, inside the frame there.
  const drag = (name, outside) => panel.evaluate(([n, out]) => {
    const tile = document.querySelector(`.tile[data-name="${n}"]`);
    tile.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: new DataTransfer() }));
    tile.dispatchEvent(new DragEvent('dragend', { bubbles: true, clientX: 700, clientY: 200, view: out ? window.parent : window }));
  }, [name, outside]);
  await drag('brand-github', false);
  await settle(panel);
  expect((await canvas()).nodes.length === 4, 'a drag let go inside the panel puts nothing on the canvas');
  await drag('brand-github', true);
  await panel.waitForFunction(() => window.parent.figma.currentPage.children.length === 5);
  c = await canvas();
  expect(c.nodes[4].name === 'anicon/brand-github' && c.nodes[4].x === 1700 - 24 && c.nodes[4].y === 2200 - 24 && c.nodes[4].parent === 'Page 1' && c.dropped[0].taken, 'a drop on the page lands centred on the point of the drop', [c.nodes[4].x, c.nodes[4].y, c.nodes[4].parent, c.dropped]);
  await page.evaluate(() => { const f = window.figma.createFrame(); f.name = 'Card'; f.x = 1500; f.y = 2100; f.resize(400, 300); window.figma.dropTarget = f; });
  await drag('brand-github', true);
  await page.waitForFunction(() => window.figma.dropTarget.children.length === 1);
  let inside = await page.evaluate(() => { const n = window.figma.dropTarget.children[0]; return [n.name, n.x, n.y, n.parent.name]; });
  expect(JSON.stringify(inside) === JSON.stringify(['anicon/brand-github', 200 - 24, 100 - 24, 'Card']), 'a drop on a frame goes into that frame, at the point of the drop', inside);
  await page.evaluate(() => { window.figma.dropTarget.type = 'INSTANCE'; });
  await drag('brand-github', true);
  await page.waitForFunction(() => window.figma.dropped.length === 3);
  inside = await page.evaluate(() => { const n = window.figma.currentPage.children[window.figma.currentPage.children.length - 1]; return [n.name, n.x, n.y, n.parent.name, window.figma.dropTarget.children.length]; });
  expect(JSON.stringify(inside) === JSON.stringify(['anicon/brand-github', 1700 - 24, 2200 - 24, 'Page 1', 1]), 'a drop on an instance, which takes no children, stays on the page', inside);
  const foreign = await page.evaluate(() => { const before = window.figma.currentPage.children.length; const taken = window.figma.drop({ clientX: 5, clientY: 5, items: [{ type: 'text/plain', data: 'hello' }] }); return [taken, window.figma.currentPage.children.length - before]; });
  expect(foreign[0] === false && foreign[1] === 0, 'a drop that is not an icon is left to Figma', foreign);
  expect((await canvas()).notes.length === 0 && !errors.length, 'none of this raised an error', [(await canvas()).notes, errors]);

  // Opened again, the panel remembers the options.
  panel = await open('browse');
  v = await look();
  expect(JSON.stringify(v.options) === '["48","1.5","#ff4d2e"]', 'the options are remembered the next time the plugin opens', v.options);
  await page.evaluate(() => { window.stored = {}; });

  // An error on the document side reaches the person using the panel.
  await page.evaluate(() => { window.figma.createNodeFromSvg = () => { throw new Error('the document is read-only'); }; });
  await panel.click('.tile >> nth=0');
  await panel.waitForFunction(() => /read-only/.test(document.querySelector('#status').textContent));
  c = await canvas();
  expect(c.notes.length === 1 && c.notes[0].error && /read-only/.test(c.notes[0].text), 'a failure on the canvas is reported, in the panel and as a Figma notice', c.notes);

  // ---- the library command -----------------------------------------------------------
  panel = await open('library');
  const libraryView = () => panel.evaluate(() => ({ about: document.querySelector('#library-about').textContent, warning: !document.querySelector('#library-warning').hidden, status: document.querySelector('#library-status').textContent, failed: document.querySelector('#library-status').className, build: !document.querySelector('#library-build').hidden, stop: !document.querySelector('#library-stop').hidden, bar: document.querySelector('#library-bar').style.width }));
  let lib = await libraryView();
  expect(lib.about.includes(counted(names.length)) && !lib.warning && lib.build && !lib.stop, 'the library command explains what it adds, and a new file gets no warning', lib);
  await panel.click('#library-build');
  await panel.waitForFunction(() => /^Done\./.test(document.querySelector('#library-status').textContent) || document.querySelector('#library-status').className === 'failed', null, { timeout: 240000 });
  lib = await libraryView();
  const file = await page.evaluate(() => {
    const f = window.figma;
    const pages = f.root.children.map((p) => ({
      name: p.name,
      components: p.children.filter((n) => n.type === 'COMPONENT').map((n) => ({ name: n.name, x: n.x, y: n.y, width: n.width, description: n.description, link: n.documentationLinks[0] && n.documentationLinks[0].uri, svg: n.svg })),
      texts: p.children.filter((n) => n.type === 'TEXT').map((n) => ({ characters: n.characters, y: n.y, width: n.width, height: n.height, size: n.fontSize })),
      frames: p.children.filter((n) => n.type === 'FRAME').map((n) => ({ name: n.name, width: n.width, height: n.height, texts: n.children.filter((k) => k.type === 'TEXT').map((k) => k.characters), icons: n.children.filter((k) => k.type === 'FRAME' && k.svg).length, marks: n.children.filter((k) => k.name === 'Mark' && k.children.length === 1 && k.cornerRadius > 0).length, outside: n.children.filter((k) => k.x < 0 || k.y < 0 || k.x + k.width > n.width || k.y + k.height > n.height).map((k) => k.name) })),
    }));
    return { pages, current: f.currentPage.name, thumbnail: f.thumbnail && f.thumbnail.name, shown: f.viewport.shown && f.viewport.shown[0].name, notes: f.notes, finished: f.heard.filter((m) => m.type === 'library-finish').length, batches: f.heard.filter((m) => m.type === 'library-batch').length };
  });
  const built = file.pages.flatMap((p) => p.components.map((k) => ({ ...k, page: p.name })));
  const letters = [...new Set(icons.filter((i) => i.source !== 'brand' && i.source !== 'toggle').map((i) => i.name[0].toUpperCase()))].sort();
  expect(lib.failed !== 'failed' && lib.status === `Done. ${names.length.toLocaleString('en-US')} components on ${letters.length + 2} pages, with a cover and the licenses.` && !lib.stop && lib.bar === '100%', 'the build runs to the end and says what it made', lib);
  expect(JSON.stringify(file.pages.map((p) => p.name)) === JSON.stringify(['Cover', ...letters, 'Brands', 'Toggles', 'About and licenses']), 'the file has a cover, a page for each letter, the brand logos, the toggles and the licenses, in that order', file.pages.map((p) => p.name));
  expect(built.length === names.length && JSON.stringify(built.map((k) => k.name).sort()) === JSON.stringify(names), 'every icon is a component, once, under its own name', [built.length, names.length]);
  const misplaced = built.filter((k) => k.page !== (k.name.startsWith('brand-') ? 'Brands' : k.name.endsWith('-toggle') ? 'Toggles' : k.name[0].toUpperCase()));
  expect(!misplaced.length, 'each component is on the page of its letter or its kind', misplaced.slice(0, 5).map((k) => [k.name, k.page]));
  const spots = file.pages.map((p) => new Set(p.components.map((k) => `${k.x},${k.y}`)).size === p.components.length && p.components.every((k, i) => k.x === (i % 24) * 56 && k.y === Math.floor(i / 24) * 56 && k.width === 24));
  expect(spots.every(Boolean), 'the components stand in rows, none on top of another', file.pages.filter((p, i) => !spots[i]).map((p) => p.name));
  const byName = Object.fromEntries(built.map((k) => [k.name, k]));
  expect(built.every((k) => k.description.includes('Animated in code:') && k.link === `${site}?icon=${encodeURIComponent(k.name)}`), 'each component says how it moves in code and links to its page on the site', built.find((k) => !k.description.includes('Animated in code:')));
  expect(byName.bell.description === `Animated in code: ${icons.find((i) => i.name === 'bell').motion}.\nTags: ${icons.find((i) => i.name === 'bell').tags.join(', ')}` && byName['menu-toggle'].description.startsWith('Menu / close. A two-state toggle, drawn switched off.\nAnimated in code: switches on click.') && byName['brand-github'].description.startsWith('GitHub logo.\n'), 'the descriptions carry the tags, so a search in the Assets panel finds the icon', [byName.bell.description, byName['menu-toggle'].description]);
  expect(built.every((k) => clean(k.svg) && / width="24" height="24" /.test(k.svg) && (k.name.startsWith('brand-') ? / fill="#000000" stroke="none">/.test(k.svg) : / stroke="#000000" stroke-width="2" /.test(k.svg))), 'every component is plain black artwork at 24px', built.filter((k) => !clean(k.svg)).slice(0, 3).map((k) => k.name));
  const headings = file.pages.slice(1, -1).map((p) => p.texts.length === 1 && p.texts[0].characters === `${p.name} · ${counted(p.components.length)}` && p.texts[0].y < 0);
  expect(headings.every(Boolean), 'each page has a heading with its count, above its rows', file.pages.slice(1, -1).filter((p, i) => !headings[i]).map((p) => [p.name, p.texts]));
  const cover = file.pages[0].frames[0];
  expect(cover && cover.width === 1920 && cover.height === 1080 && cover.texts.length === 4 && cover.texts[0] === 'Anicon' && cover.texts[1] === `${names.length.toLocaleString('en-US')} free animated icons.` && cover.marks === 1 && cover.icons === 24 && !cover.outside.length && file.thumbnail === 'Cover' && file.current === 'Cover' && file.shown === 'Cover', 'the cover names the library, shows its mark and a few icons inside its 1920 by 1080, and is the file\'s thumbnail', [cover, file.thumbnail, file.current]);
  const about = file.pages[file.pages.length - 1].texts;
  const licenses = readFileSync(join(root, 'licenses', 'ARTWORK.txt'), 'utf8');
  expect(about.length === 3 && about[2].characters === licenses && about[1].width === 720 && about[2].y >= about[1].y + about[1].height, 'the last page carries the artwork licenses in full, under a short how-to', about.map((t) => [t.characters.slice(0, 40), t.y, t.width, t.height]));
  expect(file.finished === 1 && file.notes.length === 1 && !file.notes[0].error && file.notes[0].text.includes(`${names.length.toLocaleString('en-US')} components`), 'Figma is told once, when the library is built', file.notes);

  // In a file that already has content the panel warns, the cover goes in front, and a
  // build can be stopped.
  await page.evaluate(() => window.openPlugin('library', (figma) => { figma.createFrame().name = 'My design'; }));
  panel = await (await page.waitForSelector('#panel')).contentFrame();
  await panel.waitForSelector('#library:not([hidden])');
  lib = await libraryView();
  expect(lib.warning, 'a file that already has content gets a warning first', lib);
  // Stop as soon as a few batches are in. The stand-in builds faster than a click from
  // out here could land, so the panel presses its own Stop button.
  await panel.evaluate(() => {
    addEventListener('message', (event) => {
      const message = event.data && event.data.pluginMessage;
      if (!message || message.type !== 'library-progress' || message.done < 200 || window.stoppedAt) return;
      window.stoppedAt = window.parent.figma.heard.filter((m) => m.type === 'library-batch').length;
      document.querySelector('#library-stop').click();
    });
  });
  await panel.click('#library-build');
  await panel.waitForFunction(() => window.stoppedAt > 0);
  const stoppedAt = await panel.evaluate(() => window.stoppedAt);
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => ({ batches: window.figma.heard.filter((m) => m.type === 'library-batch').length, finished: window.figma.heard.filter((m) => m.type === 'library-finish').length, notes: window.figma.notes.map((n) => n.text), first: window.figma.root.children[0].name, mine: window.figma.root.children[0].children.map((n) => n.name), components: window.figma.root.children.reduce((n, p) => n + p.children.filter((k) => k.type === 'COMPONENT').length, 0) }));
  lib = await libraryView();
  expect(after.batches <= stoppedAt + 1 && after.batches < 20 && after.finished === 0 && /^Stopped\./.test(lib.status) && !lib.stop && after.notes[0] === `Stopped. ${after.components} components are in the file.` && JSON.stringify(after.mine) === '["My design"]', 'a build can be stopped: no more is sent, Figma says how many components there are, and the file\'s own content is untouched', [stoppedAt, after, lib.status]);
  await panel.click('#library-browse');
  await panel.waitForSelector('#browse:not([hidden])');
  expect((await look()).tiles > 0, 'from the library view the panel can go back to browsing');
  expect(!errors.length, 'the plugin raised no errors in the browser', errors);
  console.log(`figma panel: ${names.length} icons, at most ${mostTiles} tiles in the panel at once (${columns} columns at ${shown.width}px)`);
  console.log(`figma canvas: click, drop and options place the artwork; the library build made ${built.length} components on ${file.pages.length - 2} pages in ${file.batches} batches`);

  // ---- 4: the artwork ------------------------------------------------------------------
  // Each SVG the panel sent for the library against the library's own icon at rest. The
  // two are drawn one after the other in the same cells, as tests/verify.mjs does: the
  // browser's anti-aliasing depends on where on the page a path falls, so only the same
  // place gives the same pixels.
  const COLS = 50;
  const CELL = 32;
  const art = await context.newPage();
  await art.goto(`${base}/__blank`);
  await art.evaluate(async ([cols, cell]) => {
    const runtime = await import('/dist/runtime.js');
    const { icons: all } = await import('/dist/all.js');
    runtime.injectStyles();
    const sheet = document.createElement('div');
    sheet.id = 'sheet';
    sheet.style.cssText = `display:grid;grid-template-columns:repeat(${cols},${cell}px);grid-auto-rows:${cell}px;width:${cols * cell}px;color:#000`;
    document.body.append(sheet);
    // "ours" is the SVG string from the plugin; otherwise the library draws its icon.
    window.lay = (items, ours) => {
      sheet.replaceChildren(...items.map((item) => {
        const box = document.createElement('div');
        box.style.cssText = `display:grid;place-items:center;width:${cell}px;height:${cell}px;overflow:hidden`;
        if (ours) box.innerHTML = item.svg;
        else box.append(runtime.createElement(all[item.name], { size: 24, click: false }));
        return box;
      }));
    };
  }, [COLS, CELL]);
  const shoot = async (items, ours) => {
    await art.evaluate(([list, o]) => window.lay(list, o), [items, ours]);
    await art.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    return PNG.sync.read(await art.screenshot({ clip: await art.locator('#sheet').boundingBox(), timeout: 120000 }));
  };
  const differing = async (items) => {
    await art.setViewportSize({ width: COLS * CELL, height: Math.ceil(items.length / COLS) * CELL });
    const theirs = await shoot(items, false);
    const ours = await shoot(items, true);
    const out = [];
    items.forEach((item, i) => {
      const x0 = (i % COLS) * CELL;
      const y0 = Math.floor(i / COLS) * CELL;
      let inked = 0;
      let off = 0;
      for (let y = y0; y < y0 + CELL; y++) {
        for (let x = x0; x < x0 + CELL; x++) {
          const at = (y * theirs.width + x) * 4;
          if (ours.data[at] < 250) inked++;
          if (theirs.data[at] !== ours.data[at] || theirs.data[at + 1] !== ours.data[at + 1] || theirs.data[at + 2] !== ours.data[at + 2]) off++;
        }
      }
      if (off || !inked) out.push({ ...item, off, inked });
    });
    return out;
  };
  const sent = built.map((k) => ({ name: k.name, svg: k.svg }));
  // First, that the comparison can tell: one icon's artwork under another icon's name.
  const swapped = await differing([{ name: 'bell', svg: byName['bell-off'].svg }]);
  expect(swapped.length === 1 && swapped[0].off > 0, 'the comparison notices artwork that is not the icon\'s own', swapped);
  const first = [];
  for (let i = 0; i < sent.length; i += 1000) first.push(...await differing(sent.slice(i, i + 1000)));
  // A second look, each on its own: late in a long run the browser now and then draws a
  // path a shade differently, and a real difference is still there the second time.
  const wrong = [];
  for (const { name, svg } of first) wrong.push(...await differing([{ name, svg }]));
  expect(!wrong.length, 'every SVG the panel sends is pixel-identical to the library\'s icon at rest', wrong.slice(0, 12).map((w) => `${w.name}(${w.off}px${w.inked ? '' : ', blank'})`));
  console.log(`figma artwork: ${sent.length - wrong.length}/${sent.length} pixel-identical to the library's icon at rest${first.length > wrong.length ? ` (on a second look: ${first.filter((f) => !wrong.some((w) => w.name === f.name)).map((f) => f.name).slice(0, 6).join(', ')})` : ''}`);
  console.log(`figma checks: ${checks - failures.length}/${checks}`);
} catch (error) {
  // Whatever was found before the test broke is still reported below.
  failures.push(`the test itself broke after ${checks} checks: ${String(error && error.stack ? error.stack : error).split('\n').slice(0, 6).join(' | ')}`.slice(0, 900));
} finally {
  await browser?.close();
  server.close();
}

if (failures.length) {
  console.error(`\nFAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('All Figma plugin checks passed.');
