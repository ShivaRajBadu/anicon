// llms.txt and llms-full.txt: the library described for AI coding tools, served from the
// root of the demo site. llms.txt is the short index (https://llmstxt.org), llms-full.txt
// is the README and every icon name. build.mjs writes both into _site, with the counts and
// the version of that build.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const count = (n) => n.toLocaleString('en-US');

/** `names` are every icon's name; `brands` and `toggles` say how many of them are logos and toggles. */
export function writeLlms({ root, out, pkg, site, repo, names, brands, toggles, write }) {
  const raw = repo.replace('https://github.com/', 'https://raw.githubusercontent.com/');
  const lede = `${count(names.length)} free animated SVG icons for React and the web: ${count(names.length - brands - toggles)} outline icons, ${brands} brand logos and ${toggles} two-state toggles. Every icon plays its own animation on hover, on click or in a loop. Pure SVG and CSS with no animation library, zero dependencies, ${pkg.license} license.`;
  const naming = 'Icon names are kebab-case (`bell`, `arrow-right`, `menu-toggle`, `brand-github`). The React components are the same names in PascalCase (`Bell`, `ArrowRight`, `MenuToggle`, `BrandGithub`). Toggles end in `-toggle` and brand logos start with `brand-`.';

  // "This file describes version x", not "npm i gives version x": the site is built on every push
  // to main, so it can be ahead of the version npm serves.
  write(join(out, 'llms.txt'), `# Anicon

> ${lede}

Install with \`npm i ${pkg.name}\`. This file describes version ${pkg.version}. An older version has fewer icons and options, so check the installed version when something here is missing. ${naming}

\`\`\`jsx
import { Bell, Loader, MenuToggle } from '${pkg.name}/react';

<Bell />                       // plays on hover, replays on click
<Bell trigger="click" />       // trigger: "hover" | "click" | "loop" | "none"
<Loader trigger="loop" size={32} strokeWidth={1.5} />
<MenuToggle on={open} />       // a toggle: on, defaultOn, onToggle
<Bell sound />                 // optional click sound, off by default
\`\`\`

## Docs

- [Full guide](${site}llms-full.txt): the whole README and the name of every icon, in one file
- [README](${raw}/main/README.md): install, React, toggle icons, brand icons, vanilla JS, web component, plain SVG, click sounds, API, customising
- [Icon manifest](${site}dist/manifest.json): name, motion, categories, tags and aliases of every icon, as JSON
- [Changelog](${raw}/main/CHANGELOG.md): what each version added

## Other ways to install

- [shadcn registry](${site}r/registry.json): \`npx shadcn@latest add ${site}r/bell.json\` copies one icon into a project as a React file with no dependency; every icon is there under its name
- [Web component](https://cdn.jsdelivr.net/npm/${pkg.name}@${pkg.version.split('.')[0]}/dist/element.js): one script tag, then \`<ani-icon name="bell"></ani-icon>\`
- [Standalone SVG files](${repo}/tree/main/icons): one animated SVG per icon, to paste inline into HTML

## Optional

- [Demo](${site}): search every icon and copy its code
- [Figma plugin](${repo}/tree/main/figma): inserts the icons as static vectors
- [Artwork licenses](${repo}/blob/main/licenses/ARTWORK.txt): the notices of the open-source icon sets the artwork comes from
`);

  // The README from its first section on: above that it is badges and a picture.
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  const start = readme.indexOf('\n## ');
  if (start < 0) throw new Error('README.md has no section to start llms-full.txt from');
  // A link into the repo has to work from the site.
  const body = readme.slice(start + 1).replace(/\]\((?!https?:|#|mailto:)([^)\s]+)\)/g, (_, path) => `](${repo}/blob/main/${path})`);

  write(join(out, 'llms-full.txt'), `# Anicon

> ${lede}

Version ${pkg.version}. Demo: ${site} · Source: ${repo} · Short index: ${site}llms.txt

${body.trimEnd()}

## Every icon name

${naming} There are ${count(names.length)}:

${names.join('\n')}
`);
}
