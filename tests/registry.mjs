#!/usr/bin/env node
// The shadcn registry the site serves from r/ (scripts/registry.mjs):
//   1. shape:  the index and one file per item, in the form the shadcn CLI reads
//   2. source: every file type-checks the way a strict TypeScript project checks it
//   3. markup: every icon, rendered from its registry file, is the SVG the library's own
//              React component renders, under the same component name
//   4. page:   in headless Chromium, with React itself: icons match the library's at rest,
//              play on hover, on click and in a loop, a toggle switches, and the CSS is in
//              the page once
// It cannot show the shadcn CLI fetching the items and writing them into a project: that
// takes the network. tests/registry-cli.mjs does (npm run test:registry-cli).
// Usage: node tests/registry.mjs   (after npm run build; exit code 1 on any failure)
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(root, '_site', 'r');
if (!existsSync(join(dir, 'registry.json'))) {
  console.error('No _site/r/registry.json: run npm run build first.');
  process.exit(1);
}
const failures = [];
let checks = 0;
const expect = (ok, what, got) => {
  checks++;
  if (!ok) failures.push(got === undefined ? what : `${what}: ${JSON.stringify(got)}`.slice(0, 700));
};
const site = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).homepage;
const manifest = JSON.parse(readFileSync(join(root, 'dist', 'manifest.json'), 'utf8')).icons;
const names = manifest.map((icon) => icon.name);
const BASE = 'anicon';
const read = (name) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));

// ---- 1: shape -----------------------------------------------------------------
const index = JSON.parse(readFileSync(join(dir, 'registry.json'), 'utf8'));
const listed = index.items.map((item) => item.name);
expect(index.$schema === 'https://ui.shadcn.com/schema/registry.json' && index.name === BASE && index.homepage === site, 'the index names its schema, the registry and the site', [index.$schema, index.name, index.homepage]);
expect(new Set(listed).size === listed.length, 'no two items share a name');
expect(listed.length === names.length + 1 && listed.includes(BASE) && names.every((name) => listed.includes(name)), 'the index lists the base and every icon of the library', [listed.length, names.length]);
expect(JSON.stringify(readdirSync(dir).sort()) === JSON.stringify([...listed, 'registry'].map((name) => `${name}.json`).sort()), 'r/ holds one file per item and the index, and nothing else');
expect(index.items.every((item) => item.files.length === 1 && !('content' in item.files[0])), 'the index carries no source, as the registry directory asks');

const sources = {};
const wrong = [];
for (const entry of index.items) {
  const item = read(entry.name);
  const [file] = item.files;
  sources[entry.name] = file.content;
  const { $schema, files, ...rest } = item;
  const { files: listedFiles, ...listedRest } = entry;
  const depends = JSON.stringify(item.registryDependencies);
  if ($schema !== 'https://ui.shadcn.com/schema/registry-item.json') wrong.push(`${entry.name}: schema`);
  else if (JSON.stringify(rest) !== JSON.stringify(listedRest) || JSON.stringify({ ...file, content: undefined }) !== JSON.stringify(listedFiles[0])) wrong.push(`${entry.name}: differs from its line in the index`);
  else if (item.type !== 'registry:component' || file.type !== 'registry:component' || !item.title || !item.description) wrong.push(`${entry.name}: type, title or description`);
  // A folder of its own under the project's components: badge.tsx must not land on a ui component.
  else if (file.target !== `@components/${BASE}/${entry.name}.tsx`) wrong.push(`${entry.name}: target ${file.target}`);
  else if (entry.name === BASE ? depends !== undefined : depends !== JSON.stringify([`${site}r/${BASE}.json`])) wrong.push(`${entry.name}: registryDependencies ${depends}`);
  else if (item.dependencies || item.devDependencies) wrong.push(`${entry.name}: asks for an npm package`);
  else if (typeof file.content !== 'string' || !file.content.startsWith('"use client";\n')) wrong.push(`${entry.name}: source`);
}
expect(!wrong.length, 'every item is a component with its source, installs into components/anicon, depends on the base alone and on no npm package', wrong.slice(0, 6));
expect(!sources[BASE].includes('__ANI_') && sources[BASE].includes('prefers-reduced-motion'), 'the base carries the library\'s shared CSS');
expect(names.every((name) => sources[name].includes(`${site}?icon=${name}`) && sources[name].includes('/tree/main/licenses')), 'every icon file says where it comes from and where its artwork licenses are');
console.log(`registry shape: ${listed.length} items (${names.length} icons and the base), index ${(JSON.stringify(index).length / 1e6).toFixed(1)} MB without sources`);

