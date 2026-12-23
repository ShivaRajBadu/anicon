#!/usr/bin/env node
// Snapshot an upstream 24px stroke icon set (SVG nodes + tags + categories + aliases) into
// data/, so builds are reproducible and need no network access. The library is built from
// several sets: data/icons.json is the first, data/icons.<n>.json are the sets added to it
// (the build leaves out the icons an earlier set already has).
// The license notices of the set's artwork are added to licenses/ARTWORK.txt.
//
//   node scripts/sync-icons.mjs <upstream-git-url> <tag-or-branch> [--set <n>] [--icons <dir>]
//
//   --set <n>      the set to write: 1 (default) is data/icons.json, 2 is data/icons.2.json …
//   --icons <dir>  the folder of SVG files inside the upstream repository (default: icons)
//
// A set has to match the library's drawing style: a 24×24 grid and 2px strokes with round
// caps and joins. Icons drawn any other way are left out and counted in the summary.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RESERVED, addArtworkNotices, setFile } from '../src/artwork.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args.splice(i, 2)[1];
};
const set = Number(flag('set', 1));
const iconPath = flag('icons', 'icons').replace(/^\/+|\/+$/g, '');
const [repo, version] = args;
if (!repo || !version || !Number.isInteger(set) || set < 1) {
  console.error('usage: node scripts/sync-icons.mjs <upstream-git-url> <tag-or-branch> [--set <n>] [--icons <dir>]');
  process.exit(1);
}
if (set > 1 && !existsSync(setFile(root, 1))) {
  console.error('Sync the first set before adding another one.');
  process.exit(1);
}

const work = join(root, '.cache', `icon-src-${set}-${version.replace(/[^\w.-]/g, '_')}`);
if (!existsSync(join(work, iconPath))) {
  rmSync(work, { recursive: true, force: true });
  const git = (...a) => execFileSync('git', a, { stdio: 'inherit' });
  git('clone', '--depth', '1', '--branch', version, '--filter=blob:none', '--sparse', repo, work);
  git('-C', work, 'sparse-checkout', 'set', iconPath, 'categories');
}

