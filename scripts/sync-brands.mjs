#!/usr/bin/env node
// Snapshot the brand logos into data/brands.json.
//
//   npm install --no-save <package>
//   node scripts/sync-brands.mjs <package-or-path>
//
// The logos are read from a package of brand icons that is named on the command line. It
// is not a dependency of this project: install it for the run, or give a path to it. It
// has to export one object per logo with a slug, a title, a hex colour and a 24px path.
// Paths are scaled from the full 24px box into the 2–22 live area so logos sit at the
// same optical size as the outline icons.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import svgpath from 'svgpath';
import { toDataJson } from '../src/artwork.mjs';
import { BRANDS } from '../src/brands.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [source] = process.argv.slice(2);
if (!source) {
  console.error('usage: node scripts/sync-brands.mjs <package-or-path>');
  process.exit(1);
}

let logos;
try {
  // A path is taken as given; a package name resolves from this project's node_modules.
  logos = await import(/^[./]/.test(source) ? pathToFileURL(resolve(source)).href : source);
} catch (error) {
  console.error(`Cannot load ${source} (${error.code || error.message}). Install it for this run: npm install --no-save ${source}`);
  process.exit(1);
}
const bySlug = new Map(Object.values(logos).filter((logo) => logo && logo.slug && logo.path).map((logo) => [logo.slug, logo]));

const brands = {};
for (const b of BRANDS) {
  const logo = bySlug.get(b.slug);
  if (!logo) throw new Error(`${source} has no logo "${b.slug}"`);
  const d = svgpath(logo.path).scale(20 / 24).translate(2, 2).round(3).toString();
  brands[b.name] = { title: logo.title, hex: `#${logo.hex}`, nodes: [['path', { d }]], aliases: b.aliases };
}
mkdirSync(join(root, 'data'), { recursive: true });
writeFileSync(join(root, 'data', 'brands.json'), toDataJson({ brands }));
console.log(`Synced ${Object.keys(brands).length} brand logos`);