// ---- 2: source ----------------------------------------------------------------
// The files as a project would hold them, checked with the options of the Vite template the
// shadcn CLI scaffolds: strict, no unused names, type-only imports marked, no enums.
const work = join(root, '.cache', 'registry-test');
rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, 'src'), { recursive: true });
mkdirSync(join(work, 'js'), { recursive: true });
for (const name of listed) writeFileSync(join(work, 'src', `${name}.tsx`), sources[name]);
const program = ts.createProgram(listed.map((name) => join(work, 'src', `${name}.tsx`)), {
  target: ts.ScriptTarget.ES2023, lib: ['lib.es2023.d.ts', 'lib.dom.d.ts'], module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, moduleDetection: ts.ModuleDetectionKind.Force,
  jsx: ts.JsxEmit.ReactJSX, types: [], skipLibCheck: true, noEmit: true,
  strict: true, verbatimModuleSyntax: true, noUnusedLocals: true, noUnusedParameters: true, erasableSyntaxOnly: true, noFallthroughCasesInSwitch: true,
});
const diagnostics = ts.getPreEmitDiagnostics(program).map((d) => `${d.file ? `${d.file.fileName.split('/').pop()}:${d.file.getLineAndCharacterOfPosition(d.start).line + 1} ` : ''}${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
expect(!diagnostics.length, 'the base and every icon file type-check in a strict project', [diagnostics.length, ...diagnostics.slice(0, 5)]);
console.log(`registry source: ${listed.length} files type-check against React's types${diagnostics.length ? ` EXCEPT ${diagnostics.length} errors` : ''}`);

// ---- 3: markup ----------------------------------------------------------------
// Each file as JavaScript, loaded and rendered on the server.
const compiled = (source, module) => ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module, jsx: module === ts.ModuleKind.CommonJS ? ts.JsxEmit.React : ts.JsxEmit.ReactJSX } }).outputText;
for (const name of listed) writeFileSync(join(work, 'js', `${name}.mjs`), compiled(sources[name], ts.ModuleKind.ESNext).replace(`from "./${BASE}"`, `from "./${BASE}.mjs"`));
const load = async (name) => import(pathToFileURL(join(work, 'js', `${name}.mjs`)).href);
const Library = await import(pathToFileURL(join(root, 'dist', 'react', 'index.js')).href);
const base = await load(BASE);
expect(typeof base.Anicon === 'object' && typeof base.play === 'function', 'the base exports the Anicon component and play()', Object.keys(base));

// Same elements in the same order with the same attributes, whatever order React wrote them in.
const attrs = (text) => [...text.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, key, value]) => `${key.toLowerCase()}=${value.replace(/\s/g, '').replace(/;$/, '')}`).sort().join('|');
const tags = (markup) => [...markup.matchAll(/<(\/?\w+)([^>]*?)\/?>/g)].map(([, tag, rest]) => `${tag}{${attrs(rest)}}`);
const svgOf = (markup) => markup.slice(markup.indexOf('<svg'));
const components = {};
const differing = [];
for (const name of names) {
  const exported = Object.entries(await load(name));
  const [id, Component] = exported[0];
  components[name] = Component;
  if (exported.length !== 1 || !Library[id] || Library[id].displayName !== id) { differing.push(`${name}: exports ${exported.map(([key]) => key)}, which is not the library's component for it`); continue; }
  const ours = tags(svgOf(renderToStaticMarkup(h(Component))));
  const theirs = tags(renderToStaticMarkup(h(Library[id])));
  if (JSON.stringify(ours) !== JSON.stringify(theirs)) differing.push(`${name}: ${ours.find((tag, i) => tag !== theirs[i])} where the library has ${theirs.find((tag, i) => tag !== ours[i])}`);
}
expect(!differing.length, 'every icon renders the SVG the library\'s component renders, under the same name', [differing.length, ...differing.slice(0, 4)]);

