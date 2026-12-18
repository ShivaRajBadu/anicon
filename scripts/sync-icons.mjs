#!/usr/bin/env node
// Snapshot the upstream 24px stroke icon set (SVG nodes + tags + categories + aliases)
// into data/icons.json so builds are reproducible and need no network access.
// The artwork license is written to licenses/ARTWORK.txt.
//
//   node scripts/sync-icons.mjs <upstream-git-url> <tag>
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataFile = join(root, 'data', 'icons.json');
const [repo, version] = process.argv.slice(2);
if (!repo || !version) {
  console.error('usage: node scripts/sync-icons.mjs <upstream-git-url> <tag>');
  process.exit(1);
}

const work = join(root, '.cache', `icon-src-${version}`);
if (!existsSync(join(work, 'icons'))) {
  rmSync(work, { recursive: true, force: true });
  const git = (...args) => execFileSync('git', args, { stdio: 'inherit' });
  git('clone', '--depth', '1', '--branch', version, '--filter=blob:none', '--sparse', repo, work);
  git('-C', work, 'sparse-checkout', 'set', 'icons', 'categories');
}

const ELEMENT = /<(path|circle|rect|line|polyline|polygon|ellipse)\b([^>]*?)\/?>/g;
const ATTR = /([\w:-]+)="([^"]*)"/g;
const NUMERIC = new Set(['cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2']);

function parseSvg(svg, name) {
  const body = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'));
  if (/<(g|defs|use|mask|clipPath)\b/.test(body)) throw new Error(`${name}: unsupported nesting`);
  const nodes = [];
  for (const [, tag, rawAttrs] of body.matchAll(ELEMENT)) {
    const attrs = {};
    for (const [, k, v] of rawAttrs.matchAll(ATTR)) attrs[k] = NUMERIC.has(k) ? Number(v) : v;
    nodes.push([tag, attrs]);
  }
  if (!nodes.length) throw new Error(`${name}: no drawable elements`);
  return nodes;
}

const iconDir = join(work, 'icons');
const icons = {};
for (const file of readdirSync(iconDir).filter((f) => f.endsWith('.svg')).sort()) {
  const name = file.slice(0, -4);
  const meta = JSON.parse(readFileSync(join(iconDir, `${name}.json`), 'utf8'));
  icons[name] = {
    nodes: parseSvg(readFileSync(join(iconDir, file), 'utf8'), name),
    tags: (meta.tags || []).filter((t) => !t.startsWith('$')),
    categories: (meta.categories || []).filter((c) => !c.startsWith('$')),
    // Derived icons are marked "$extends:<base>" (file-plus extends file).
    extends: (meta.categories || []).filter((c) => c.startsWith('$extends:')).map((c) => c.slice(9)),
    aliases: (meta.aliases || []).map((a) => (typeof a === 'string' ? a : a.name)),
  };
}

const categories = readdirSync(join(work, 'categories'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => {
    const c = JSON.parse(readFileSync(join(work, 'categories', f), 'utf8'));
    return { name: f.slice(0, -5), title: c.title || f.slice(0, -5) };
  });

mkdirSync(dirname(dataFile), { recursive: true });
writeFileSync(dataFile, JSON.stringify({ categories, icons }));
// The artwork license must travel with every copy: keep its copyright and
// permission notices verbatim (the per-icon provenance list is not needed).
const license = readFileSync(join(work, 'LICENSE'), 'utf8').trim();
const isc = license.slice(0, license.indexOf('---')).trim();
const mitStart = license.indexOf('The MIT License');
const mit = mitStart === -1 ? '' : license.slice(mitStart).replace(/\s*\(for the icons listed above\)/, '').trim();
mkdirSync(join(root, 'licenses'), { recursive: true });
writeFileSync(join(root, 'licenses', 'ARTWORK.txt'), `Licenses for the icon artwork bundled with animated-svg-icons
=============================================================

The animations, runtime, tooling and site are MIT licensed (see ../LICENSE).
The icon artwork is redistributed under the licenses below, which must
accompany every copy.

1. Outline icon artwork

${isc}
${mit ? `\n2. Part of the outline icon artwork\n\n${mit}\n` : ''}
3. Brand logos

Brand icon paths come from Simple Icons and are dedicated to the public
domain (CC0 1.0). Brand names and logos are trademarks of their respective
owners; follow each owner's brand guidelines.
`);
console.log(`Synced ${Object.keys(icons).length} icons, ${categories.length} categories`);
