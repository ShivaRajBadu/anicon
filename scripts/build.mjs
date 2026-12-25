#!/usr/bin/env node
// Analyse every icon, then generate:
//   icons/<name>.svg          standalone animated SVGs (embedded <style>, hover to play)
//   dist/runtime.js           renderer + click replay + style injection
//   dist/sounds.js            the click sounds, loaded by the runtime on demand
//   dist/icons/<name>.js      one ES module per icon (tree-shakeable)
//   dist/index.js             named exports (Bell, ArrowRight …) + runtime
//   dist/all.js               { icons } map of every icon and alias (CDN / web component)
//   dist/react/index.js       React components
//   dist/element.js           <ani-icon> web component
//   dist/anicon.css   shared stylesheet
//   dist/manifest.json        name, motion, categories, tags, aliases
//   figma/plugin/ui.html      the Figma plugin's panel, with every icon in it
//   _site/r/<name>.json       the shadcn registry: each icon as a React source file
//   _site/llms.txt            the library described for AI coding tools
import { mkdirSync, readFileSync, rmSync, writeFileSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { writeLlms } from './llms.mjs';
import { writeRegistry } from './registry.mjs';
import { analyze } from '../src/motion.mjs';
import { compile, usedPresets } from '../src/compile.mjs';
import { CORE_CSS, fullCss, presetCss } from '../src/presets.mjs';
import { BRANDS } from '../src/brands.mjs';
import { TOGGLES, buildToggles } from '../src/toggles.mjs';
import { loadSets, selectIcons } from '../src/artwork.mjs';
import { staticTree } from '../src/static.mjs';
import { soundOf } from '../src/soundfor.mjs';
import { names as soundNames } from '../src/sounds.js';
import { writePages } from './pages.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// The outline icons: every set in data/, minus what an earlier set already has.
const data = selectIcons(loadSets(root));
const brandData = JSON.parse(readFileSync(join(root, 'data', 'brands.json'), 'utf8')).brands;
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const dist = join(root, 'dist');
const svgDir = join(root, 'icons');
const write = (file, text) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const pascal = (s) => s.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
const banner = `/*! ${pkg.name} v${pkg.version} | MIT | artwork licenses: licenses/ARTWORK.txt */\n`;

rmSync(dist, { recursive: true, force: true });
rmSync(svgDir, { recursive: true, force: true });

const css = fullCss();
const names = Object.keys(data.icons).sort();
const icons = {};
const manifest = [];
const stats = { motion: {}, source: {}, sound: {} };
// The click sound of an icon, checked against the sounds the runtime can play.
const soundFor = (name, motion) => {
  const sound = soundOf(name, motion);
  if (!soundNames.includes(sound)) throw new Error(`${name}: there is no sound called "${sound}"`);
  stats.sound[sound] = (stats.sound[sound] || 0) + 1;
  return sound;
};

for (const name of names) {
  const ic = data.icons[name];
  const result = analyze(name, ic, ic.pool);
  const tree = compile(ic.nodes, result.parts, result.fx);
  icons[name] = { name, motion: result.motion, sound: soundFor(name, result.motion), tree };
  manifest.push({ name, motion: result.motion, sound: icons[name].sound, source: result.source, categories: ic.categories, tags: ic.tags, aliases: ic.aliases });
  stats.motion[result.motion] = (stats.motion[result.motion] || 0) + 1;
  stats.source[result.source] = (stats.source[result.source] || 0) + 1;
}

// Brand logos: filled glyphs with one whole-logo motion each.
for (const b of BRANDS) {
  const src = brandData[b.name];
  if (!src) throw new Error(`data/brands.json is missing ${b.name}; run npm run sync:brands`);
  icons[b.name] = { name: b.name, motion: b.anim, sound: soundFor(b.name, b.anim), root: { fill: 'currentColor', stroke: 'none' }, tree: compile(src.nodes, [{ els: [0], anim: b.anim, each: false, vars: b.vars }]) };
  manifest.push({ name: b.name, motion: b.anim, sound: icons[b.name].sound, source: 'brand', categories: ['brands'], tags: [src.title.toLowerCase(), 'logo', 'brand', 'social'], aliases: b.aliases, title: src.title });
  stats.source.brand = (stats.source.brand || 0) + 1;
}

// Two-state toggles (menu ↔ close, play ↔ pause …).
const toggles = buildToggles(data.icons);
for (const t of TOGGLES) {
  icons[t.name] = toggles[t.name];
  manifest.push({ name: t.name, motion: 'toggle', sound: 'toggle', source: 'toggle', categories: ['toggles'], tags: [...t.tags, 'toggle', 'switch', 'state'], aliases: [], title: t.title });
  stats.source.toggle = (stats.source.toggle || 0) + 1;
}
const aliasesOf = (name) => data.icons[name]?.aliases || BRANDS.find((b) => b.name === name)?.aliases || [];
names.push(...BRANDS.map((b) => b.name), ...TOGGLES.map((t) => t.name));
names.sort();

// The static copy of an icon (for design tools) is read back out of its animated tree.
// It has to be the artwork the icon was built from, and nothing else.
for (const [name, nodes] of [...Object.entries(data.icons).map(([n, ic]) => [n, ic.nodes]), ...BRANDS.map((b) => [b.name, brandData[b.name].nodes])]) {
  if (JSON.stringify(staticTree(icons[name].tree)) !== JSON.stringify(nodes)) throw new Error(`${name}: its static copy is not its artwork`);
}

// ---- runtime + CSS -------------------------------------------------------
const runtimeSrc = readFileSync(join(root, 'src', 'runtime.js'), 'utf8').replace("'__ANI_CSS__'", JSON.stringify(css));
const { toSvg } = await import(`data:text/javascript,${encodeURIComponent(runtimeSrc)}`);
write(join(dist, 'runtime.js'), banner + runtimeSrc);
write(join(dist, 'sounds.js'), banner + readFileSync(join(root, 'src', 'sounds.js'), 'utf8'));
write(join(dist, 'anicon.css'), banner + css);

// ---- standalone SVGs -----------------------------------------------------
for (const name of names) {
  const icon = icons[name];
  const standaloneCss = [CORE_CSS, ...[...usedPresets(icon.tree)].sort().map(presetCss)].join('');
  let svg = toSvg(icon, { standalone: true, standaloneCss }).replace(' aria-hidden="true"', '');
  // Toggles still switch when pasted inline without any script.
  if (icon.toggle) svg = svg.replace('<svg ', `<svg onclick="this.dataset.state=this.dataset.state==='on'?'off':'on'" `);
  svg = svg
    .replace(/^<svg/, `<!-- ${pkg.name}: ${name} | licenses: https://github.com/ShivaRajBadu/anicon/tree/main/licenses -->\n<svg`);
  write(join(svgDir, `${name}.svg`), `${svg}\n`);
}

// ---- ES modules ----------------------------------------------------------
const exportNames = new Map();
for (const name of names) {
  write(join(dist, 'icons', `${name}.js`), `export default ${JSON.stringify(icons[name])};\n`);
  for (const n of [name, ...aliasesOf(name)]) {
    const id = pascal(n);
    if (exportNames.has(id)) continue; // first (canonical) wins
    exportNames.set(id, name);
  }
}
const exportLines = [...exportNames].map(([id, file]) => `export { default as ${id} } from './icons/${file}.js';`);
write(join(dist, 'index.js'), `${banner}export * from './runtime.js';\n${exportLines.join('\n')}\n`);

const allMap = {};
for (const name of names) {
  allMap[name] = name;
  for (const a of aliasesOf(name)) if (!icons[a]) allMap[a] = name;
}
write(join(dist, 'all.js'), `${banner}const icons = ${JSON.stringify(icons)};\n` +
  `const aliases = ${JSON.stringify(Object.fromEntries(Object.entries(allMap).filter(([a, n]) => a !== n)))};\n` +
  `for (const [a, n] of Object.entries(aliases)) icons[a] = icons[n];\nexport { icons };\nexport default icons;\n`);

// ---- React ---------------------------------------------------------------
// "use client": the components use hooks, so Next.js App Router treats them as client components.
write(join(dist, 'react', 'create.js'), `'use client';\n${readFileSync(join(root, 'src', 'react', 'create.js'), 'utf8')}`);
// One module per icon (dist/react/icons/<name>.js) so `anicon/react/icons/bell`
// works and bundlers / Next.js optimizePackageImports can resolve the barrel per icon.
const reactDisplay = new Map(); // file -> canonical component name
for (const [id, file] of exportNames) if (!reactDisplay.has(file)) reactDisplay.set(file, id);
for (const [file, id] of reactDisplay) {
  write(join(dist, 'react', 'icons', `${file}.js`), `'use client';\nimport { createReactIcon } from '../create.js';\nimport icon from '../../icons/${file}.js';\nconst Icon = /*#__PURE__*/ createReactIcon(icon, '${id}');\nexport default Icon;\n`);
}
const reactExports = [...exportNames].map(([id, file]) => `export { default as ${id} } from './icons/${file}.js';`);
write(join(dist, 'react', 'index.js'), `'use client';\n${banner}export { createReactIcon, play, stop } from './create.js';\nexport { setState, getState, playSound, loadSounds, isMuted, setMuted } from '../runtime.js';\n${reactExports.join('\n')}\n`);

// ---- web component -------------------------------------------------------
cpSync(join(root, 'src', 'element.js'), join(dist, 'element.js'));

// ---- types -----------------------------------------------------------------
const iconType = `export type Trigger = 'hover' | 'click' | 'loop' | 'none';
export type SoundName = ${soundNames.map((n) => `'${n}'`).join(' | ')};
export interface AniconData { name: string; motion: string; sound?: SoundName; toggle?: boolean; root?: Record<string, string>; tree: [string, Record<string, string | number>, any[]?][] }
export interface RenderOptions { size?: number | string; color?: string; strokeWidth?: number | string; absoluteStrokeWidth?: boolean; trigger?: Trigger; duration?: number | string; class?: string; state?: boolean | 'on' | 'off'; sound?: boolean | SoundName | 'toggle'; standalone?: boolean }
export declare const css: string;
export declare function injectStyles(doc?: Document): void;
export declare function toSvg(icon: AniconData, opts?: RenderOptions): string;
export declare function createElement(icon: AniconData, opts?: RenderOptions & { document?: Document; attrs?: Record<string, string>; click?: boolean }): SVGSVGElement;
export declare function createIcons(opts: RenderOptions & { icons: Record<string, AniconData>; root?: ParentNode; attr?: string }): void;
export declare function play(svg: Element | null): Promise<void>;
export declare function stop(svg: Element | null): void;
export declare function bindClick(svg: SVGSVGElement, opts?: { managed?: boolean }): SVGSVGElement;
export declare function isToggle(svg: Element | null): boolean;
export declare function getState(svg: Element | null): boolean;
export declare function setState(svg: Element | null, on?: boolean): boolean;
export declare function soundFor(icon: AniconData): SoundName | 'toggle';
export declare function playSound(target?: SoundName | 'toggle' | Element | null, on?: boolean): void;
export declare function loadSounds(): Promise<void>;
export declare function isMuted(): boolean;
export declare function setMuted(muted?: boolean): boolean;
`;
write(join(dist, 'runtime.d.ts'), iconType);
write(join(dist, 'index.d.ts'), `export * from './runtime.js';\nimport type { AniconData } from './runtime.js';\n${[...exportNames.keys()].map((id) => `export declare const ${id}: AniconData;`).join('\n')}\n`);
write(join(dist, 'all.d.ts'), `import type { AniconData } from './runtime.js';\nexport declare const icons: Record<string, AniconData>;\nexport default icons;\n`);
write(join(dist, 'react', 'index.d.ts'), `import type { ForwardRefExoticComponent, RefAttributes, SVGProps } from 'react';
import type { AniconData, SoundName, Trigger } from '../runtime.js';
export interface AniconProps extends Omit<SVGProps<SVGSVGElement>, 'ref' | 'onToggle'> { size?: number | string; color?: string; strokeWidth?: number | string; absoluteStrokeWidth?: boolean; trigger?: Trigger; duration?: number | string; sound?: boolean | SoundName | 'toggle'; on?: boolean; defaultOn?: boolean; onToggle?: (on: boolean) => void }
export type AniconComponent = ForwardRefExoticComponent<AniconProps & RefAttributes<SVGSVGElement>>;
export declare function createReactIcon(icon: AniconData, displayName: string): AniconComponent;
export declare function play(svg: Element | null): Promise<void>;
export declare function stop(svg: Element | null): void;
export declare function setState(svg: Element | null, on?: boolean): boolean;
export declare function getState(svg: Element | null): boolean;
export declare function playSound(target?: SoundName | 'toggle' | Element | null, on?: boolean): void;
export declare function loadSounds(): Promise<void>;
export declare function isMuted(): boolean;
export declare function setMuted(muted?: boolean): boolean;
${[...exportNames.keys()].map((id) => `export declare const ${id}: AniconComponent;`).join('\n')}
`);
write(join(dist, 'icon.d.ts'), `import type { AniconData } from './runtime.js';\ndeclare const icon: AniconData;\nexport default icon;\n`);
write(join(dist, 'react', 'icon.d.ts'), `import type { AniconComponent } from './index.js';\ndeclare const Icon: AniconComponent;\nexport default Icon;\n`);
write(join(dist, 'element.d.ts'), `export declare class AniconElement extends HTMLElement { play(): Promise<void>; stop(): void; toggle(on?: boolean): boolean }\ndeclare global { interface HTMLElementTagNameMap { 'ani-icon': AniconElement } }\n`);

const categories = [...data.categories, { name: 'brands', title: 'Brands' }, { name: 'toggles', title: 'Toggles' }];
write(join(dist, 'manifest.json'), JSON.stringify({ version: pkg.version, categories, icons: manifest }));

// ---- Figma plugin ----------------------------------------------------------
// figma/plugin/ui.html is the plugin's panel in one file, as Figma loads it. It carries
// the library's own renderer, the static export and every icon, so the panel draws what
// the library ships and needs no network. The icon data is gzipped to stay near 1 MB.
if (existsSync(join(root, 'figma', 'src'))) {
  const part = (file) => readFileSync(join(root, 'figma', 'src', file), 'utf8');
  // A module as a value: its exports in an object, so the panel needs no bundler.
  const asValue = (source) => {
    const exported = [...source.matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map((m) => m[1]);
    return `(() => {\n${source.replace(/^export /gm, '')}\nreturn { ${exported.join(', ')} };\n})()`;
  };
  const about = Object.fromEntries(manifest.map((m) => [m.name, m]));
  const repo = pkg.repository.url.replace(/^git\+|\.git$/g, '');
  const payload = {
    version: pkg.version,
    site: pkg.homepage,
    licensesUrl: `${repo}/blob/main/licenses/ARTWORK.txt`,
    licenses: readFileSync(join(root, 'licenses', 'ARTWORK.txt'), 'utf8'),
    categories,
    icons: names.map((name) => ({ icon: icons[name], categories: about[name].categories, tags: about[name].tags, aliases: about[name].aliases, ...(about[name].title ? { title: about[name].title } : {}) })),
  };
  const script = `(() => {\nconst Runtime = ${asValue(runtimeSrc)};\nconst Static = ${asValue(readFileSync(join(root, 'src', 'static.mjs'), 'utf8'))};\n${part('ui.js')}\nstart(Runtime, Static);\n})();`;
  if (/<\/script/i.test(script)) throw new Error('the Figma panel script would close its own <script> tag');
  // Function replacers: the parts are code, and "$" in a replacement string has a meaning.
  write(join(root, 'figma', 'plugin', 'ui.html'), part('ui.html')
    .replace('/*__CSS__*/', () => part('ui.css'))
    .replace('/*__JS__*/', () => script)
    .replace('__DATA__', () => gzipSync(JSON.stringify(payload), { level: 9 }).toString('base64')));
}

// ---- site ----------------------------------------------------------------
if (existsSync(join(root, 'site'))) {
  const out = join(root, '_site');
  rmSync(out, { recursive: true, force: true });
  cpSync(join(root, 'site'), out, { recursive: true });
  cpSync(dist, join(out, 'dist'), { recursive: true });
  // A page of its own for each icon and category, and the sitemap (scripts/pages.mjs); "homepage" is the base address.
  const pages = writePages({ root, out, site: pkg.homepage, icons, toSvg, component: (name) => reactDisplay.get(name), write });
  console.log(`site: ${pages.length} pages in sitemap.xml`);
}

// ---- what tools read from the site -----------------------------------------
// r/ is a shadcn registry: each icon as a React file the shadcn CLI copies into a project
// (scripts/registry.mjs). llms.txt describes the library to AI coding tools (scripts/llms.mjs).
if (existsSync(join(root, '_site'))) {
  const out = join(root, '_site');
  const repo = pkg.repository.url.replace(/^git\+|\.git$/g, '');
  const items = writeRegistry({ root, out, site: pkg.homepage, repo, names, icons, about: manifest, component: (name) => reactDisplay.get(name), write });
  writeLlms({ root, out, pkg, site: pkg.homepage, repo, names, brands: BRANDS.length, toggles: TOGGLES.length, write });
  console.log(`site: ${items.length} registry items in r/, llms.txt and llms-full.txt`);
}

console.log(`Built ${names.length} animated icons (${exportNames.size} export names incl. aliases).`);
for (const s of data.summary.slice(1)) {
  const left = [[s.sameName, 'same name'], [s.sameDrawing, 'same drawing'], [s.reserved, 'reserved name']].filter(([n]) => n).map(([n, why]) => `${n} ${why}`);
  console.log(`set ${s.set}: ${s.added} of ${s.total} icons added${left.length ? `; left out: ${left.join(', ')}` : ''}`);
}
console.log('motion sources:', stats.source);
console.log('motions:', Object.entries(stats.motion).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' '));
console.log('sounds:', Object.entries(stats.sound).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' '));
