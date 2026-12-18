#!/usr/bin/env node
// Analyse every icon, then generate:
//   icons/<name>.svg          standalone animated SVGs (embedded <style>, hover to play)
//   dist/runtime.js           renderer + click replay + style injection
//   dist/icons/<name>.js      one ES module per icon (tree-shakeable)
//   dist/index.js             named exports (Bell, ArrowRight …) + runtime
//   dist/all.js               { icons } map of every icon and alias (CDN / web component)
//   dist/react/index.js       React components
//   dist/element.js           <animated-icon> web component
//   dist/animated-icons.css   shared stylesheet
//   dist/manifest.json        name, motion, categories, tags, aliases
import { mkdirSync, readFileSync, rmSync, writeFileSync, cpSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze } from '../src/motion.mjs';
import { compile, usedPresets } from '../src/compile.mjs';
import { CORE_CSS, fullCss, presetCss } from '../src/presets.mjs';
import { BRANDS } from '../src/brands.mjs';
import { TOGGLES, buildToggles } from '../src/toggles.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(readFileSync(join(root, 'data', 'icons.json'), 'utf8'));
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
const stats = { motion: {}, source: {} };

for (const name of names) {
  const ic = data.icons[name];
  const result = analyze(name, ic, data.icons);
  const tree = compile(ic.nodes, result.parts);
  icons[name] = { name, motion: result.motion, tree };
  manifest.push({ name, motion: result.motion, source: result.source, categories: ic.categories, tags: ic.tags, aliases: ic.aliases });
  stats.motion[result.motion] = (stats.motion[result.motion] || 0) + 1;
  stats.source[result.source] = (stats.source[result.source] || 0) + 1;
}

// Brand logos: filled glyphs with one whole-logo motion each.
for (const b of BRANDS) {
  const src = brandData[b.name];
  if (!src) throw new Error(`data/brands.json is missing ${b.name}; run npm run sync:brands`);
  icons[b.name] = { name: b.name, motion: b.anim, root: { fill: 'currentColor', stroke: 'none' }, tree: compile(src.nodes, [{ els: [0], anim: b.anim, each: false, vars: b.vars }]) };
  manifest.push({ name: b.name, motion: b.anim, source: 'brand', categories: ['brands'], tags: [src.title.toLowerCase(), 'logo', 'brand', 'social'], aliases: b.aliases, title: src.title });
  stats.source.brand = (stats.source.brand || 0) + 1;
}

// Two-state toggles (menu ↔ close, play ↔ pause …).
const toggles = buildToggles(data.icons);
for (const t of TOGGLES) {
  icons[t.name] = toggles[t.name];
  manifest.push({ name: t.name, motion: 'toggle', source: 'toggle', categories: ['toggles'], tags: [...t.tags, 'toggle', 'switch', 'state'], aliases: [], title: t.title });
  stats.source.toggle = (stats.source.toggle || 0) + 1;
}
const aliasesOf = (name) => data.icons[name]?.aliases || BRANDS.find((b) => b.name === name)?.aliases || [];
names.push(...BRANDS.map((b) => b.name), ...TOGGLES.map((t) => t.name));
names.sort();

// ---- runtime + CSS -------------------------------------------------------
const runtimeSrc = readFileSync(join(root, 'src', 'runtime.js'), 'utf8').replace("'__ANI_CSS__'", JSON.stringify(css));
const { toSvg } = await import(`data:text/javascript,${encodeURIComponent(runtimeSrc)}`);
write(join(dist, 'runtime.js'), banner + runtimeSrc);
write(join(dist, 'animated-icons.css'), banner + css);

