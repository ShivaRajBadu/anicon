#!/usr/bin/env node
// Snapshot brand logos from Simple Icons (CC0) into data/brands.json.
// Paths are scaled from the full 24px box into the 2–22 live area so logos sit at the
// same optical size as the outline icons.
//   node scripts/sync-brands.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import svgpath from 'svgpath';
import * as si from 'simple-icons';
import { BRANDS } from '../src/brands.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(readFileSync(join(root, 'node_modules', 'simple-icons', 'package.json'), 'utf8')).version;
const key = (slug) => `si${slug.charAt(0).toUpperCase()}${slug.slice(1)}`;

const brands = {};
for (const b of BRANDS) {
  const icon = si[key(b.slug)];
  if (!icon) throw new Error(`Simple Icons has no "${b.slug}"`);
  const d = svgpath(icon.path).scale(20 / 24).translate(2, 2).round(3).toString();
  brands[b.name] = { title: icon.title, hex: `#${icon.hex}`, nodes: [['path', { d }]], aliases: b.aliases };
}
mkdirSync(join(root, 'data'), { recursive: true });
writeFileSync(join(root, 'data', 'brands.json'), JSON.stringify({ version, brands }));
console.log(`Synced ${Object.keys(brands).length} brand logos from simple-icons ${version}`);