const { Bell, MenuToggle, BrandGithub } = { Bell: components.bell, MenuToggle: components['menu-toggle'], BrandGithub: components['brand-github'] };
const withProps = renderToStaticMarkup(h(Bell, { size: 40, strokeWidth: 1.5, trigger: 'loop', className: 'mine', duration: 900, color: 'red', 'aria-hidden': undefined, 'aria-label': 'Alerts' }));
for (const want of ['width="40"', 'height="40"', 'stroke-width="1.5"', 'data-ani-trigger="loop"', 'class="ani ani-icon-bell mine"', 'style="--ani-duration:900ms"', 'color="red"', 'aria-label="Alerts"']) expect(withProps.includes(want), `props reach the <svg>: ${want}`, svgOf(withProps).slice(0, 330));
expect(!withProps.includes('aria-hidden') && svgOf(renderToStaticMarkup(h(Bell))).includes('aria-hidden="true"'), 'an icon is hidden from assistive technology unless the caller says otherwise');
expect(svgOf(renderToStaticMarkup(h(Bell, { size: 48, absoluteStrokeWidth: true }))).includes('stroke-width="1"'), 'absoluteStrokeWidth keeps the stroke 2px thick at 48px');
expect(!svgOf(renderToStaticMarkup(h(Bell, { trigger: 'hover' }))).includes('data-ani-trigger'), 'hover is the default trigger and writes no attribute');
const state = (props) => (svgOf(renderToStaticMarkup(h(MenuToggle, props))).match(/data-state="(\w+)"/) || [])[1];
expect(state({}) === 'off' && state({ defaultOn: true }) === 'on' && state({ on: true }) === 'on' && state({ on: false, defaultOn: true }) === 'off', 'a toggle starts off, starts on with defaultOn, and follows on when it is given', [state({}), state({ defaultOn: true }), state({ on: true }), state({ on: false, defaultOn: true })]);
expect(/fill="currentColor"/.test(svgOf(renderToStaticMarkup(h(BrandGithub)))) && /stroke="none"/.test(svgOf(renderToStaticMarkup(h(BrandGithub)))) && /fill="none"/.test(svgOf(renderToStaticMarkup(h(BrandGithub, { fill: 'none' })))), 'a brand logo is filled, and the caller can still override it');
// On the server React writes each sheet once, however many icons use it.
const many = renderToStaticMarkup(h('div', null, h(Bell), h(Bell), h(MenuToggle), h(BrandGithub)));
const sheets = [...many.matchAll(/<style[^>]*data-href="([^"]*)"/g)].flatMap((m) => m[1].split(' '));
expect(JSON.stringify([...sheets].sort()) === JSON.stringify(['anicon-bell', 'anicon-brand-github', 'anicon-core']) && many.indexOf('<svg') > many.lastIndexOf('</style>'), 'server rendering writes the shared sheet once and one sheet per icon, ahead of the icons', sheets);
console.log(`registry markup: ${names.length - differing.length}/${names.length} icons render the library's SVG under the library's component name`);