// ---- standalone SVGs -----------------------------------------------------
for (const name of names) {
  const icon = icons[name];
  const standaloneCss = [CORE_CSS, ...[...usedPresets(icon.tree)].sort().map(presetCss)].join('');
  let svg = toSvg(icon, { standalone: true, standaloneCss }).replace(' aria-hidden="true"', '');
  // Toggles still switch when pasted inline without any script.
  if (icon.toggle) svg = svg.replace('<svg ', `<svg onclick="this.dataset.state=this.dataset.state==='on'?'off':'on'" `);
  svg = svg
    .replace(/^<svg/, `<!-- ${pkg.name}: ${name} | licenses: https://github.com/ShivaRajBadu/animated-svg-icons/tree/main/licenses -->\n<svg`);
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
// One module per icon (dist/react/icons/<name>.js) so `animated-svg-icons/react/icons/bell`
// works and bundlers / Next.js optimizePackageImports can resolve the barrel per icon.
const reactDisplay = new Map(); // file -> canonical component name
for (const [id, file] of exportNames) if (!reactDisplay.has(file)) reactDisplay.set(file, id);
for (const [file, id] of reactDisplay) {
  write(join(dist, 'react', 'icons', `${file}.js`), `'use client';\nimport { createReactIcon } from '../create.js';\nimport icon from '../../icons/${file}.js';\nconst Icon = /*#__PURE__*/ createReactIcon(icon, '${id}');\nexport default Icon;\n`);
}
const reactExports = [...exportNames].map(([id, file]) => `export { default as ${id} } from './icons/${file}.js';`);
write(join(dist, 'react', 'index.js'), `'use client';\n${banner}export { createReactIcon, play, stop } from './create.js';\nexport { setState, getState } from '../runtime.js';\n${reactExports.join('\n')}\n`);

// ---- web component -------------------------------------------------------
cpSync(join(root, 'src', 'element.js'), join(dist, 'element.js'));

// ---- types -----------------------------------------------------------------
const iconType = `export interface AnimatedIconData { name: string; motion: string; toggle?: boolean; root?: Record<string, string>; tree: [string, Record<string, string | number>, any[]?][] }
export type Trigger = 'hover' | 'click' | 'loop' | 'none';
export interface RenderOptions { size?: number | string; color?: string; strokeWidth?: number | string; absoluteStrokeWidth?: boolean; trigger?: Trigger; duration?: number | string; class?: string; state?: boolean | 'on' | 'off'; standalone?: boolean }
export declare const css: string;
export declare function injectStyles(doc?: Document): void;
export declare function toSvg(icon: AnimatedIconData, opts?: RenderOptions): string;
export declare function createElement(icon: AnimatedIconData, opts?: RenderOptions & { document?: Document; attrs?: Record<string, string>; click?: boolean }): SVGSVGElement;
export declare function createIcons(opts: RenderOptions & { icons: Record<string, AnimatedIconData>; root?: ParentNode; attr?: string }): void;
export declare function play(svg: Element | null): Promise<void>;
export declare function stop(svg: Element | null): void;
export declare function bindClick(svg: SVGSVGElement, opts?: { managed?: boolean }): SVGSVGElement;
export declare function isToggle(svg: Element | null): boolean;
export declare function getState(svg: Element | null): boolean;
export declare function setState(svg: Element | null, on?: boolean): boolean;
`;
write(join(dist, 'runtime.d.ts'), iconType);
write(join(dist, 'index.d.ts'), `export * from './runtime.js';\nimport type { AnimatedIconData } from './runtime.js';\n${[...exportNames.keys()].map((id) => `export declare const ${id}: AnimatedIconData;`).join('\n')}\n`);
write(join(dist, 'all.d.ts'), `import type { AnimatedIconData } from './runtime.js';\nexport declare const icons: Record<string, AnimatedIconData>;\nexport default icons;\n`);
write(join(dist, 'react', 'index.d.ts'), `import type { ForwardRefExoticComponent, RefAttributes, SVGProps } from 'react';
import type { AnimatedIconData, Trigger } from '../runtime.js';
export interface AnimatedIconProps extends Omit<SVGProps<SVGSVGElement>, 'ref' | 'onToggle'> { size?: number | string; color?: string; strokeWidth?: number | string; absoluteStrokeWidth?: boolean; trigger?: Trigger; duration?: number | string; on?: boolean; defaultOn?: boolean; onToggle?: (on: boolean) => void }
export type AnimatedIconComponent = ForwardRefExoticComponent<AnimatedIconProps & RefAttributes<SVGSVGElement>>;
export declare function createReactIcon(icon: AnimatedIconData, displayName: string): AnimatedIconComponent;
export declare function play(svg: Element | null): Promise<void>;
export declare function stop(svg: Element | null): void;
export declare function setState(svg: Element | null, on?: boolean): boolean;
export declare function getState(svg: Element | null): boolean;
${[...exportNames.keys()].map((id) => `export declare const ${id}: AnimatedIconComponent;`).join('\n')}
`);
write(join(dist, 'icon.d.ts'), `import type { AnimatedIconData } from './runtime.js';\ndeclare const icon: AnimatedIconData;\nexport default icon;\n`);
write(join(dist, 'react', 'icon.d.ts'), `import type { AnimatedIconComponent } from './index.js';\ndeclare const Icon: AnimatedIconComponent;\nexport default Icon;\n`);
write(join(dist, 'element.d.ts'), `export declare class AnimatedIconElement extends HTMLElement { play(): Promise<void>; stop(): void; toggle(on?: boolean): boolean }\ndeclare global { interface HTMLElementTagNameMap { 'animated-icon': AnimatedIconElement } }\n`);

write(join(dist, 'manifest.json'), JSON.stringify({ version: pkg.version, categories: [...data.categories, { name: 'brands', title: 'Brands' }, { name: 'toggles', title: 'Toggles' }], icons: manifest }));

// ---- site ----------------------------------------------------------------
if (existsSync(join(root, 'site'))) {
  const out = join(root, '_site');
  rmSync(out, { recursive: true, force: true });
  cpSync(join(root, 'site'), out, { recursive: true });
  cpSync(dist, join(out, 'dist'), { recursive: true });
}

console.log(`Built ${names.length} animated icons (${exportNames.size} export names incl. aliases).`);
console.log('motion sources:', stats.source);
console.log('motions:', Object.entries(stats.motion).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' '));
