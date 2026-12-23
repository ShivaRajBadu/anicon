#!/usr/bin/env node
// Consumer check for the published package: pack the tarball, install it into a fresh
// project and use it the way npm users will (ESM imports, subpaths, React SSR,
// TypeScript, bundler tree-shaking). Run after `npm run build`.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'ani-pack-'));
const failures = [];
// The buffer has to hold `npm pack --json`, which lists every file of the package.
const run = (cmd, args, cwd = work) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024 });

try {
  // 1. Tarball contents
  const [packed] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', work], root));
  const files = packed.files.map((f) => f.path);
  for (const must of ['package.json', 'README.md', 'LICENSE', 'licenses/ARTWORK.txt', 'dist/index.js', 'dist/runtime.js', 'dist/sounds.js', 'dist/react/index.js', 'dist/react/icons/bell.js', 'dist/icons/bell.js', 'dist/element.js', 'dist/anicon.css', 'icons/bell.svg']) {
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
import { Bell, MenuToggle, toSvg, playSound, loadSounds, setMuted, isMuted } from 'anicon';
import bell from 'anicon/icons/bell';
import camera from 'anicon/icons/camera';
import { icons } from 'anicon/all';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Bell as RBell, MenuToggle as RMenu, BrandGithub, playSound as rPlaySound, setMuted as rSetMuted } from 'anicon/react';
import RBell2 from 'anicon/react/icons/bell';
const out = {
  core: toSvg(Bell).startsWith('<svg') && toSvg(Bell).includes('ani-icon-bell'),
  subpath: bell === Bell,
  all: Object.keys(icons).length,
  toggle: toSvg(MenuToggle, { state: 'on' }).includes('data-state="on"'),
  react: renderToStaticMarkup(h(RBell, { size: 32 })).includes('width="32"'),
  reactSubpath: RBell2 === RBell,
  reactToggle: renderToStaticMarkup(h(RMenu, { on: true })).includes('data-state="on"'),
  brand: renderToStaticMarkup(h(BrandGithub)).includes('fill="currentColor"'),
  sound: toSvg(Bell, { sound: true }).includes('data-ani-sound="ding"') && !toSvg(Bell).includes('data-ani-sound'),
  ownSound: bell.sound === 'ding' && toSvg(camera, { sound: true }).includes('data-ani-sound="shutter"'),
  reactSound: renderToStaticMarkup(h(RBell, { sound: true })).includes('data-ani-sound="ding"'),
  soundHelpers: playSound === rPlaySound && setMuted === rSetMuted && isMuted() === false && (await loadSounds()) === undefined,
  resolves: ['anicon/css', 'anicon/svg/bell.svg', 'anicon/manifest.json', 'anicon/package.json'].every((s) => import.meta.resolve(s)),
};
console.log(JSON.stringify(out));
`);
  const used = JSON.parse(run('node', ['use.mjs']).trim());
  for (const [k, v] of Object.entries(used)) if (v === false) failures.push(`runtime: ${k} failed`);
  const built = JSON.parse(readFileSync(join(root, 'dist', 'manifest.json'), 'utf8')).icons.length;
  if (used.all < built) failures.push(`runtime: all map has ${used.all} icons, the build made ${built}`);
  console.log('node ESM + React SSR:', JSON.stringify(used));

  // 4. TypeScript (bundler and node16 resolution, strict)
  writeFileSync(join(work, 'app.tsx'), `
import { Bell, toSvg, playSound, loadSounds, setMuted, isMuted, soundFor, type AniconData, type SoundName } from 'anicon';
import bell from 'anicon/icons/bell';
import { Bell as RBell, MenuToggle, play, setMuted as rSetMuted, type AniconProps } from 'anicon/react';
import Heart from 'anicon/react/icons/heart';
const d: AniconData = bell;
const s: string = toSvg(Bell, { trigger: 'loop', size: 32, sound: true });
const p: AniconProps = { size: 24, trigger: 'hover' };
const name: SoundName | 'toggle' = soundFor(bell);
const own: SoundName | undefined = bell.sound;
const muted: boolean = setMuted(!isMuted());
const ready: Promise<void> = loadSounds();
playSound('ding');
playSound('shutter');
playSound(name, true);
export const App = () => (<>
  <RBell {...p} strokeWidth={1.5} sound ref={(el) => { void play(el); playSound(el); }} />
  <MenuToggle on={true} sound="toggle" onToggle={(on: boolean) => console.log(on, rSetMuted(on))} />
  <Heart color="red" sound="coin" />
  {/* @ts-expect-error unknown sound names are rejected */}
  <Heart sound="nope" />
</>);
void d; void s; void muted; void own; void ready;
`);
  for (const [moduleResolution, module] of [['bundler', 'esnext'], ['node16', 'node16']]) {
    try {
      run('npx', ['tsc', '--noEmit', '--strict', '--jsx', 'react-jsx', '--module', module, '--moduleResolution', moduleResolution, '--target', 'es2022', '--skipLibCheck', 'false', 'app.tsx']);
      console.log(`typescript (${moduleResolution}): ok`);
    } catch (e) {
      failures.push(`typescript (${moduleResolution}): ${(e.stdout || e.message).slice(0, 800)}`);
    }
  }

  // 5. Tree-shaking: one icon should not pull in the whole set, and the sounds stay in a
  // chunk of their own that the browser fetches only when a sound is needed.
  writeFileSync(join(work, 'one.jsx'), `import { Bell } from 'anicon/react'; export default Bell;`);
  writeFileSync(join(work, 'one-core.js'), `import { Bell, toSvg } from 'anicon'; export default toSvg(Bell);`);
  for (const entry of ['one.jsx', 'one-core.js']) {
    rmSync(join(work, 'out'), { recursive: true, force: true });
    run('npx', ['esbuild', entry, '--bundle', '--minify', '--splitting', '--format=esm', '--external:react', '--external:react/jsx-runtime', '--log-level=error', '--outdir=out']);
    const main = `${entry.replace(/\.jsx?$/, '')}.js`;
    const sizeOf = (file) => readFileSync(join(work, 'out', file)).length;
    const size = sizeOf(main);
    // The bundler writes the sounds as a chunk either way. What counts is whether the entry asks for it.
    const chunks = readdirSync(join(work, 'out')).filter((file) => file !== main);
    const code = readFileSync(join(work, 'out', main), 'utf8');
    const asked = chunks.filter((file) => code.includes(`import("./${file}")`));
    const onDemand = asked.reduce((sum, file) => sum + sizeOf(file), 0);
    console.log(`bundle ${entry}: ${(size / 1024).toFixed(1)} kB minified${onDemand ? `, plus ${(onDemand / 1024).toFixed(1)} kB of sounds fetched on demand` : ''}`);
    if (size > 40 * 1024) failures.push(`tree-shaking: ${entry} bundles to ${size} bytes`);
    if (entry === 'one.jsx' && !onDemand) failures.push('tree-shaking: the sounds are not a chunk of their own that a React icon fetches on demand');
    if (entry === 'one-core.js' && onDemand) failures.push('tree-shaking: rendering to a string pulls in the sounds');
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`Package checks passed for ${pkg.name}@${pkg.version}.`);
