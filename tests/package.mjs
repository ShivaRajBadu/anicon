#!/usr/bin/env node
// Consumer check for the published package: pack the tarball, install it into a fresh
// project and use it the way npm users will (ESM imports, subpaths, React SSR,
// TypeScript, bundler tree-shaking). Run after `npm run build`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'ani-pack-'));
const failures = [];
const run = (cmd, args, cwd = work) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

try {
  // 1. Tarball contents
  const [packed] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', work], root));
  const files = packed.files.map((f) => f.path);
  for (const must of ['package.json', 'README.md', 'LICENSE', 'licenses/ARTWORK.txt', 'dist/index.js', 'dist/react/index.js', 'dist/react/icons/bell.js', 'dist/icons/bell.js', 'dist/element.js', 'dist/animated-icons.css', 'icons/bell.svg']) {
    if (!files.includes(must)) failures.push(`tarball is missing ${must}`);
  }
  const leaked = files.filter((f) => /^(src|scripts|tests|data|site|_site|assets|node_modules)\//.test(f));
  if (leaked.length) failures.push(`tarball ships dev files: ${leaked.slice(0, 5).join(', ')}`);
  console.log(`tarball: ${packed.filename}, ${files.length} files, ${(packed.size / 1e6).toFixed(1)} MB packed, ${(packed.unpackedSize / 1e6).toFixed(1)} MB unpacked`);

  // 2. Fresh consumer project
  writeFileSync(join(work, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }));
  const reactVersion = JSON.parse(readFileSync(join(root, 'node_modules', 'react', 'package.json'), 'utf8')).version;
  run('npm', ['install', '--no-audit', '--no-fund', '--prefer-offline', join(work, packed.filename), `react@${reactVersion}`, `react-dom@${reactVersion}`, '@types/react@19', 'typescript@5', 'esbuild@0']);

  // 3. Runtime use from Node (ESM)
  writeFileSync(join(work, 'use.mjs'), `
import { Bell, MenuToggle, toSvg } from 'animated-svg-icons';
import bell from 'animated-svg-icons/icons/bell';
import { icons } from 'animated-svg-icons/all';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Bell as RBell, MenuToggle as RMenu, BrandGithub } from 'animated-svg-icons/react';
import RBell2 from 'animated-svg-icons/react/icons/bell';
const out = {
  core: toSvg(Bell).startsWith('<svg') && toSvg(Bell).includes('ani-icon-bell'),
  subpath: bell === Bell,
  all: Object.keys(icons).length,
  toggle: toSvg(MenuToggle, { state: 'on' }).includes('data-state="on"'),
  react: renderToStaticMarkup(h(RBell, { size: 32 })).includes('width="32"'),
  reactSubpath: RBell2 === RBell,
  reactToggle: renderToStaticMarkup(h(RMenu, { on: true })).includes('data-state="on"'),
  brand: renderToStaticMarkup(h(BrandGithub)).includes('fill="currentColor"'),
  resolves: ['animated-svg-icons/css', 'animated-svg-icons/svg/bell.svg', 'animated-svg-icons/manifest.json', 'animated-svg-icons/package.json'].every((s) => import.meta.resolve(s)),
};
console.log(JSON.stringify(out));
`);
  const used = JSON.parse(run('node', ['use.mjs']).trim());
  for (const [k, v] of Object.entries(used)) if (v === false) failures.push(`runtime: ${k} failed`);
  if (used.all < 2306) failures.push(`runtime: all map has ${used.all} icons`);
  console.log('node ESM + React SSR:', JSON.stringify(used));

  // 4. TypeScript (bundler and node16 resolution, strict)
  writeFileSync(join(work, 'app.tsx'), `
import { Bell, toSvg, type AnimatedIconData } from 'animated-svg-icons';
import bell from 'animated-svg-icons/icons/bell';
import { Bell as RBell, MenuToggle, play, type AnimatedIconProps } from 'animated-svg-icons/react';
import Heart from 'animated-svg-icons/react/icons/heart';
const d: AnimatedIconData = bell;
const s: string = toSvg(Bell, { trigger: 'loop', size: 32 });
const p: AnimatedIconProps = { size: 24, trigger: 'hover' };
export const App = () => (<>
  <RBell {...p} strokeWidth={1.5} ref={(el) => { void play(el); }} />
  <MenuToggle on={true} onToggle={(on: boolean) => console.log(on)} />
  <Heart color="red" />
</>);
void d; void s;
`);
  for (const [moduleResolution, module] of [['bundler', 'esnext'], ['node16', 'node16']]) {
    try {
      run('npx', ['tsc', '--noEmit', '--strict', '--jsx', 'react-jsx', '--module', module, '--moduleResolution', moduleResolution, '--target', 'es2022', '--skipLibCheck', 'false', 'app.tsx']);
      console.log(`typescript (${moduleResolution}): ok`);
    } catch (e) {
      failures.push(`typescript (${moduleResolution}): ${(e.stdout || e.message).slice(0, 800)}`);
    }
  }

  // 5. Tree-shaking: one icon should not pull in the whole set
  writeFileSync(join(work, 'one.jsx'), `import { Bell } from 'animated-svg-icons/react'; export default Bell;`);
  writeFileSync(join(work, 'one-core.js'), `import { Bell, toSvg } from 'animated-svg-icons'; export default toSvg(Bell);`);
  for (const entry of ['one.jsx', 'one-core.js']) {
    const out = run('npx', ['esbuild', entry, '--bundle', '--minify', '--format=esm', '--external:react', '--external:react/jsx-runtime', '--log-level=error', '--metafile=meta.json', '--outfile=out.js']);
    void out;
    const size = readFileSync(join(work, 'out.js')).length;
    console.log(`bundle ${entry}: ${(size / 1024).toFixed(1)} kB minified`);
    if (size > 40 * 1024) failures.push(`tree-shaking: ${entry} bundles to ${size} bytes`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`Package checks passed for ${pkg.name}@${pkg.version}.`);