// ---- 4: page ------------------------------------------------------------------
// React's own development build and the registry files, loaded into a page as CommonJS.
const pick = [...new Set(['bell', 'trash', 'loader', 'arrow-right', 'wifi', 'clock', 'heart', 'send', 'menu-toggle', 'heart-toggle', 'theme-toggle', 'brand-github', 'brand-figma', ...names.filter((_, i) => i % 97 === 0)])].filter((name) => names.includes(name));
const cjs = (file) => readFileSync(join(root, 'node_modules', file), 'utf8');
const modules = {
  react: cjs('react/cjs/react.development.js'),
  scheduler: cjs('scheduler/cjs/scheduler.development.js'),
  'react-dom': cjs('react-dom/cjs/react-dom.development.js'),
  'react-dom/client': cjs('react-dom/cjs/react-dom-client.development.js'),
  ...Object.fromEntries([BASE, ...pick].map((name) => [`./${name}`, compiled(sources[name], ts.ModuleKind.CommonJS)])),
};
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;background:#fff;color:#111}#root{display:flex;flex-wrap:wrap;width:960px}.cell{width:64px;height:64px;display:grid;place-items:center}</style></head><body><div id="root"></div></body></html>';
// Runs in the page: a require() over the modules above, then the icons mounted with createRoot.
// `as` is the React version the registry files are told they run on.
function mount({ modules, pick, as }) {
  const cache = {};
  const process = { env: { NODE_ENV: 'development' } };
  const require = (name) => {
    if (!cache[name]) {
      if (!(name in modules)) throw new Error(`no module ${name}`);
      const module = (cache[name] = { exports: {} });
      const inRegistry = name.startsWith('./');
      new Function('module', 'exports', 'require', 'process', modules[name])(module, module.exports, (wanted) => (inRegistry && wanted === 'react' && as ? Object.create(require('react'), { version: { value: as } }) : require(wanted)), process);
    }
    return cache[name].exports;
  };
  const React = require('react');
  const { play } = require('./anicon');
  const icon = (name) => Object.values(require(`./${name}`))[0];
  window.toggled = [];
  function App() {
    const [held, setHeld] = React.useState(false);
    const ref = React.useRef(null);
    const cell = (id, child) => React.createElement('span', { className: 'cell', id, key: id }, child);
    return React.createElement(React.StrictMode, null,
      ...pick.map((name) => cell(`icon-${name}`, React.createElement(icon(name), { size: 48 }))),
      cell('again', React.createElement(icon('bell'), { size: 48 })),
      cell('click', React.createElement(icon('bell'), { size: 48, trigger: 'click' })),
      cell('loop', React.createElement(icon('loader'), { size: 48, trigger: 'loop' })),
      cell('none', React.createElement(icon('bell'), { size: 48, trigger: 'none' })),
      cell('toggle', React.createElement(icon('menu-toggle'), { size: 48, onToggle: (on) => window.toggled.push(on) })),
      cell('held', React.createElement(icon('menu-toggle'), { size: 48, on: held, onToggle: (on) => window.toggled.push(`held ${on}`) })),
      cell('by-ref', React.createElement(icon('bell'), { size: 48, trigger: 'none', ref })),
      React.createElement('button', { id: 'flip', key: 'flip', onClick: () => setHeld((on) => !on) }, 'flip'),
      React.createElement('button', { id: 'replay', key: 'replay', onClick: () => play(ref.current) }, 'replay'),
      React.createElement('button', { id: 'around', key: 'around', className: 'ani-trigger' }, React.createElement(icon('bell'), { size: 48 }), 'Alerts'),
    );
  }
  require('react-dom').flushSync(() => require('react-dom/client').createRoot(document.getElementById('root')).render(React.createElement(App)));
  return React.version;
}

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
  const errors = [];
  const open = async (as) => {
    const page = await context.newPage();
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.setContent(PAGE);
    return [page, await page.evaluate(mount, { modules, pick, as })];
  };
  const [page, version] = await open();
  const running = (id) => page.evaluate((id) => document.querySelector(`#${id} svg`).getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length, id);
  const settled = (id) => page.waitForFunction((id) => { const svg = document.querySelector(`#${id} svg`); return !svg.getAnimations({ subtree: true }).length && !svg.classList.contains('ani-playing'); }, id, { timeout: 8000 }).then(() => true, () => false);
  const away = () => page.mouse.move(990, 890);
  const stateOf = (id) => page.getAttribute(`#${id} svg`, 'data-state');

  // The CSS, once, in <head>.
  const head = await page.evaluate(() => ({
    hrefs: [...document.head.querySelectorAll('style[data-href]')].flatMap((style) => style.getAttribute('data-href').split(' ')),
    inBody: document.body.querySelectorAll('style').length,
  }));
  expect(new Set(head.hrefs).size === head.hrefs.length && head.hrefs.includes('anicon-core') && head.hrefs.filter((href) => href === 'anicon-bell').length === 1 && head.inBody === 0, `React ${version} lifts the shared sheet and each icon's sheet into <head> once, with five bells in the page`, { sheets: head.hrefs.length, inBody: head.inBody });

  // At rest: the pixels of the library's own standalone icons, laid out the same way.
  await away();
  const reference = await context.newPage();
  await reference.setContent(PAGE.replace('<div id="root"></div>', `<div id="root">${pick.map((name) => `<span class="cell">${readFileSync(join(root, 'icons', `${name}.svg`), 'utf8').replace(/<!--.*?-->\s*/, '').replace(' width="24" height="24"', ' width="48" height="48"').replace(/ onclick="[^"]*"/, '')}</span>`).join('')}</div>`));
  await reference.mouse.move(990, 890);
  const rows = Math.ceil(pick.length / 15);
  const shot = async (p) => PNG.sync.read(await p.screenshot({ clip: { x: 0, y: 0, width: 960, height: rows * 64 } }));
  const [mine, theirs] = [await shot(page), await shot(reference)];
  const off = pick.filter((_, i) => {
    const [cx, cy] = [(i % 15) * 128, Math.floor(i / 15) * 128];
    for (let y = cy; y < cy + 128; y++) for (let x = cx; x < cx + 128; x++) for (let c = 0; c < 4; c++) if (mine.data[(y * mine.width + x) * 4 + c] !== theirs.data[(y * theirs.width + x) * 4 + c]) return true;
    return false;
  });
  let inked = 0;
  for (let i = 0; i < mine.data.length; i += 4) if (mine.data[i] < 128) inked++;
  expect(!off.length && inked > pick.length * 200, `${pick.length} icons at rest are pixel-identical to the library's standalone SVGs`, { off: off.slice(0, 8), inked });
  await reference.close();

  // Hover plays, and the icon comes back to rest.
  expect(await running('icon-bell') === 0 && await running('click') === 0, 'nothing moves until an icon is hovered or clicked');
  await page.hover('#icon-bell svg');
  const hovered = await running('icon-bell');
  const accents = await page.evaluate(() => [...document.querySelectorAll('#icon-bell .ani-fx')].map((fx) => getComputedStyle(fx).display));
  expect(hovered > 0 && accents.length > 0 && accents.every((display) => display !== 'none'), 'hovering the bell plays it, accents and all', { hovered, accents });
  expect(await running('again') === 0, 'a second bell in the page stays still');
  await away();
  expect(await settled('icon-bell') && (await page.evaluate(() => [...document.querySelectorAll('#icon-bell .ani-fx')].every((fx) => getComputedStyle(fx).display === 'none'))), 'the pointer leaves and the bell is at rest again, its accents hidden');

  // Click.
  await page.hover('#click svg');
  expect(await running('click') === 0, 'a click-triggered icon does not play on hover');
  await page.click('#click svg');
  expect(await running('click') > 0 && await page.evaluate(() => document.querySelector('#click svg').classList.contains('ani-playing')), 'a click plays it');
  await page.click('#click svg');
  await page.waitForTimeout(120);
  expect(await running('click') > 0, 'a second click while it plays starts it again and it keeps playing');
  await away();
  expect(await settled('click'), 'after the animation the playing class is gone');
  await page.click('#none svg');
  expect(await running('none') === 0, 'trigger "none" plays neither on hover nor on click');
  await away();

  // Loop.
  const loop = await page.evaluate(() => document.querySelector('#loop svg').getAnimations({ subtree: true }).map((a) => a.effect.getComputedTiming().iterations));
  expect(loop.length > 0 && loop.every((n) => n === Infinity), 'trigger "loop" runs without end and without a pointer', loop);

  // Toggles.
  await page.click('#toggle svg');
  const on = await stateOf('toggle');
  await page.click('#toggle svg');
  expect(on === 'on' && await stateOf('toggle') === 'off' && JSON.stringify(await page.evaluate(() => window.toggled)) === '[true,false]', 'a toggle switches on a click and back on the next, and reports each', { on, log: await page.evaluate(() => window.toggled) });
  await page.click('#held svg');
  const refused = await stateOf('held');
  await page.click('#flip');
  expect(refused === 'off' && await stateOf('held') === 'on' && (await page.evaluate(() => window.toggled)).includes('held true'), 'a toggle whose state the caller holds asks for the change and waits for it', { refused, now: await stateOf('held') });
  await away();

  // play(ref.current), and a parent that plays its icon.
  await page.click('#replay');
  expect(await running('by-ref') > 0, 'play(ref.current) plays an icon from code');
  await page.hover('#around');
  expect(await page.evaluate(() => document.querySelector('#around svg').getAnimations({ subtree: true }).length) > 0, 'an icon inside an .ani-trigger button plays when the button is hovered');
  await away();
  await page.close();

  // React 18 has no lifted <style>: the base adds the sheets itself.
  const [older] = await open('18.3.1');
  const added = await older.evaluate(() => ({
    core: document.head.querySelectorAll('style[data-anicon="core"]').length,
    bell: document.head.querySelectorAll('style[data-anicon="bell"]').length,
    lifted: document.querySelectorAll('style[data-href]').length,
    inBody: document.body.querySelectorAll('style').length,
  }));
  expect(JSON.stringify(added) === '{"core":1,"bell":1,"lifted":0,"inBody":0}', 'told it runs on React 18, the base adds each sheet to <head> once itself', added);
  await older.hover('#icon-bell svg');
  expect(await older.evaluate(() => document.querySelector('#icon-bell svg').getAnimations({ subtree: true }).length) > 0, 'and the icons play there too');
  await older.close();

  expect(!errors.length, 'React and the browser report no errors', errors.slice(0, 4));
  console.log(`registry page: React ${version} in Chromium: ${pick.length - off.length}/${pick.length} icons pixel-identical to the library at rest; hover, click, loop, toggle and play() behave; the CSS is in <head> once, and also when the base is told it runs on React 18`);
  console.log(`registry checks: ${checks - failures.length}/${checks}`);
} catch (error) {
  // Whatever was found before the test broke is still reported below.
  failures.push(`the test itself broke after ${checks} checks: ${String(error && error.stack ? error.stack : error).split('\n').slice(0, 6).join(' | ')}`.slice(0, 900));
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\nFAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('All registry checks passed.');
