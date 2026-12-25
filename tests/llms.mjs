#!/usr/bin/env node
// llms.txt and llms-full.txt, the library described for AI coding tools (scripts/llms.mjs):
// the numbers are this build's, every link leads to something that exists, the example
// names real icons, and the full file lists every icon.
// Usage: node tests/llms.mjs   (after npm run build; exit code 1 on any failure)
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '_site');
if (!existsSync(join(out, 'llms.txt'))) {
  console.error('No _site/llms.txt: run npm run build first.');
  process.exit(1);
}
const failures = [];
let checks = 0;
const expect = (ok, what, got) => {
  checks++;
  if (!ok) failures.push(got === undefined ? what : `${what}: ${JSON.stringify(got)}`.slice(0, 700));
};
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const icons = JSON.parse(readFileSync(join(root, 'dist', 'manifest.json'), 'utf8')).icons;
const names = icons.map((icon) => icon.name);
const site = pkg.homepage;
const repo = pkg.repository.url.replace(/^git\+|\.git$/g, '');
const count = (n) => n.toLocaleString('en-US');
const of = (source) => icons.filter((icon) => icon.source === source).length;

const short = readFileSync(join(out, 'llms.txt'), 'utf8');
const full = readFileSync(join(out, 'llms-full.txt'), 'utf8');
const lines = short.split('\n');
const lede = `> ${count(names.length)} free animated SVG icons for React and the web: ${count(names.length - of('brand') - of('toggle'))} outline icons, ${of('brand')} brand logos and ${of('toggle')} two-state toggles.`;

// The shape llmstxt.org describes: a title, a summary in a quote, then sections of links.
expect(lines[0] === '# Anicon' && lines[1] === '' && lines[2].startsWith(lede), 'llms.txt opens with the name and a summary that counts this build\'s icons', lines.slice(0, 3));
expect(short.includes(`Install with \`npm i ${pkg.name}\`. This file describes version ${pkg.version}.`), 'it gives the install command and says which version the file describes');
const sections = lines.filter((line) => line.startsWith('## ')).map((line) => line.slice(3));
expect(JSON.stringify(sections) === JSON.stringify(['Docs', 'Other ways to install', 'Optional']), 'its links are in sections, the skippable ones under "Optional"', sections);
expect(short.length < 4000, 'it stays short enough to read in one go', short.length);

// A link has to lead somewhere: to a file of the built site, or to a path of this repo.
const where = (url) => {
  if (url.startsWith(site)) return join(out, url.slice(site.length) || 'index.html');
  for (const prefix of [`${repo}/blob/main/`, `${repo}/tree/main/`, `${repo.replace('https://github.com/', 'https://raw.githubusercontent.com/')}/main/`]) if (url.startsWith(prefix)) return join(root, url.slice(prefix.length));
  return null;
};
const dead = (text) => [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]).filter((url) => {
  if (url.startsWith('#')) return false;
  if (!url.startsWith('https://')) return true;
  const file = where(url.split('#')[0]);
  return file ? !existsSync(file) : url.startsWith(site) || url.startsWith(repo);
});
const links = [...short.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]);
expect(links.length >= 8 && !dead(short).length, 'every link in llms.txt is absolute and leads to a file of the site or of the repo', dead(short));
expect([`${site}llms-full.txt`, `${site}dist/manifest.json`, `${site}r/registry.json`].every((url) => links.includes(url)), 'it points at the full guide, the icon manifest and the shadcn registry');

// The example has to name icons that exist.
const imported = (short.match(/import \{([^}]+)\} from 'anicon\/react'/) || [, ''])[1].split(',').map((id) => id.trim()).filter(Boolean);
const kebab = (id) => id.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
expect(imported.length > 0 && imported.every((id) => names.includes(kebab(id))), 'the components its example imports are icons of the library', imported);

expect(full.startsWith(`# Anicon\n\n${lede}`) && full.includes(`Version ${pkg.version}.`), 'llms-full.txt opens the same way and names the version');
const readme = readFileSync(join(root, 'README.md'), 'utf8');
const headings = readme.split('\n').filter((line) => line.startsWith('## '));
expect(headings.length > 8 && headings.every((heading) => full.includes(`\n${heading}\n`)), 'it carries every section of the README', headings.filter((heading) => !full.includes(`\n${heading}\n`)));
expect(!dead(full).length, 'the README\'s links into the repo are absolute there', dead(full).slice(0, 6));
const listed = new Set(full.slice(full.indexOf('\n## Every icon name\n')).split('\n'));
expect(names.every((name) => listed.has(name)), 'it lists every icon by name', names.filter((name) => !listed.has(name)).slice(0, 6));

console.log(`llms: llms.txt ${(short.length / 1024).toFixed(1)} kB with ${links.length} links, llms-full.txt ${(full.length / 1024).toFixed(0)} kB with ${names.length} icon names, for ${pkg.name}@${pkg.version}`);
console.log(`llms checks: ${checks - failures.length}/${checks}`);
if (failures.length) {
  console.error(`\nFAILED (${failures.length}):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('All llms.txt checks passed.');