// ---- SVG → elements --------------------------------------------------------
const TAG = /<(\/?)([a-zA-Z][\w:-]*)\b([^>]*?)\/?>/g;
const ATTR = /([\w:-]+)\s*=\s*"([^"]*)"/g;
const SHAPES = new Set(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse']);
const NUMERIC = new Set(['cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'x1', 'y1', 'x2', 'y2']);
const GEOMETRY = new Set([...NUMERIC, 'd', 'points']);
const PAINT = new Set(['stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill']);
// What the library's <svg> root sets for every icon; an element may only repeat it.
const STYLE = { 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };

/** Parse one icon into { nodes }, or { reject: reason } when it does not fit the library. */
function parseSvg(svg) {
  const nodes = [];
  let rootAttrs = null;
  for (const [, close, tag, raw] of svg.replace(/<!--[\s\S]*?-->/g, '').matchAll(TAG)) {
    if (close) continue;
    const own = Object.fromEntries([...raw.matchAll(ATTR)].map(([, k, v]) => [k, v]));
    if (tag === 'svg') {
      rootAttrs = own;
      if ((own.viewBox || '').trim().split(/[\s,]+/).join(' ') !== '0 0 24 24') return { reject: 'not on a 24×24 grid' };
      continue;
    }
    if (tag === 'title' || tag === 'desc') continue;
    if (!SHAPES.has(tag)) return { reject: `uses <${tag}>` };
    const paint = (k) => own[k] ?? rootAttrs?.[k];
    const stroked = (paint('stroke') ?? 'none') !== 'none';
    const filled = (paint('fill') ?? 'black') !== 'none';
    if (!stroked && !filled) continue; // an invisible helper, such as a bounding box
    if (stroked) {
      for (const [k, want] of Object.entries(STYLE)) {
        const got = paint(k);
        if (String(typeof want === 'number' ? Number(got) : got) !== String(want)) return { reject: `${k} is not ${want}` };
      }
    }
    // Keep the geometry, in the order it was written. Colours become currentColor.
    const attrs = {};
    for (const [k, v] of Object.entries(own)) {
      if (GEOMETRY.has(k)) attrs[k] = NUMERIC.has(k) ? Number(v) : v.replace(/\s+/g, ' ').trim();
      else if (k === 'fill' && filled) attrs.fill = 'currentColor';
      else if (k === 'stroke' && !stroked) attrs.stroke = 'none';
      else if (k === 'fill-rule' && filled && v !== 'nonzero') attrs['fill-rule'] = v;
      else if (!PAINT.has(k) && k !== 'fill-rule' && k !== 'clip-rule') return { reject: `uses the ${k} attribute` };
    }
    if (filled && !attrs.fill) attrs.fill = 'currentColor';
    if (!stroked && !attrs.stroke) attrs.stroke = 'none';
    nodes.push([tag, attrs]);
  }
  if (!rootAttrs) return { reject: 'not an SVG' };
  if (!nodes.length) return { reject: 'has nothing to draw' };
  return { nodes };
}

// ---- tags and categories ---------------------------------------------------
// Sets name their categories differently. Names that mean the same thing are folded into
// this library's categories; a category the library does not have is dropped unless it is
// one of NEW_CATEGORIES.
const CATEGORY_ALIASES = {
  system: 'interface', map: 'navigation', maps: 'navigation', document: 'files', extensions: 'files',
  'e-commerce': 'shopping', letters: 'letters-digits', numbers: 'letters-digits', media: 'multimedia',
  vehicles: 'transportation', food: 'food-beverage', health: 'medical', sport: 'sports',
  currencies: 'finance', currency: 'finance', money: 'finance', database: 'development',
  'version-control': 'development', logic: 'science', electrical: 'science', mood: 'emoji', zodiac: 'emoji',
  games: 'gaming', computers: 'devices', laundry: 'home', furniture: 'home', maths: 'math',
  badges: 'symbols', gestures: 'cursors', gender: 'people',
};
const NEW_CATEGORIES = { interface: 'Interface', symbols: 'Symbols' };
const kebab = (s) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const list = (s) => s.replace(/^\[|\]$/g, '').split(',').map((t) => t.trim().replace(/^["']|["']$/g, '')).filter(Boolean);

/**
 * An icon's metadata comes from a JSON file next to it (tags, categories, aliases) or from
 * a comment at the top of the SVG ("tags: [a, b]" and "category: Name" lines).
 */
function readMeta(dir, name, svg) {
  const file = join(dir, `${name}.json`);
  if (existsSync(file)) {
    const meta = JSON.parse(readFileSync(file, 'utf8'));
    const cats = meta.categories || [];
    return {
      tags: (meta.tags || []).filter((t) => !t.startsWith('$')),
      categories: cats.filter((c) => !c.startsWith('$')),
      // Derived icons are marked "$extends:<base>" (file-plus extends file).
      extends: cats.filter((c) => c.startsWith('$extends:')).map((c) => c.slice(9)),
      aliases: (meta.aliases || []).map((a) => (typeof a === 'string' ? a : a.name)),
    };
  }
  const comment = svg.match(/^\s*<!--([\s\S]*?)-->/)?.[1] || '';
  const field = (key) => comment.match(new RegExp(`^\\s*${key}:\\s*(.+)$`, 'm'))?.[1] || '';
  return { tags: [...new Set(list(field('tags?')))], categories: list(field('categor(?:y|ies)')), extends: [], aliases: [] };
}

/** Why an upstream file name cannot be an icon name here, if it cannot. */
function nameProblem(name) {
  // Each icon is exported under its name (bell-ring → BellRing), so it has to start with a letter.
  if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(name)) return 'has an unusable name';
  if (RESERVED.test(name)) return 'has a name the library keeps for its brand logos and toggles';
  return null;
}

const first = set === 1 ? null : JSON.parse(readFileSync(setFile(root, 1), 'utf8'));
const known = first && new Set([...first.categories.map((c) => c.name), ...Object.keys(NEW_CATEGORIES)]);
const iconDir = join(work, iconPath);
const icons = {};
const rejected = {};
const dropped = {};
for (const file of readdirSync(iconDir).filter((f) => f.endsWith('.svg')).sort()) {
  const name = file.slice(0, -4);
  const svg = readFileSync(join(iconDir, file), 'utf8');
  const problem = nameProblem(name);
  const parsed = problem ? { reject: problem } : parseSvg(svg);
  if (parsed.reject) {
    (rejected[parsed.reject] ||= []).push(name);
    continue;
  }
  const meta = readMeta(iconDir, name, svg);
  if (known) {
    const cats = meta.categories.map(kebab).map((c) => CATEGORY_ALIASES[c] || c);
    for (const c of cats) if (!known.has(c)) dropped[c] = (dropped[c] || 0) + 1;
    meta.categories = [...new Set(cats.filter((c) => known.has(c)))];
  }
  icons[name] = { nodes: parsed.nodes, ...meta };
}
if (!Object.keys(icons).length) throw new Error(`no usable icons in ${iconPath}`);

// The first set defines the categories; a later set only lists the ones it adds.
let categories;
if (set === 1) {
  categories = readdirSync(join(work, 'categories'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const c = JSON.parse(readFileSync(join(work, 'categories', f), 'utf8'));
      return { name: f.slice(0, -5), title: c.title || f.slice(0, -5) };
    });
} else {
  const used = new Set(Object.values(icons).flatMap((i) => i.categories));
  categories = Object.entries(NEW_CATEGORIES).filter(([name]) => used.has(name)).map(([name, title]) => ({ name, title }));
}

// ---- license ---------------------------------------------------------------
// The artwork license must travel with every copy: keep its copyright and permission
// notices verbatim. A license file can hold several notices separated by a rule; a notice
// may open with a list of the upstream icons it covers, which is not needed.
const licenseFile = readdirSync(work).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
if (!licenseFile) throw new Error('the upstream repository has no license file');
const notices = readFileSync(join(work, licenseFile), 'utf8').split(/^-{3,}\s*$/m).map((block) => {
  const lines = block.trim().split('\n');
  // A notice starts at its title: the last line of text before the copyright line.
  let start = lines.findIndex((l) => /^copyright\b/i.test(l.trim())) - 1;
  while (start > 0 && !lines[start].trim()) start--;
  return lines.slice(Math.max(start, 0)).join('\n').replace(/[ \t]*\(for the icons listed above\)/, '').trim();
}).filter(Boolean);

mkdirSync(dirname(setFile(root, set)), { recursive: true });
// Plain ASCII, so the file reads the same in any editor and diff.
const ascii = (json) => json.replace(/[\u0080-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
writeFileSync(setFile(root, set), ascii(JSON.stringify({ categories, icons })));
const total = addArtworkNotices(root, notices);

console.log(`Set ${set}: synced ${Object.keys(icons).length} icons, ${categories.length} categories, ${notices.length} license ${notices.length === 1 ? 'notice' : 'notices'} (${total} in licenses/ARTWORK.txt)`);
for (const [reason, names] of Object.entries(rejected)) console.log(`  left out, ${reason}: ${names.length} (${names.slice(0, 6).join(', ')}${names.length > 6 ? ', …' : ''})`);
if (Object.keys(dropped).length) console.log(`  categories the library does not have: ${Object.entries(dropped).map(([c, n]) => `${c} (${n})`).join(', ')}`);
